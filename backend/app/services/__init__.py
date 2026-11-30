"""Service layer: document processing, embeddings, RAG retrieval."""

from __future__ import annotations

import json
import math
import re
from pathlib import Path
from typing import Iterable

from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.models import Document, DocumentChunk, UsageRecord, User
from app.schemas import SearchHit

# --------------------------------------------------------------------
# Text extraction
# --------------------------------------------------------------------


def extract_text_from_pdf(file_path: Path) -> list[tuple[int, str]]:
    """Return a list of (page_number, text) for a PDF.
    Requires `pypdf` (pure Python, no native deps).
    """
    try:
        from pypdf import PdfReader
    except ImportError:
        raise RuntimeError("pypdf not installed. Add it to pyproject.toml to enable PDF extraction.")

    reader = PdfReader(str(file_path))
    pages = []
    for i, page in enumerate(reader.pages, start=1):
        text = page.extract_text() or ""
        pages.append((i, text))
    return pages


def extract_text_from_txt(file_path: Path) -> list[tuple[int, str]]:
    """Read a text file as a single 'page'."""
    text = file_path.read_text(encoding="utf-8", errors="ignore")
    return [(1, text)]


def extract_text_from_docx(file_path: Path) -> list[tuple[int, str]]:
    """Extract text from a .docx file (one page)."""
    try:
        from docx import Document as DocxDocument
    except ImportError:
        raise RuntimeError("python-docx not installed. Add it to pyproject.toml to enable DOCX extraction.")

    doc = DocxDocument(str(file_path))
    text = "\n".join(p.text for p in doc.paragraphs if p.text.strip())
    return [(1, text)]


EXTRACTORS = {
    ".pdf": extract_text_from_pdf,
    ".txt": extract_text_from_txt,
    ".md": extract_text_from_txt,
    ".docx": extract_text_from_docx,
}


def extract_text(file_path: Path, ext: str) -> list[tuple[int, str]]:
    """Dispatch to the right extractor for the given extension."""
    extractor = EXTRACTORS.get(ext.lower())
    if extractor is None:
        raise ValueError(f"No extractor for extension {ext}")
    return extractor(file_path)


# --------------------------------------------------------------------
# Chunking
# --------------------------------------------------------------------


def chunk_text(text: str, max_chars: int = 1000, overlap: int = 200) -> list[str]:
    """Split text into overlapping chunks by character count.
    Keeps paragraphs intact when possible, then falls back to fixed-size windows.
    """
    # Normalize whitespace.
    text = re.sub(r"\s+", " ", text).strip()
    if len(text) <= max_chars:
        return [text] if text else []

    # Try to split on sentence boundaries first.
    sentences = re.split(r"(?<=[.!?])\s+", text)
    chunks = []
    current = ""

    for sent in sentences:
        if len(current) + len(sent) + 1 <= max_chars:
            current = (current + " " + sent).strip()
        else:
            if current:
                chunks.append(current)
            # Start a new chunk with overlap from the end of the previous.
            overlap_text = current[-overlap:] if len(current) > overlap else current
            current = (overlap_text + " " + sent).strip()

    if current:
        chunks.append(current)

    return chunks


# --------------------------------------------------------------------
# Embeddings (provider-independent)
# --------------------------------------------------------------------


async def get_embedding(
    text: str,
    provider: str | None = None,
    api_key: str | None = None,
    base_url: str | None = None,
    model: str | None = None,
) -> tuple[list[float], dict[str, int]]:
    """Get an embedding for `text` using the configured AI provider.
    Returns a (vector, usage_dict) pair. The provider layer falls back to a
    deterministic hash vector when no provider is configured (dev-friendly,
    zero-cost), and reports a token estimate so usage isn't silently dropped.
    """
    from app.services.ai import get_embedding as ai_get_embedding

    return await ai_get_embedding(
        text, provider=provider, api_key=api_key, base_url=base_url, model=model
    )


