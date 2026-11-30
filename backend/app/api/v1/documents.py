"""Document upload, listing, and management."""

import base64
import os
import shutil
import uuid
from pathlib import Path

from fastapi import (
    APIRouter,
    Depends,
    File,
    HTTPException,
    Query,
    UploadFile,
    status,
)
from fastapi.responses import FileResponse
from sqlalchemy import or_, select, func, delete
from sqlalchemy.orm import Session

from app.api.deps import get_current_user, get_db, log_activity
from app.core.config import get_settings
from app.models import Document, DocumentChunk, Project, User
from app.schemas import (
    DocumentPreview,
    DocumentResponse,
    BulkDeleteRequest,
)
from app.services import process_document_chunks

router = APIRouter(prefix="/documents", tags=["documents"])

# Root where uploaded files live. Driven by settings so containers can use an
# absolute path / mounted volume; relative to CWD in dev. Created on startup.
def _storage_root() -> Path:
    return Path(get_settings().uploads_dir)


def _ensure_storage():
    _storage_root().mkdir(parents=True, exist_ok=True)


def _doc_response(doc: Document) -> DocumentResponse:
    return DocumentResponse(
        id=doc.id,
        title=doc.title,
        filename=doc.filename,
        mime_type=doc.mime_type,
        size_bytes=doc.size_bytes,
        status=doc.status,
        chunk_count=doc.chunk_count,
        project_id=doc.project_id,
        created_at=doc.created_at,
        updated_at=doc.updated_at,
    )


