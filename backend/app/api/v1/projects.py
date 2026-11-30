"""Project CRUD and listing."""

from datetime import datetime, timedelta, timezone

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import select, func
from sqlalchemy.orm import Session, joinedload

from app.api.deps import get_current_user, get_db, log_activity
from app.models import Project, Document, Conversation, User, Memory
from app.schemas import (
    ProjectCreate,
    ProjectDuplicateRequest,
    ProjectUpdate,
    ProjectResponse,
    BulkDeleteRequest,
    DashboardStats,
    DashboardTrends,
)

router = APIRouter(prefix="/projects", tags=["projects"])


def _project_response(
    p: Project,
    db: Session,
    document_count: int | None = None,
    conversation_count: int | None = None,
) -> ProjectResponse:
    """Build a ProjectResponse, counting documents/conversations if not given."""
    if document_count is None:
        document_count = (
            db.scalar(select(func.count(Document.id)).where(Document.project_id == p.id)) or 0
        )
    if conversation_count is None:
        conversation_count = (
            db.scalar(select(func.count(Conversation.id)).where(Conversation.project_id == p.id))
            or 0
        )
    return ProjectResponse(
        id=p.id,
        name=p.name,
        description=p.description,
        color=p.color,
        is_archived=p.is_archived,
        created_at=p.created_at,
        updated_at=p.updated_at,
        document_count=document_count,
        conversation_count=conversation_count,
    )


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
            _project_response(p, db, doc_ct or 0, conv_ct or 0)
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


@router.get("/dashboard/trends", response_model=DashboardTrends)
def dashboard_trends(
    days: int = 7,
    db: Session = Depends(get_db), user: User = Depends(get_current_user)
):
    """Creation counts over a rolling window vs. all-time totals, so the
    dashboard can show real trend labels instead of hard-coded numbers."""
    window_start = datetime.now(timezone.utc) - timedelta(days=days)

    def _windowed_and_total(model, user_col) -> tuple[int, int]:
        total = db.scalar(
            select(func.count(model.id)).where(user_col == user.id)
        ) or 0
        windowed = db.scalar(
            select(func.count(model.id)).where(
                user_col == user.id, model.created_at >= window_start
            )
        ) or 0
        return windowed, total

    new_projects, total_projects = _windowed_and_total(Project, Project.user_id)
    new_documents, total_documents = _windowed_and_total(Document, Document.user_id)
    new_conversations, total_conversations = _windowed_and_total(
        Conversation, Conversation.user_id
    )
    new_memories, total_memories = _windowed_and_total(Memory, Memory.user_id)

    return DashboardTrends(
        window_days=days,
        new_projects=new_projects,
        new_documents=new_documents,
        new_conversations=new_conversations,
        new_memories=new_memories,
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
    log_activity(db, user, "project.created", project.name)
    db.commit()
    db.refresh(project)
    return _project_response(project, db, 0, 0)


@router.post("/bulk-delete")
def bulk_delete_projects(
    req: BulkDeleteRequest,
    db: Session = Depends(get_db), user: User = Depends(get_current_user)
):
    """Delete several projects (with their documents and conversations)."""
    projects = db.scalars(
        select(Project).where(Project.user_id == user.id, Project.id.in_(req.ids))
    ).all()
    if not projects:
        return {"deleted": 0}

    for p in projects:
        db.delete(p)  # cascades to documents and conversations
    log_activity(db, user, "projects.deleted", f"{len(projects)} project(s)")
    db.commit()
    return {"deleted": len(projects)}


@router.get("/{project_id}", response_model=ProjectResponse)
def get_project(
    project_id: int, db: Session = Depends(get_db), user: User = Depends(get_current_user)
):
    project = db.get(Project, project_id)
    if project is None or project.user_id != user.id:
        raise HTTPException(status_code=404, detail="Project not found")
    return _project_response(project, db)


@router.post("/{project_id}/duplicate", response_model=ProjectResponse, status_code=status.HTTP_201_CREATED)
def duplicate_project(
    project_id: int,
    req: ProjectDuplicateRequest | None = None,
    db: Session = Depends(get_db), user: User = Depends(get_current_user)
):
    """Clone a project (name, description, color) — no documents/conversations
    are copied, so duplicates stay cheap and predictable."""
    source = db.get(Project, project_id)
    if source is None or source.user_id != user.id:
        raise HTTPException(status_code=404, detail="Project not found")

    req = req or ProjectDuplicateRequest()
    copy = Project(
        user_id=user.id,
        name=(req.name or f"{source.name} (copy)")[:120],
        description=source.description,
        color=source.color,
    )
    db.add(copy)
    log_activity(db, user, "project.duplicated", f"{copy.name} from {source.name}")
    db.commit()
    db.refresh(copy)
    return _project_response(copy, db, 0, 0)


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

    log_activity(db, user, "project.updated", project.name)
    db.commit()
    db.refresh(project)
    return _project_response(project, db)


@router.delete("/{project_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_project(
    project_id: int, db: Session = Depends(get_db), user: User = Depends(get_current_user)
):
    project = db.get(Project, project_id)
    if project is None or project.user_id != user.id:
        raise HTTPException(status_code=404, detail="Project not found")

    log_activity(db, user, "project.deleted", project.name)
    db.delete(project)
    db.commit()