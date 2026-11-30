"""Project CRUD and listing."""

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import select, func
from sqlalchemy.orm import Session, joinedload

from app.api.deps import get_current_user, get_db
from app.models import Project, Document, Conversation, User, Memory
from app.schemas import (
    ProjectCreate,
    ProjectUpdate,
    ProjectResponse,
    DashboardStats,
)

router = APIRouter(prefix="/projects", tags=["projects"])


@router.get("", response_model=list[ProjectResponse])
def list_projects(
    db: Session = Depends(get_db), user: User = Depends(get_current_user)
):
    projects = db.scalars(
        select(Project).where(Project.user_id == user.id).order_by(Project.updated_at.desc())
    ).all()

    # Annotate counts.
    result = []
    for p in projects:
        doc_ct = db.scalar(
            select(func.count(Document.id)).where(Document.project_id == p.id)
        )
        conv_ct = db.scalar(
            select(func.count(Conversation.id)).where(Conversation.project_id == p.id)
        )
        result.append(
            ProjectResponse(
                id=p.id,
                name=p.name,
                description=p.description,
                color=p.color,
                is_archived=p.is_archived,
                created_at=p.created_at,
                document_count=doc_ct or 0,
                conversation_count=conv_ct or 0,
            )
        )
    return result


@router.get("/dashboard/stats", response_model=DashboardStats)
def dashboard_stats(
    db: Session = Depends(get_db), user: User = Depends(get_current_user)
):
    total_projects = db.scalar(
        select(func.count(Project.id)).where(Project.user_id == user.id)
    ) or 0
    total_documents = db.scalar(
        select(func.count(Document.id)).where(Document.user_id == user.id)
    ) or 0
    total_conversations = db.scalar(
        select(func.count(Conversation.id)).where(Conversation.user_id == user.id)
    ) or 0
    total_memories = db.scalar(
        select(func.count(Memory.id)).where(Memory.user_id == user.id)
    ) or 0
    return DashboardStats(
        total_projects=total_projects,
        total_documents=total_documents,
        total_conversations=total_conversations,
        total_memories=total_memories,
    )


@router.post("", response_model=ProjectResponse, status_code=status.HTTP_201_CREATED)
def create_project(
    req: ProjectCreate, db: Session = Depends(get_db), user: User = Depends(get_current_user)
):
    project = Project(
        user_id=user.id,
        name=req.name,
        description=req.description,
        color=req.color,
    )
    db.add(project)
    db.commit()
    db.refresh(project)
    return ProjectResponse(
        id=project.id,
        name=project.name,
        description=project.description,
        color=project.color,
        created_at=project.created_at,
        document_count=0,
        conversation_count=0,
    )


@router.get("/{project_id}", response_model=ProjectResponse)
def get_project(
    project_id: int, db: Session = Depends(get_db), user: User = Depends(get_current_user)
):
    project = db.get(Project, project_id)
    if project is None or project.user_id != user.id:
        raise HTTPException(status_code=404, detail="Project not found")

    doc_ct = db.scalar(
        select(func.count(Document.id)).where(Document.project_id == project_id)
    )
    conv_ct = db.scalar(
        select(func.count(Conversation.id)).where(Conversation.project_id == project_id)
    )
    return ProjectResponse(
        id=project.id,
        name=project.name,
        description=project.description,
        color=project.color,
        is_archived=project.is_archived,
        created_at=project.created_at,
        document_count=doc_ct or 0,
        conversation_count=conv_ct or 0,
    )


@router.patch("/{project_id}", response_model=ProjectResponse)
def update_project(
    project_id: int,
    req: ProjectUpdate,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    project = db.get(Project, project_id)
    if project is None or project.user_id != user.id:
        raise HTTPException(status_code=404, detail="Project not found")

    if req.name is not None:
        project.name = req.name
    if req.description is not None:
        project.description = req.description
    if req.color is not None:
        project.color = req.color
    if req.is_archived is not None:
        project.is_archived = req.is_archived

    db.commit()
    db.refresh(project)

    doc_ct = db.scalar(
        select(func.count(Document.id)).where(Document.project_id == project_id)
    )
    conv_ct = db.scalar(
        select(func.count(Conversation.id)).where(Conversation.project_id == project_id)
    )
    return ProjectResponse(
        id=project.id,
        name=project.name,
        description=project.description,
        color=project.color,
        is_archived=project.is_archived,
        created_at=project.created_at,
        document_count=doc_ct or 0,
        conversation_count=conv_ct or 0,
    )


@router.delete("/{project_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_project(
    project_id: int, db: Session = Depends(get_db), user: User = Depends(get_current_user)
):
    project = db.get(Project, project_id)
    if project is None or project.user_id != user.id:
        raise HTTPException(status_code=404, detail="Project not found")

    db.delete(project)
    db.commit()