@router.post("/upload", response_model=DocumentResponse, status_code=status.HTTP_201_CREATED)
async def upload_document(
    file: UploadFile = File(...),
    project_id: int | None = None,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    settings = get_settings()
    _ensure_storage()

    # Validate extension.
    ext = Path(file.filename or "").suffix.lower()
    if ext not in settings.allowed_upload_exts:
        raise HTTPException(
            status_code=400,
            detail=f"File type {ext} not allowed. Allowed: {', '.join(settings.allowed_upload_exts)}",
        )

    # Optional project scope — must belong to the user.
    if project_id is not None:
        project = db.get(Project, project_id)
        if project is None or project.user_id != user.id:
            raise HTTPException(status_code=404, detail="Project not found")

    # Read and check size.
    content = await file.read()
    size = len(content)
    max_bytes = settings.max_upload_mb * 1024 * 1024
    if size > max_bytes:
        raise HTTPException(
            status_code=413,
            detail=f"File too large. Max {settings.max_upload_mb} MB.",
        )

    # Sanitize and generate a unique storage path.
    safe_name = f"{uuid.uuid4().hex}_{Path(file.filename).name}"
    storage_path = _storage_root() / str(user.id) / safe_name
    storage_path.parent.mkdir(parents=True, exist_ok=True)

    with open(storage_path, "wb") as out:
        out.write(content)

    # Detect mime type (simple, file-extension based).
    mime = "application/octet-stream"
    if ext == ".pdf":
        mime = "application/pdf"
    elif ext in (".txt", ".md"):
        mime = "text/plain"
    elif ext == ".docx":
        mime = "application/vnd.openxmlformats-officedocument.wordprocessingml.document"

    doc = Document(
        user_id=user.id,
        project_id=project_id,
        title=Path(file.filename).stem,
        filename=file.filename,
        mime_type=mime,
        size_bytes=size,
        storage_path=str(storage_path.relative_to(_storage_root())),
        status="processing",
        chunk_count=0,
    )
    db.add(doc)
    db.commit()
    db.refresh(doc)

    # Process document in background (chunking + embeddings).
    try:
        await process_document_chunks(db, doc.id, str(_storage_root() / doc.storage_path))
    except Exception as _exc:  # noqa: BLE001
        import traceback
        traceback.print_exc()
        print(f"[documents] processing doc {doc.id} failed: {_exc!r}")
        doc.status = "error"
        db.commit()

    log_activity(db, user, "document.uploaded", f"{file.filename} ({size} bytes)")
    db.commit()
    db.refresh(doc)

    return _doc_response(doc)


@router.get("", response_model=list[DocumentResponse])
def list_documents(
    project_id: int | None = None,
    q: str | None = Query(default=None, description="Keyword filter on title/filename"),
    status_filter: str | None = Query(
        default=None,
        alias="status",
        description="Filter by processing status: ready | processing | error",
    ),
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    stmt = select(Document).where(Document.user_id == user.id)
    if project_id is not None:
        stmt = stmt.where(Document.project_id == project_id)
    if q:
        # Keyword search across title and filename (case-insensitive LIKE).
        like = f"%{q}%"
        stmt = stmt.where(or_(Document.title.ilike(like), Document.filename.ilike(like)))
    if status_filter in ("ready", "processing", "error"):
        stmt = stmt.where(Document.status == status_filter)
    stmt = stmt.order_by(Document.created_at.desc())

    docs = db.scalars(stmt).all()
    return [_doc_response(d) for d in docs]


@router.get("/{document_id}", response_model=DocumentResponse)
def get_document(
    document_id: int, db: Session = Depends(get_db), user: User = Depends(get_current_user)
):
    doc = db.get(Document, document_id)
    if doc is None or doc.user_id != user.id:
        raise HTTPException(status_code=404, detail="Document not found")
    return _doc_response(doc)


@router.get("/{document_id}/download")
def download_document(
    document_id: int, db: Session = Depends(get_db), user: User = Depends(get_current_user)
):
    """Serve the original file with a clean, auth-checked URL.

    Replaces the old unauthenticated /uploads/... paths: the route verifies
    ownership, and the resolved path is validated to stay inside the
    storage root so no stored path can escape it.
    """
    doc = db.get(Document, document_id)
    if doc is None or doc.user_id != user.id:
        raise HTTPException(status_code=404, detail="Document not found")

    root = _storage_root().resolve()
    file_path = (root / doc.storage_path).resolve()
    if not str(file_path).startswith(str(root)):
        raise HTTPException(status_code=400, detail="Invalid storage path")
    if not file_path.exists():
        raise HTTPException(status_code=410, detail="File no longer in storage")

    return FileResponse(
        path=file_path,
        media_type=doc.mime_type,
        filename=doc.filename,
    )


@router.get("/{document_id}/preview", response_model=DocumentPreview)
def preview_document(
    document_id: int,
    chunks: int = Query(default=5, ge=1, le=25, description="How many chunks to return"),
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    """First N chunks of a document, so the UI can show a quick look without
    downloading the file."""
    doc = db.get(Document, document_id)
    if doc is None or doc.user_id != user.id:
        raise HTTPException(status_code=404, detail="Document not found")

    rows = db.scalars(
        select(DocumentChunk)
        .where(DocumentChunk.document_id == doc.id)
        .order_by(DocumentChunk.ordinal.asc())
        .limit(chunks)
    ).all()
    return DocumentPreview(
        document_id=doc.id,
        chunks=[r.content for r in rows],
        total_chunks=doc.chunk_count,
    )


@router.post("/{document_id}/reindex", response_model=DocumentResponse)
async def reindex_document(
    document_id: int, db: Session = Depends(get_db), user: User = Depends(get_current_user)
):
    """Re-run extraction, chunking, and embedding for a document.

    Useful after an upload failed (status=error) or after changing the AI
    provider/model that produced the original embeddings.
    """
    doc = db.get(Document, document_id)
    if doc is None or doc.user_id != user.id:
        raise HTTPException(status_code=404, detail="Document not found")

    file_path = _storage_root() / doc.storage_path
    if not file_path.exists():
        raise HTTPException(status_code=410, detail="Original file no longer in storage")

    # Drop stale chunks before re-embedding; the cascade handles the rows.
    db.execute(delete(DocumentChunk).where(DocumentChunk.document_id == doc.id))
    doc.status = "processing"
    db.commit()

    try:
        chunk_count = await process_document_chunks(db, doc.id, str(file_path))
    except Exception:
        doc.status = "error"
        db.commit()
        raise HTTPException(status_code=400, detail="Reindex failed — see server logs")

    log_activity(db, user, "document.reindexed", f"{doc.filename} ({chunk_count} chunks)")
    db.commit()
    db.refresh(doc)
    return _doc_response(doc)


@router.post("/bulk-delete")
def bulk_delete_documents(
    req: BulkDeleteRequest,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    """Delete several documents in one call; returns how many were removed."""
    docs = db.scalars(
        select(Document).where(
            Document.user_id == user.id, Document.id.in_(req.ids)
        )
    ).all()
    if not docs:
        return {"deleted": 0}

    for doc in docs:
        try:
            file_path = _storage_root() / doc.storage_path
            if file_path.exists():
                file_path.unlink()
        except Exception:
            pass  # the DB row is the source of truth
        db.delete(doc)

    log_activity(db, user, "documents.deleted", f"{len(docs)} document(s)")
    db.commit()
    return {"deleted": len(docs)}


@router.delete("/{document_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_document(
    document_id: int, db: Session = Depends(get_db), user: User = Depends(get_current_user)
):
    doc = db.get(Document, document_id)
    if doc is None or doc.user_id != user.id:
        raise HTTPException(status_code=404, detail="Document not found")

    # Delete the file from storage.
    try:
        file_path = _storage_root() / doc.storage_path
        if file_path.exists():
            file_path.unlink()
    except Exception:
        # Log but don't block — the DB row is the source of truth.
        pass

    log_activity(db, user, "document.deleted", doc.filename)
    db.delete(doc)
    db.commit()