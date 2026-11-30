"""Chat / RAG routes: the core intelligence surface."""

import json
from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import select, func
from sqlalchemy.orm import Session

from app.api.deps import get_current_user, get_db, log_activity
from app.models import Conversation, Document, Message, Project, User
from app.schemas import (
    ChatRequest,
    ChatResponse,
    Citation,
    ConversationSummary,
    ConversationUpdate,
    ConversationExport,
    MessageResponse,
    ConversationCreate,
)
from app.services import search_chunks
from app.core.config import get_settings
from app.services.ai import chat_completion

router = APIRouter(prefix="/chat", tags=["chat"])


def _user_ai_settings(user: User) -> tuple[str | None, str | None, str | None, str | None]:
    """Effective AI provider args for this user.

    When the user hasn't configured a provider (or chose "none"), returns
    Nones so the app-level .env defaults (AI_PROVIDER etc.) apply instead.
    """
    if user.ai_provider and user.ai_provider != "none":
        return user.ai_provider, user.ai_api_key, user.ai_base_url, user.ai_model
    return None, None, None, None


SYSTEM_PROMPT = """You are ELYTRA, a personal AI assistant that answers questions
using the user's own documents and saved context.

Rules:
1. Only use the provided context to answer. If the context doesn't contain
   the answer, say you don't know — do not hallucinate.
2. Cite sources inline like [1], [2] referencing the numbered context blocks.
3. Be concise but thorough. Use markdown for readability.
4. Distinguish between document-sourced information and your general knowledge.
   If you're adding general knowledge, say so explicitly.
5. If the user's question is ambiguous, ask for clarification.
"""


def _parse_citations(citations_json: str | None) -> list[Citation]:
    """Decode the stored citations JSON into citation objects."""
    if not citations_json:
        return []
    try:
        raw = json.loads(citations_json)
        return [Citation(**item) for item in raw]
    except (json.JSONDecodeError, TypeError):
        return []


def _build_context(system_prompt: str, hits: list) -> str:
    """Format retrieved chunks into a numbered context block.

    Uses the full chunk text (h.context) rather than the 300-char display
    snippet, so answers that live past the snippet window are still visible
    to the model.
    """
    if not hits:
        return system_prompt + "\n\nNo relevant documents found."

    parts = [system_prompt, "\n--- CONTEXT ---"]
    for i, h in enumerate(hits, 1):
        parts.append(f"\n[{i}] Document: {h.document_title}")
        if h.page:
            parts.append(f"    Page: {h.page}")
        parts.append(f"    Excerpt: {h.context}")
    parts.append("\n--- END CONTEXT ---")
    return "".join(parts)


async def _get_or_create_conversation(
    db: Session,
    user: User,
    conversation_id: int | None,
    project_id: int | None,
) -> Conversation:
    if conversation_id:
        conv = db.get(Conversation, conversation_id)
        if conv is None or conv.user_id != user.id:
            raise HTTPException(status_code=404, detail="Conversation not found")
        # If project_id provided, verify it matches.
        if project_id and conv.project_id != project_id:
            raise HTTPException(status_code=400, detail="Conversation belongs to a different project")
        return conv

    # Create new.
    project = None
    if project_id:
        project = db.get(Project, project_id)
        if project is None or project.user_id != user.id:
            raise HTTPException(status_code=404, detail="Project not found")

    conv = Conversation(
        user_id=user.id,
        project_id=project_id,
        title="New conversation",
    )
    db.add(conv)
    db.commit()
    db.refresh(conv)
    return conv


