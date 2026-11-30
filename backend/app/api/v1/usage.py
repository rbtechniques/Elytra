"""Usage routes: aggregate the user's AI token usage."""

import csv
import io
from datetime import datetime, timedelta, timezone

from fastapi import APIRouter, Depends, Query
from fastapi.responses import Response
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.api.deps import get_current_user, get_db
from app.models import UsageRecord, User
from app.schemas import UsageBreakdown, UsageDailyPoint, UsageSummary, UsageTimeSeries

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


def _as_utc_date(dt: datetime) -> datetime:
    """Normalize a possibly-naive UTC timestamp to a tz-aware one for grouping."""
    if dt.tzinfo is None:
        return dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(timezone.utc)


@router.get("/series", response_model=UsageTimeSeries)
def usage_series(
    days: int = Query(default=14, ge=1, le=365, description="Window (days), back from today."),
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
) -> UsageTimeSeries:
    """Per-day token usage over a rolling window — empty days included, so
    charts have a continuous x-axis instead of gaps."""
    window_start = datetime.now(timezone.utc) - timedelta(days=days)

    rows = db.execute(
        select(
            func.date(UsageRecord.created_at),
            func.sum(UsageRecord.prompt_tokens),
            func.sum(UsageRecord.completion_tokens),
            func.count(UsageRecord.id),
        )
        .where(
            UsageRecord.user_id == user.id,
            UsageRecord.created_at >= window_start,
        )
        .group_by(func.date(UsageRecord.created_at))
    ).all()

    by_day: dict[str, tuple[int, int, int]] = {
        str(row[0]): (row[1] or 0, row[2] or 0, row[3] or 0) for row in rows
    }

    # SQLite's func.date returns UTC dates; Postgres with TZ timestamps does
    # too. Walk the calendar days and fill gaps with zeros.
    points: list[UsageDailyPoint] = []
    for i in range(days, -1, -1):
        day = (datetime.now(timezone.utc) - timedelta(days=i)).date()
        key = day.isoformat()
        prompt, completion, count = by_day.get(key, (0, 0, 0))
        points.append(
            UsageDailyPoint(
                date=key,
                prompt_tokens=prompt,
                completion_tokens=completion,
                record_count=count,
            )
        )

    return UsageTimeSeries(period_days=days, points=points)


@router.get("/export.csv")
def usage_export_csv(
    days: int | None = Query(
        default=None,
        ge=1,
        le=3650,
        description="Optional window (days). Omit for all-time.",
    ),
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
) -> Response:
    """Usage records as CSV, for spreadsheets or external dashboards."""
    stmt = select(UsageRecord).where(UsageRecord.user_id == user.id)
    if days is not None:
        stmt = stmt.where(
            UsageRecord.created_at
            >= datetime.now(timezone.utc) - timedelta(days=days)
        )
    records = db.scalars(stmt.order_by(UsageRecord.created_at.asc())).all()

    buf = io.StringIO()
    writer = csv.writer(buf)
    writer.writerow(["created_at", "kind", "model", "prompt_tokens", "completion_tokens"])
    for r in records:
        created = _as_utc_date(r.created_at).isoformat()
        writer.writerow([created, r.kind, r.model, r.prompt_tokens, r.completion_tokens])

    return Response(
        content=buf.getvalue(),
        media_type="text/csv",
        headers={"Content-Disposition": 'attachment; filename="elytra-usage.csv"'},
    )
