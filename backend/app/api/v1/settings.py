"""Settings routes: AI provider config, account management, data operations."""

from datetime import datetime, timezone
from sqlalchemy import func, select

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, EmailStr, Field
from sqlalchemy.orm import Session

from app.api.deps import get_current_user, get_db, log_activity
from app.core.security import hash_password, verify_password
from app.models import User, Project, Document, Memory, Conversation, Message, UsageRecord, ActivityLog, ApiToken
from app.schemas import (
    ProjectResponse,
    DocumentResponse,
    MemoryResponse,
    ConversationSummary,
    MessageResponse,
    UserResponse,
    DataExportResponse,
)

router = APIRouter(prefix="/settings", tags=["settings"])


# --- AI Provider ---

class AIProviderConfig(BaseModel):
    provider: str = Field(pattern=r"^(none|openai|anthropic)$")
    api_key: str | None = None
    model: str | None = None
    base_url: str | None = None


class AIProviderTestRequest(BaseModel):
    provider: str = Field(pattern=r"^(none|openai|anthropic)$")
    api_key: str | None = None
    model: str | None = None
    base_url: str | None = None


@router.get("/ai-provider", response_model=AIProviderConfig)
def get_ai_provider(
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    """Get the user's AI provider configuration."""
    return AIProviderConfig(
        provider=user.ai_provider or "none",
        api_key=user.ai_api_key,
        model=user.ai_model,
        base_url=user.ai_base_url,
    )


@router.post("/ai-provider", response_model=dict)
def save_ai_provider(
    config: AIProviderConfig,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    """Save the user's AI provider configuration."""
    user.ai_provider = config.provider
    user.ai_api_key = config.api_key
    user.ai_model = config.model
    user.ai_base_url = config.base_url
    db.commit()
    return {"message": "AI provider settings saved"}


@router.post("/ai-provider/test", response_model=dict)
async def test_ai_provider(
    config: AIProviderTestRequest,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    """Test the AI provider connection."""
    try:
        if config.provider == "none":
            return {"success": True, "message": "Local provider is always available"}

        from app.services.ai import get_provider

        provider = get_provider(config.provider, config.api_key, config.base_url)
        if not provider:
            return {"success": False, "message": f"Unknown provider: {config.provider}"}

        # Test with a simple completion
        test_messages = [{"role": "user", "content": "Hello, respond with 'OK' if you can hear me."}]
        await provider.chat(test_messages, model=config.model or "gpt-4o-mini", max_tokens=10, temperature=0.0)

        return {"success": True, "message": f"Successfully connected to {config.provider}"}
    except Exception as e:
        return {"success": False, "message": str(e)}


# --- Account ---

class AccountUpdate(BaseModel):
    full_name: str | None = Field(default=None, max_length=255)
    email: EmailStr


@router.patch("/account", response_model=dict)
def update_account(
    data: AccountUpdate,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    """Update account details."""
    # Check if email is already taken
    if data.email != user.email:
        existing = db.scalar(select(User).where(User.email == data.email))
        if existing:
            raise HTTPException(status_code=400, detail="Email already in use")

    if data.full_name is not None:
        user.full_name = data.full_name
    user.email = data.email
    db.commit()
    db.refresh(user)
    return {"user": {"id": user.id, "email": user.email, "username": user.username, "full_name": user.full_name}}


class PasswordChange(BaseModel):
    current_password: str
    new_password: str = Field(min_length=8, max_length=128)


@router.post("/password", response_model=dict)
def change_password(
    data: PasswordChange,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    """Change user password."""
    if not verify_password(data.current_password, user.password_salt, user.password_iterations, user.password_hash):
        raise HTTPException(status_code=400, detail="Current password is incorrect")

    salt, iterations, digest = hash_password(data.new_password)
    user.password_salt = salt.hex()
    user.password_iterations = iterations
    user.password_hash = digest
    db.commit()
    return {"message": "Password changed successfully"}


@router.delete("/account", status_code=status.HTTP_204_NO_CONTENT)
def delete_account(
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    """Delete the user's account and all associated data."""
    db.delete(user)
    db.commit()


# --- Data Operations ---


@router.get("/export", response_model=DataExportResponse)
def export_data(
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    """Full JSON export of the user's data for backup or migration."""
    projects = db.scalars(select(Project).where(Project.user_id == user.id)).all()
    documents = db.scalars(select(Document).where(Document.user_id == user.id)).all()
    memories = db.scalars(select(Memory).where(Memory.user_id == user.id)).all()
    conversations = db.scalars(select(Conversation).where(Conversation.user_id == user.id)).all()
    messages = db.scalars(
        select(Message)
        .join(Conversation, Message.conversation_id == Conversation.id)
        .where(Conversation.user_id == user.id)
    ).all()

    def _proj(p: Project) -> ProjectResponse:
        return ProjectResponse(
            id=p.id,
            name=p.name,
            description=p.description,
            color=p.color,
            is_archived=p.is_archived,
            created_at=p.created_at,
            updated_at=p.updated_at,
            document_count=0,
            conversation_count=0,
        )

    def _doc(d: Document) -> DocumentResponse:
        return DocumentResponse(
            id=d.id,
            title=d.title,
            filename=d.filename,
            mime_type=d.mime_type,
            size_bytes=d.size_bytes,
            status=d.status,
            chunk_count=d.chunk_count,
            project_id=d.project_id,
            created_at=d.created_at,
            updated_at=d.updated_at,
        )

    def _mem(m: Memory) -> MemoryResponse:
        return MemoryResponse(
            id=m.id,
            content=m.content,
            category=m.category,
            project_id=m.project_id,
            created_at=m.created_at,
            updated_at=m.updated_at,
        )

    def _conv(c: Conversation) -> ConversationSummary:
        msg_ct = db.scalar(
            select(func.count(Message.id)).where(Message.conversation_id == c.id)
        )
        return ConversationSummary(
            id=c.id,
            title=c.title,
            project_id=c.project_id,
            is_pinned=c.is_pinned,
            created_at=c.created_at,
            updated_at=c.updated_at,
            message_count=msg_ct or 0,
        )

    def _msg(m: Message) -> MessageResponse:
        import json

        from app.api.v1.chat import _parse_citations

        return MessageResponse(
            id=m.id,
            role=m.role,
            content=m.content,
            citations=_parse_citations(m.citations_json),
            created_at=m.created_at,
        )

    return DataExportResponse(
        exported_at=datetime.now(timezone.utc),
        user=UserResponse.model_validate(user),
        projects=[_proj(p) for p in projects],
        documents=[_doc(d) for d in documents],
        memories=[_mem(m) for m in memories],
        conversations=[_conv(c) for c in conversations],
        messages=[_msg(m) for m in messages],
    )


@router.post("/delete-all-data", status_code=status.HTTP_204_NO_CONTENT)
def delete_all_data(
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    """Delete ALL of the user's data except the account itself.

    Removes: projects (and their documents/conversations via cascade),
    standalone documents, memories, usage records, activity logs, API tokens.
    The user record, password, and AI provider config are kept so the
    account can still be used.
    """
    # Delete via cascades where possible; standalone tables need explicit.
    # Projects cascade to their documents and conversations.
    for p in db.scalars(select(Project).where(Project.user_id == user.id)).all():
        db.delete(p)

    # Standalone documents (not in a project).
    for d in db.scalars(select(Document).where(Document.user_id == user.id, Document.project_id.is_(None))).all():
        db.delete(d)

    # Memories.
    for m in db.scalars(select(Memory).where(Memory.user_id == user.id)).all():
        db.delete(m)

    # Usage records.
    db.execute(select(UsageRecord).where(UsageRecord.user_id == user.id).delete())

    # Activity logs.
    db.execute(select(ActivityLog).where(ActivityLog.user_id == user.id).delete())

    # API tokens.
    db.execute(select(ApiToken).where(ApiToken.user_id == user.id).delete())

    log_activity(db, user, "data.deleted", "All user data removed")
    db.commit()