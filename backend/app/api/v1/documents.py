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
    UploadFile,
    status,
)
from sqlalchemy import select, func
from sqlalchemy.orm import Session

from app.api.deps import get_current_user, get_db
from app.core.config import get_settings
from app.models import Document, Project, User
from app.schemas import DocumentResponse
from app.services import process_document_chunks

router = APIRouter(prefix="/documents", tags=["documents"])

# Root where uploaded files live. Driven by settings so containers can use an
# absolute path / mounted volume; relative to CWD in dev. Created on startup.
def _storage_root() -> Path:
    return Path(get_settings().uploads_dir)


def _ensure_storage():
    _storage_root().mkdir(parents=True, exist_ok=True)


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
    )


@router.get("", response_model=list[DocumentResponse])
def list_documents(
    project_id: int | None = None,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    stmt = select(Document).where(Document.user_id == user.id)
    if project_id is not None:
        stmt = stmt.where(Document.project_id == project_id)
    stmt = stmt.order_by(Document.created_at.desc())

    docs = db.scalars(stmt).all()
    return [
        DocumentResponse(
            id=d.id,
            title=d.title,
            filename=d.filename,
            mime_type=d.mime_type,
            size_bytes=d.size_bytes,
            status=d.status,
            chunk_count=d.chunk_count,
            project_id=d.project_id,
            created_at=d.created_at,
        )
        for d in docs
    ]


@router.get("/{document_id}", response_model=DocumentResponse)
def get_document(
    document_id: int, db: Session = Depends(get_db), user: User = Depends(get_current_user)
):
    doc = db.get(Document, document_id)
    if doc is None or doc.user_id != user.id:
        raise HTTPException(status_code=404, detail="Document not found")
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
    )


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

    db.delete(doc)
    db.commit()