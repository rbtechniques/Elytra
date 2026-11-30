"""Memory CRUD: user-approved context that persists across sessions."""

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import select, func
from sqlalchemy.orm import Session

from app.api.deps import get_current_user, get_db, get_owned_memory
from app.models import Memory, Project, User
from app.schemas import MemoryCreate, MemoryResponse, MemoryUpdate

router = APIRouter(prefix="/memory", tags=["memory"])


@router.get("", response_model=list[MemoryResponse])
def list_memories(
    project_id: int | None = None,
    category: str | None = None,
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
    stmt = stmt.order_by(Memory.updated_at.desc())

    memories = db.scalars(stmt).all()
    return [
        MemoryResponse(
            id=m.id,
            content=m.content,
            category=m.category,
            project_id=m.project_id,
            created_at=m.created_at,
        )
        for m in memories
    ]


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
    db.commit()
    db.refresh(memory)
    return MemoryResponse(
        id=memory.id,
        content=memory.content,
        category=memory.category,
        project_id=memory.project_id,
        created_at=memory.created_at,
    )


@router.get("/{memory_id}", response_model=MemoryResponse)
def get_memory(
    memory_id: int,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    memory = get_owned_memory(memory_id, user, db)
    return MemoryResponse(
        id=memory.id,
        content=memory.content,
        category=memory.category,
        project_id=memory.project_id,
        created_at=memory.created_at,
    )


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

    db.commit()
    db.refresh(memory)
    return MemoryResponse(
        id=memory.id,
        content=memory.content,
        category=memory.category,
        project_id=memory.project_id,
        created_at=memory.created_at,
    )


@router.delete("/{memory_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_memory(
    memory_id: int,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    memory = get_owned_memory(memory_id, user, db)
    db.delete(memory)
    db.commit()