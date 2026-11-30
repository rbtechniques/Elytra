"""Memory CRUD: user-approved context that persists across sessions."""

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import select, or_
from sqlalchemy.orm import Session

from app.api.deps import get_current_user, get_db, get_owned_memory, log_activity
from app.models import Memory, Project, User
from app.schemas import MemoryCreate, MemoryResponse, MemoryUpdate

router = APIRouter(prefix="/memory", tags=["memory"])


def _memory_response(m: Memory) -> MemoryResponse:
    return MemoryResponse(
        id=m.id,
        content=m.content,
        category=m.category,
        project_id=m.project_id,
        created_at=m.created_at,
        updated_at=m.updated_at,
    )


@router.get("", response_model=list[MemoryResponse])
def list_memories(
    project_id: int | None = None,
    category: str | None = None,
    q: str | None = Query(default=None, description="Keyword filter on content"),
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    stmt = select(Memory).where(Memory.user_id == user.id)
    if project_id is not None:
        # Verify project ownership.
        proj = db.get(Project, project_id)
        if proj is None or proj.user_id != user.id:
            raise HTTPException(status_code=404, detail="Project not found")
        stmt = stmt.where(Memory.project_id == project_id)
    if category:
        stmt = stmt.where(Memory.category == category)
    if q:
        # Keyword search across the memory content (case-insensitive LIKE).
        like = f"%{q}%"
        stmt = stmt.where(Memory.content.ilike(like))
    stmt = stmt.order_by(Memory.updated_at.desc())

    memories = db.scalars(stmt).all()
    return [_memory_response(m) for m in memories]


@router.post("", response_model=MemoryResponse, status_code=status.HTTP_201_CREATED)
def create_memory(
    req: MemoryCreate,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    if req.project_id is not None:
        proj = db.get(Project, req.project_id)
        if proj is None or proj.user_id != user.id:
            raise HTTPException(status_code=404, detail="Project not found")

    memory = Memory(
        user_id=user.id,
        project_id=req.project_id,
        content=req.content,
        category=req.category,
    )
    db.add(memory)
    log_activity(db, user, "memory.created", memory.content[:80])
    db.commit()
    db.refresh(memory)
    return _memory_response(memory)


@router.get("/{memory_id}", response_model=MemoryResponse)
def get_memory(
    memory_id: int,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    memory = get_owned_memory(memory_id, user, db)
    return _memory_response(memory)


@router.patch("/{memory_id}", response_model=MemoryResponse)
def update_memory(
    memory_id: int,
    req: MemoryUpdate,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    memory = get_owned_memory(memory_id, user, db)

    if req.content is not None:
        memory.content = req.content
    if req.category is not None:
        memory.category = req.category

    log_activity(db, user, "memory.updated", memory.content[:80])
    db.commit()
    db.refresh(memory)
    return _memory_response(memory)


@router.delete("/{memory_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_memory(
    memory_id: int,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    memory = get_owned_memory(memory_id, user, db)
    log_activity(db, user, "memory.deleted", memory.content[:80])
    db.delete(memory)
    db.commit()
