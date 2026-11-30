"""Usage routes: aggregate the user's AI token usage."""

from datetime import datetime, timedelta, timezone

from fastapi import APIRouter, Depends, Query
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.api.deps import get_current_user, get_db
from app.models import UsageRecord, User
from app.schemas import UsageBreakdown, UsageSummary

router = APIRouter(prefix="/usage", tags=["usage"])


def _to_breakdown(row) -> UsageBreakdown:
    # row: (key, prompt_tokens, completion_tokens, record_count)
    return UsageBreakdown(
        prompt_tokens=row[1] or 0,
        completion_tokens=row[2] or 0,
        record_count=row[3] or 0,
    )


@router.get("/summary", response_model=UsageSummary)
def usage_summary(
    days: int = Query(default=30, ge=1, le=3650, description="Window (days) for the period numbers."),
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
) -> UsageSummary:
    """Aggregate the user's AI usage over a rolling window plus all-time totals."""
    window_start = datetime.now(timezone.utc) - timedelta(days=days)

    # Period-scoped, grouped by kind.
    by_kind_rows = db.execute(
        select(
            UsageRecord.kind,
            func.sum(UsageRecord.prompt_tokens),
            func.sum(UsageRecord.completion_tokens),
            func.count(UsageRecord.id),
        )
        .where(
            UsageRecord.user_id == user.id,
            UsageRecord.created_at >= window_start,
        )
        .group_by(UsageRecord.kind)
    ).all()

    by_kind: dict[str, UsageBreakdown] = {}
    for row in by_kind_rows:
        by_kind[row[0]] = _to_breakdown(row)

    # Period-scoped, grouped by model.
    by_model_rows = db.execute(
        select(
            UsageRecord.model,
            func.sum(UsageRecord.prompt_tokens),
            func.sum(UsageRecord.completion_tokens),
            func.count(UsageRecord.id),
        )
        .where(
            UsageRecord.user_id == user.id,
            UsageRecord.created_at >= window_start,
        )
        .group_by(UsageRecord.model)
    ).all()

    by_model: dict[str, UsageBreakdown] = {}
    for row in by_model_rows:
        by_model[row[0] or "unknown"] = _to_breakdown(row)

    # Totals for the window.
    period_prompt = sum(b.prompt_tokens for b in by_kind.values())
    period_completion = sum(b.completion_tokens for b in by_kind.values())
    period_count = sum(b.record_count for b in by_kind.values())

    # All-time totals.
    all_time_row = db.execute(
        select(
            func.sum(UsageRecord.prompt_tokens),
            func.sum(UsageRecord.completion_tokens),
            func.count(UsageRecord.id),
        ).where(UsageRecord.user_id == user.id)
    ).one()
    all_time_prompt = all_time_row[0] or 0
    all_time_completion = all_time_row[1] or 0
    all_time_count = all_time_row[2] or 0

    return UsageSummary(
        period_days=days,
        prompt_tokens=period_prompt,
        completion_tokens=period_completion,
        record_count=period_count,
        by_kind=by_kind,
        by_model=by_model,
        all_time_prompt_tokens=all_time_prompt,
        all_time_completion_tokens=all_time_completion,
        all_time_record_count=all_time_count,
    )
