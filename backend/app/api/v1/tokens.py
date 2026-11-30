"""Personal API tokens: create, list, and revoke long-lived Bearer credentials.

The raw token is shown exactly once, on creation — afterwards only its
SHA-256 hash and an 8-char display prefix are kept.
"""

import hashlib
import secrets

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.api.deps import get_current_user, get_db, log_activity
from app.models import ApiToken, User
from app.schemas import ApiTokenCreate, ApiTokenCreated, ApiTokenResponse

router = APIRouter(prefix="/tokens", tags=["tokens"])

_TOKEN_BYTES = 32
_TOKEN_PREFIX_LEN = 8


@router.post("", response_model=ApiTokenCreated, status_code=status.HTTP_201_CREATED)
def create_token(
    req: ApiTokenCreate,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    raw = "ely_" + secrets.token_urlsafe(_TOKEN_BYTES)
    digest = hashlib.sha256(raw.encode("utf-8")).hexdigest()

    token = ApiToken(
        user_id=user.id,
        name=req.name,
        token_hash=digest,
        prefix=raw[:_TOKEN_PREFIX_LEN + 4],  # keep the "ely_" tag in the prefix
    )
    db.add(token)
    log_activity(db, user, "token.created", req.name)
    db.commit()
    db.refresh(token)

    return ApiTokenCreated(
        id=token.id,
        name=token.name,
        prefix=token.prefix,
        created_at=token.created_at,
        last_used_at=token.last_used_at,
        token=raw,
    )


@router.get("", response_model=list[ApiTokenResponse])
def list_tokens(
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    rows = db.scalars(
        select(ApiToken)
        .where(ApiToken.user_id == user.id)
        .order_by(ApiToken.created_at.desc())
    ).all()
    return rows


@router.delete("/{token_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_token(
    token_id: int,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    token = db.get(ApiToken, token_id)
    if token is None or token.user_id != user.id:
        raise HTTPException(status_code=404, detail="Token not found")

    log_activity(db, user, "token.deleted", token.name)
    db.delete(token)
    db.commit()
