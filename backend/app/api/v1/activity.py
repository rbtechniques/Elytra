"""Activity feed: the user's own audit trail of what happened in ELYTRA."""

from fastapi import APIRouter, Depends, Query
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.api.deps import get_current_user, get_db
from app.models import ActivityLog, User
from app.schemas import ActivityEntry

router = APIRouter(prefix="/activity", tags=["activity"])


@router.get("", response_model=list[ActivityEntry])
def list_activity(
    limit: int = Query(default=50, ge=1, le=200),
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    """Most recent actions first, so the feed reads like a changelog."""
    rows = db.scalars(
        select(ActivityLog)
        .where(ActivityLog.user_id == user.id)
        .order_by(ActivityLog.created_at.desc(), ActivityLog.id.desc())
        .limit(limit)
    ).all()
    return rows
