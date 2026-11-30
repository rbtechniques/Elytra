"""Settings routes: AI provider config, account management, data operations."""

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, EmailStr, Field
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.api.deps import get_current_user, get_db
from app.core.security import hash_password, verify_password
from app.models import User

router = APIRouter(prefix="/settings", tags=["settings"])


# --- AI Provider ---

class AIProviderConfig(BaseModel):
    provider: str = Field(pattern=r"^(none|openai|anthropic)$")
    api_key: str | None = None
    model: str | None = None
    base_url: str | None = None


class AIProviderTestRequest(BaseModel):
    provider: str = Field(pattern=r"^(none|openai|anthropic)$")
    api_key: str | None = None
    model: str | None = None
    base_url: str | None = None


@router.get("/ai-provider", response_model=AIProviderConfig)
def get_ai_provider(
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    """Get the user's AI provider configuration."""
    return AIProviderConfig(
        provider=user.ai_provider or "none",
        api_key=user.ai_api_key,
        model=user.ai_model,
        base_url=user.ai_base_url,
    )


@router.post("/ai-provider", response_model=dict)
def save_ai_provider(
    config: AIProviderConfig,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    """Save the user's AI provider configuration."""
    user.ai_provider = config.provider
    user.ai_api_key = config.api_key
    user.ai_model = config.model
    user.ai_base_url = config.base_url
    db.commit()
    return {"message": "AI provider settings saved"}


@router.post("/ai-provider/test", response_model=dict)
async def test_ai_provider(
    config: AIProviderTestRequest,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    """Test the AI provider connection."""
    try:
        if config.provider == "none":
            return {"success": True, "message": "Local provider is always available"}

        from app.services.ai import get_provider

        provider = get_provider(config.provider, config.api_key, config.base_url)
        if not provider:
            return {"success": False, "message": f"Unknown provider: {config.provider}"}

        # Test with a simple completion
        test_messages = [{"role": "user", "content": "Hello, respond with 'OK' if you can hear me."}]
        await provider.chat(test_messages, model=config.model or "gpt-4o-mini", max_tokens=10, temperature=0.0)

        return {"success": True, "message": f"Successfully connected to {config.provider}"}
    except Exception as e:
        return {"success": False, "message": str(e)}


# --- Account ---

class AccountUpdate(BaseModel):
    full_name: str | None = Field(default=None, max_length=255)
    email: EmailStr


@router.patch("/account", response_model=dict)
def update_account(
    data: AccountUpdate,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    """Update account details."""
    # Check if email is already taken
    if data.email != user.email:
        existing = db.scalar(select(User).where(User.email == data.email))
        if existing:
            raise HTTPException(status_code=400, detail="Email already in use")

    if data.full_name is not None:
        user.full_name = data.full_name
    user.email = data.email
    db.commit()
    db.refresh(user)
    return {"user": {"id": user.id, "email": user.email, "username": user.username, "full_name": user.full_name}}


class PasswordChange(BaseModel):
    current_password: str
    new_password: str = Field(min_length=8, max_length=128)


@router.post("/password", response_model=dict)
def change_password(
    data: PasswordChange,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    """Change user password."""
    if not verify_password(data.current_password, user.password_salt, user.password_iterations, user.password_hash):
        raise HTTPException(status_code=400, detail="Current password is incorrect")

    salt, iterations, digest = hash_password(data.new_password)
    user.password_salt = salt.hex()
    user.password_iterations = iterations
    user.password_hash = digest
    db.commit()
    return {"message": "Password changed successfully"}


@router.delete("/account", status_code=status.HTTP_204_NO_CONTENT)
def delete_account(
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    """Delete the user's account and all associated data."""
    db.delete(user)
    db.commit()