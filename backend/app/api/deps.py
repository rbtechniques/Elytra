"""Shared FastAPI dependencies: the current user, ownership helpers, and
activity logging.

Every private resource in ELYTRA passes through these helpers, so an
authorization check is never something a route can forget to write.
"""

from datetime import datetime, timezone

from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.db import get_db
from app.core.security import decode_access_token
from app.models import ActivityLog, ApiToken, Conversation, Document, Memory, Project, User

bearer_scheme = HTTPBearer(auto_error=False)

CREDENTIALS_EXCEPTION = HTTPException(
    status_code=status.HTTP_401_UNAUTHORIZED,
    detail="Could not validate credentials",
    headers={"WWW-Authenticate": "Bearer"},
)

# How stale a token's last_used_at can get before we bother writing it again.
_TOKEN_TOUCH_INTERVAL = 300  # seconds


def log_activity(db: Session, user: User, action: str, detail: str | None = None) -> None:
    """Append a row to the user's activity feed. Fire-and-forget: rides the
    caller's commit, and a failed log never blocks the action itself."""
    try:
        db.add(ActivityLog(user_id=user.id, action=action, detail=detail))
    except Exception:
        pass


def _auth_with_api_token(db: Session, credentials: str) -> User | None:
    """Resolve a raw API token to its owner, or None.

    Tokens are stored as SHA-256 hashes; the raw value is only ever shown
    once, at creation. A hit also records last_used_at (throttled so
    every request isn't a write).
    """
    import hashlib

    digest = hashlib.sha256(credentials.encode("utf-8")).hexdigest()
    token = db.scalar(
        select(ApiToken).where(ApiToken.token_hash == digest)
    )
    if token is None:
        return None

    now = datetime.now(timezone.utc)
    last = token.last_used_at
    if last is not None:
        last_naive = last if last.tzinfo is None else last.replace(tzinfo=None)
        if abs((now.replace(tzinfo=None) - last_naive).total_seconds()) < _TOKEN_TOUCH_INTERVAL:
            pass  # recent enough; skip the write
        else:
            token.last_used_at = now
    else:
        token.last_used_at = now

    user = db.get(User, token.user_id)
    if user is None or not user.is_active:
        return None
    return user


def get_current_user(
    credentials: HTTPAuthorizationCredentials | None = Depends(bearer_scheme),
    db: Session = Depends(get_db),
) -> User:
    if credentials is None or not credentials.credentials:
        raise CREDENTIALS_EXCEPTION

    # JWT first (the interactive path); fall back to a long-lived API token
    # so programmatic clients can use the same Bearer header everywhere.
    token_value = credentials.credentials
    try:
        payload = decode_access_token(token_value)
        user_id = int(payload["sub"])
    except Exception:
        user = _auth_with_api_token(db, token_value)
        if user is None:
            raise CREDENTIALS_EXCEPTION
        return user

    user = db.get(User, user_id)
    if user is None or not user.is_active:
        raise CREDENTIALS_EXCEPTION
    return user


def get_owned_project(project_id: int, user: User, db: Session) -> Project:
    """Fetch a project, enforcing that the caller owns it."""
    project = db.get(Project, project_id)
    if project is None or project.user_id != user.id:
        # 404 rather than 403: do not reveal that another user's id exists.
        raise HTTPException(status_code=404, detail="Project not found")
    return project


def get_owned_document(document_id: int, user: User, db: Session) -> Document:
    document = db.get(Document, document_id)
    if document is None or document.user_id != user.id:
        raise HTTPException(status_code=404, detail="Document not found")
    return document


def get_owned_conversation(conversation_id: int, user: User, db: Session) -> Conversation:
    conversation = db.get(Conversation, conversation_id)
    if conversation is None or conversation.user_id != user.id:
        raise HTTPException(status_code=404, detail="Conversation not found")
    return conversation


def get_owned_memory(memory_id: int, user: User, db: Session) -> Memory:
    memory = db.get(Memory, memory_id)
    if memory is None or memory.user_id != user.id:
        raise HTTPException(status_code=404, detail="Memory not found")
    return memory