async def process_document_chunks(
    db: Session,
    document_id: int,
    file_path: str,
) -> int:
    """Full pipeline: extract -> chunk -> embed -> store chunks.
    Returns the number of chunks created.
    """
    document = db.get(Document, document_id)
    if document is None:
        raise ValueError(f"Document {document_id} not found")

    ext = Path(document.filename).suffix.lower()
    path = Path(file_path)

    if not path.exists():
        raise FileNotFoundError(f"File not found at {path}")

    pages = extract_text(path, ext)
    if not pages:
        return 0

    all_chunks = []
    for page_num, page_text in pages:
        chunks = chunk_text(page_text)
        for i, chunk in enumerate(chunks):
            all_chunks.append(
                {
                    "ordinal": len(all_chunks),
                    "content": chunk,
                    "page": page_num,
                }
            )

    if not all_chunks:
        return 0

    # Use the user's AI provider settings if configured, else global.
    user = db.get(User, document.user_id)
    provider_args = (
        dict(
            provider=user.ai_provider,
            api_key=user.ai_api_key,
            base_url=user.ai_base_url,
        )
        if user is not None
        else {}
    )

    # Embedding model actually used for this batch — recorded on the usage row
    # so the summary can break down by model.
    embedding_model = get_settings().ai_embedding_model

    # Generate embeddings and store. Accumulate embedding tokens across all
    # chunks, then record a single batched usage row per document rather than
    # one row per chunk (avoids row explosion on large docs).
    emb_prompt_tokens = 0
    emb_completion_tokens = 0
    for c in all_chunks:
        embedding, emb_usage = await get_embedding(
            c["content"],
            model=embedding_model,
            **provider_args,
        )
        emb_prompt_tokens += emb_usage.get("prompt_tokens", 0)
        emb_completion_tokens += emb_usage.get("completion_tokens", 0)

        embedding_json = json.dumps(embedding)

        chunk = DocumentChunk(
            document_id=document.id,
            ordinal=c["ordinal"],
            content=c["content"],
            page=c["page"],
            embedding_json=embedding_json,
        )
        db.add(chunk)

    document.chunk_count = len(all_chunks)
    document.status = "ready"

    if document.user_id and (emb_prompt_tokens or emb_completion_tokens):
        db.add(
            UsageRecord(
                user_id=document.user_id,
                kind="embedding",
                model=embedding_model,
                prompt_tokens=emb_prompt_tokens,
                completion_tokens=emb_completion_tokens,
            )
        )

    db.commit()
    return len(all_chunks)


# --------------------------------------------------------------------
# Vector search (cosine similarity)
# --------------------------------------------------------------------


def cosine_similarity(a: list[float], b: list[float]) -> float:
    if not a or not b or len(a) != len(b):
        return 0.0
    dot = sum(x * y for x, y in zip(a, b))
    norm_a = math.sqrt(sum(x * x for x in a))
    norm_b = math.sqrt(sum(y * y for y in b))
    if norm_a == 0 or norm_b == 0:
        return 0.0
    return dot / (norm_a * norm_b)


async def search_chunks(
    db: Session,
    query: str,
    user_id: int,
    project_id: int | None = None,
    document_ids: list[int] | None = None,
    top_k: int = 5,
    similarity_threshold: float = 0.3,
    embedding_provider: str | None = None,
    embedding_api_key: str | None = None,
    embedding_base_url: str | None = None,
) -> list[SearchHit]:
    """Vector similarity search over document chunks owned by the user.
    Falls back to simple text search if no embeddings are available.
    """
    # Build the base query for chunks the user can see.
    from sqlalchemy import select, and_

    stmt = select(DocumentChunk).join(Document).where(Document.user_id == user_id)

    if project_id is not None:
        stmt = stmt.where(Document.project_id == project_id)
    if document_ids is not None:
        stmt = stmt.where(Document.id.in_(document_ids))

    chunks = db.scalars(stmt).all()

    if not chunks:
        return []

    # Embed the query only when there's something to search, and degrade to
    # text-overlap scoring if the provider has no working embeddings endpoint.
    query_embedding: list[float] | None = None
    query_emb_usage: dict[str, int] = {}
    try:
        query_embedding, query_emb_usage = await get_embedding(
            query,
            provider=embedding_provider,
            api_key=embedding_api_key,
            base_url=embedding_base_url,
        )
    except Exception:
        query_embedding = None

    # Record a usage row when the query embedding succeeded. Only committed
    # here — the caller (chat endpoint) will commit its own work; adding this
    # now lets it ride that commit, and degrades to no-op if we never get a
    # real vector.
    if query_embedding is not None and user_id:
        db.add(
            UsageRecord(
                user_id=user_id,
                kind="embedding",
                model=get_settings().ai_embedding_model,
                prompt_tokens=query_emb_usage.get("prompt_tokens", 0),
                completion_tokens=query_emb_usage.get("completion_tokens", 0),
            )
        )

    scored = []
    for chunk in chunks:
        if chunk.embedding_json and query_embedding:
            emb = json.loads(chunk.embedding_json)
            score = cosine_similarity(query_embedding, emb)
        else:
            # Fallback: simple text overlap score.
            score = _text_overlap_score(query, chunk.content)

        if score >= similarity_threshold:
            doc = db.get(Document, chunk.document_id)
            scored.append(
                SearchHit(
                    document_id=doc.id,
                    document_title=doc.title,
                    chunk_id=chunk.id,
                    snippet=chunk.content[:300],
                    # Chunks are ~1000 chars (chunk_text), so this is a
                    # bounded, prompt-safe context window for the LLM.
                    context=chunk.content,
                    page=chunk.page,
                    score=score,
                )
            )

    scored.sort(key=lambda h: h.score, reverse=True)
    return scored[:top_k]


def _text_overlap_score(query: str, text: str) -> float:
    """Simple Jaccard-ish overlap for fallback search."""
    q_words = set(query.lower().split())
    t_words = set(text.lower().split())
    if not q_words or not t_words:
        return 0.0
    intersection = len(q_words & t_words)
    union = len(q_words | t_words)
    return intersection / union