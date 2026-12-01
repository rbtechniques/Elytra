"""Global content search: semantic + keyword search across the user's documents."""

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.orm import Session

from app.api.deps import get_current_user, get_db
from app.models import Project, User
from app.schemas import SearchResponse
from app.services import search_chunks

router = APIRouter(prefix="/search", tags=["search"])


def _user_ai_settings(user: User) -> tuple[str | None, str | None, str | None, str | None]:
    """Effective AI provider args for this user.

    When the user hasn't configured a provider (or chose "none"), returns
    Nones so the app-level .env defaults (AI_PROVIDER etc.) apply instead.
    Mirrors the helper in chat.py — kept local to avoid a circular import.
    """
    if user.ai_provider and user.ai_provider != "none":
        return user.ai_provider, user.ai_api_key, user.ai_base_url, user.ai_model
    return None, None, None, None


@router.get("", response_model=SearchResponse)
async def search_documents(
    q: str = Query(..., min_length=1, max_length=500, description="Search query"),
    project_id: int | None = Query(default=None, description="Restrict to one project"),
    top_k: int = Query(default=5, ge=1, le=20),
    threshold: float = Query(default=0.3, ge=0.0, le=1.0),
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    """Search document content (embeddings when configured, keyword overlap
    otherwise) and return the best-matching chunks."""
    if project_id is not None:
        project = db.get(Project, project_id)
        if project is None or project.user_id != user.id:
            raise HTTPException(status_code=404, detail="Project not found")

    provider, api_key, base_url, _model = _user_ai_settings(user)
    hits = await search_chunks(
        db,
        query=q,
        user_id=user.id,
        project_id=project_id,
        top_k=top_k,
        similarity_threshold=threshold,
        embedding_provider=provider,
        embedding_api_key=api_key,
        embedding_base_url=base_url,
    )

    # search_chunks may have added an embedding UsageRecord riding the session;
    # commit it so it persists even though this is a read-only endpoint.
    db.commit()

    return SearchResponse(query=q, hits=hits)