@router.post("", response_model=ChatResponse)
async def chat(
    req: ChatRequest,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    # Get or create the conversation.
    conv = await _get_or_create_conversation(db, user, req.conversation_id, req.project_id)

    # Save the user message.
    user_msg = Message(
        conversation_id=conv.id,
        role="user",
        content=req.message,
    )
    db.add(user_msg)
    db.flush()  # ensure the new message is visible to the history query below

    # Effective provider for this user: fall back to .env defaults when the
    # user hasn't configured one (or chose "none"), so the app still works
    # out of the box with a shared gateway key.
    provider, api_key, base_url, model = _user_ai_settings(user)

    # The effective model name actually sent to the provider — recorded on
    # UsageRecord rows so the usage summary can break down by model.
    effective_model = model or get_settings().ai_chat_model

    # If this is the first user message, auto-title the conversation.
    title_usage = {"prompt_tokens": 0, "completion_tokens": 0}
    if conv.title == "New conversation":
        title_prompt = f"Create a 3-5 word title for this question: {req.message}"
        title_resp, title_usage = await chat_completion(
            [{"role": "user", "content": title_prompt}],
            max_tokens=20,
            temperature=0.0,
            provider=provider,
            api_key=api_key,
            base_url=base_url,
            model=model,
        )
        conv.title = title_resp.strip().strip('"')[:200]

    # Retrieve relevant document chunks, using the user's provider for
    # embeddings so the query stays in the same vector space as stored chunks.
    hits = await search_chunks(
        db,
        query=req.message,
        user_id=user.id,
        project_id=req.project_id,
        document_ids=req.document_ids,
        top_k=req.top_k,
        embedding_provider=provider,
        embedding_api_key=api_key,
        embedding_base_url=base_url,
    )

    # Build the AI prompt.
    system_with_context = _build_context(SYSTEM_PROMPT, hits)

    # Get conversation history (last 10 messages for context).
    recent_msgs = db.scalars(
        select(Message)
        .where(Message.conversation_id == conv.id)
        .order_by(Message.id.desc())
        .limit(10)
    ).all()
    recent_msgs.reverse()

    messages = [{"role": "system", "content": system_with_context}]
    for m in recent_msgs:
        messages.append({"role": m.role, "content": m.content})

    # Call the AI with the effective provider settings.
    ai_content, usage = await chat_completion(
        messages,
        provider=provider,
        api_key=api_key,
        base_url=base_url,
        model=model,
    )

    # Extract citations from the response (looking for [1], [2] patterns).
    import re

    citation_refs = set(int(n) for n in re.findall(r"\[(\d+)\]", ai_content))
    citations = []
    for idx in sorted(citation_refs):
        if 1 <= idx <= len(hits):
            h = hits[idx - 1]
            citations.append(
                Citation(
                    document_id=h.document_id,
                    document_title=h.document_title,
                    chunk_id=h.chunk_id,
                    snippet=h.snippet,
                    page=h.page,
                )
            )

    # Save assistant message with citations.
    citations_json = json.dumps(
        [
            {
                "document_id": c.document_id,
                "document_title": c.document_title,
                "chunk_id": c.chunk_id,
                "snippet": c.snippet,
                "page": c.page,
            }
            for c in citations
        ]
    )
    asst_msg = Message(
        conversation_id=conv.id,
        role="assistant",
        content=ai_content,
        citations_json=citations_json,
        prompt_tokens=usage.get("prompt_tokens", 0),
        completion_tokens=usage.get("completion_tokens", 0),
    )
    db.add(asst_msg)

    # Record usage — fold in the auto-title call so a fresh conversation's
    # total isn't undercounted.
    from app.models import UsageRecord

    total_prompt = usage.get("prompt_tokens", 0) + title_usage.get("prompt_tokens", 0)
    total_completion = usage.get("completion_tokens", 0) + title_usage.get("completion_tokens", 0)

    if total_prompt or total_completion:
        db.add(
            UsageRecord(
                user_id=user.id,
                kind="chat",
                model=effective_model,
                prompt_tokens=total_prompt,
                completion_tokens=total_completion,
            )
        )

    db.commit()
    db.refresh(user_msg)
    db.refresh(asst_msg)

    return ChatResponse(
        conversation_id=conv.id,
        user_message=MessageResponse(
            id=user_msg.id,
            role=user_msg.role,
            content=user_msg.content,
            citations=[],
            created_at=user_msg.created_at,
        ),
        assistant_message=MessageResponse(
            id=asst_msg.id,
            role=asst_msg.role,
            content=asst_msg.content,
            citations=citations,
            created_at=asst_msg.created_at,
        ),
        citations=citations,
        grounded=len(hits) > 0,
    )


def _conversation_summary(db: Session, conv: Conversation) -> ConversationSummary:
    """Build a ConversationSummary, counting messages along the way."""
    msg_ct = db.scalar(
        select(func.count(Message.id)).where(Message.conversation_id == conv.id)
    )
    return ConversationSummary(
        id=conv.id,
        title=conv.title,
        project_id=conv.project_id,
        is_pinned=conv.is_pinned,
        created_at=conv.created_at,
        updated_at=conv.updated_at,
        message_count=msg_ct or 0,
    )


@router.post("/conversations", response_model=ConversationSummary, status_code=status.HTTP_201_CREATED)
def create_conversation(
    req: ConversationCreate,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    project = None
    if req.project_id is not None:
        project = db.get(Project, req.project_id)
        if project is None or project.user_id != user.id:
            raise HTTPException(status_code=404, detail="Project not found")

    conv = Conversation(
        user_id=user.id,
        project_id=req.project_id,
        title=req.title,
    )
    db.add(conv)
    log_activity(db, user, "conversation.created", conv.title)
    db.commit()
    db.refresh(conv)
    return _conversation_summary(db, conv)


@router.get("/conversations", response_model=list[ConversationSummary])
def list_conversations(
    project_id: int | None = None,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    stmt = select(Conversation).where(Conversation.user_id == user.id)
    if project_id is not None:
        stmt = stmt.where(Conversation.project_id == project_id)
    # Pinned conversations float to the top, then recency within each group.
    stmt = stmt.order_by(
        Conversation.is_pinned.desc(), Conversation.updated_at.desc()
    )

    convs = db.scalars(stmt).all()
    return [_conversation_summary(db, c) for c in convs]


@router.patch("/conversations/{conversation_id}", response_model=ConversationSummary)
def update_conversation(
    conversation_id: int,
    req: ConversationUpdate,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    """Rename a conversation and/or pin it to the top of the workspace list."""
    conv = db.get(Conversation, conversation_id)
    if conv is None or conv.user_id != user.id:
        raise HTTPException(status_code=404, detail="Conversation not found")

    if req.title is not None:
        conv.title = req.title
    if req.is_pinned is not None:
        conv.is_pinned = req.is_pinned

    log_activity(db, user, "conversation.updated", conv.title)
    db.commit()
    db.refresh(conv)
    return _conversation_summary(db, conv)


@router.get("/conversations/{conversation_id}/export", response_model=ConversationExport)
def export_conversation(
    conversation_id: int,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    """Render a conversation as Markdown for download, copy, or archiving."""
    conv = db.get(Conversation, conversation_id)
    if conv is None or conv.user_id != user.id:
        raise HTTPException(status_code=404, detail="Conversation not found")

    msgs = db.scalars(
        select(Message)
        .where(Message.conversation_id == conversation_id)
        .order_by(Message.id.asc())
    ).all()

    lines = [f"# {conv.title}", ""]
    for m in msgs:
        lines.append(f"## {'You' if m.role == 'user' else 'ELYTRA'}")
        lines.append("")
        lines.append(m.content)
        citations = _parse_citations(m.citations_json)
        if citations:
            lines.append("")
            lines.append("**Sources:**")
            for i, c in enumerate(citations, 1):
                page = f", page {c.page}" if c.page else ""
                lines.append(f"{i}. {c.document_title}{page}")
        lines.append("")

    log_activity(db, user, "conversation.exported", conv.title)
    db.commit()
    return ConversationExport(
        conversation_id=conv.id,
        title=conv.title,
        markdown="\n".join(lines),
    )


@router.get("/conversations/{conversation_id}/messages", response_model=list[MessageResponse])
def get_messages(
    conversation_id: int,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    conv = db.get(Conversation, conversation_id)
    if conv is None or conv.user_id != user.id:
        raise HTTPException(status_code=404, detail="Conversation not found")

    msgs = db.scalars(
        select(Message)
        .where(Message.conversation_id == conversation_id)
        .order_by(Message.id.asc())
    ).all()
    return [
        MessageResponse(
            id=m.id,
            role=m.role,
            content=m.content,
            citations=_parse_citations(m.citations_json),
            created_at=m.created_at,
        )
        for m in msgs
    ]


@router.delete("/conversations/{conversation_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_conversation(
    conversation_id: int,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    conv = db.get(Conversation, conversation_id)
    if conv is None or conv.user_id != user.id:
        raise HTTPException(status_code=404, detail="Conversation not found")

    log_activity(db, user, "conversation.deleted", conv.title)
    db.delete(conv)
    db.commit()