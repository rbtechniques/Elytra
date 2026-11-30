"""Authentication routes: register, login, and current-user."""

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.api.deps import get_current_user, log_activity
from app.core.db import get_db
from app.core.security import create_access_token, hash_password, verify_password
from app.models import User
from app.schemas import LoginRequest, RegisterRequest, TokenResponse, UserResponse

router = APIRouter(prefix="/auth", tags=["auth"])


@router.post("/register", response_model=TokenResponse, status_code=status.HTTP_201_CREATED)
def register(req: RegisterRequest, db: Session = Depends(get_db)):
    # Check for existing email or username.
    existing = db.scalar(
        select(User).where((User.email == req.email) | (User.username == req.username))
    )
    if existing:
        raise HTTPException(status_code=400, detail="Email or username already registered")

    salt, iterations, digest = hash_password(req.password)

    user = User(
        email=req.email,
        username=req.username,
        full_name=req.full_name,
        password_salt=salt.hex(),
        password_iterations=iterations,
        password_hash=digest,
    )
    db.add(user)
    log_activity(db, user, "user.registered", user.username)
    db.commit()
    db.refresh(user)

    token = create_access_token(str(user.id), user.username)
    return TokenResponse(
        access_token=token,
        expires_in=60 * 60 * 24 * 7,  # 7 days
    )


@router.post("/login", response_model=TokenResponse)
def login(req: LoginRequest, db: Session = Depends(get_db)):
    # Accept email or username in the 'identifier' field.
    is_email = "@" in req.identifier
    user = db.scalar(
        select(User).where(
            User.email == req.identifier if is_email else User.username == req.identifier
        )
    )

    if user is None or not verify_password(
        req.password,
        user.password_salt,
        user.password_iterations,
        user.password_hash,
    ):
        raise HTTPException(status_code=401, detail="Invalid credentials")

    log_activity(db, user, "user.logged_in")
    db.commit()
    token = create_access_token(str(user.id), user.username)
    return TokenResponse(
        access_token=token,
        expires_in=60 * 60 * 24 * 7,
    )


@router.get("/me", response_model=UserResponse)
def me(current_user: User = Depends(get_current_user)):
    return current_user