"""Application settings.

Loaded from environment variables (and an optional .env file) via
pydantic-settings. Everything here is overridable without code changes.
"""

from functools import lru_cache

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )

    # --- Application ---
    app_name: str = "ELYTRA"
    app_env: str = "development"
    api_v1_prefix: str = "/api/v1"

    # --- Database ---
    # SQLite for development (zero-cost, no setup). Swap to PostgreSQL when
    # vector search (pgvector) becomes important in V2:
    #   DATABASE_URL=postgresql+psycopg://elytra:elytra@localhost:5432/elytra
    database_url: str = "sqlite:///./devdata/elytra.db"
    # sqlite needs the folder to exist; others ignore this.
    database_echo: bool = False

    # --- Auth ---
    # PBKDF2-HMAC-SHA256 is built into the standard library, so we add no
    # native dependency. Iterations are high to keep hashing expensive.
    jwt_secret: str = "change-me-in-production"
    jwt_algorithm: str = "HS256"
    access_token_ttl_minutes: int = 60 * 24 * 7  # 7 days
    pbkdf2_iterations: int = 390_000

    # --- File uploads (V1 limits for cost-control) ---
    max_upload_mb: int = 20
    allowed_upload_exts: list[str] = [".pdf", ".txt", ".md", ".docx"]
    # Where uploaded files live on disk. Absolute in containers, relative in dev.
    uploads_dir: str = "devdata/uploads"

    # --- Frontend (built SPA served by the API in production) ---
    frontend_dist_dir: str = "static/dist"

    # --- CORS ---
    # Comma-separated allowed origins. Dev defaults work out of the box; in a
    # production same-origin deploy the list is effectively unused.
    cors_origins: str = "http://localhost:5173,http://127.0.0.1:5173,tauri://localhost"

    # --- AI provider (provider-independent; defaults to none) ---
    ai_provider: str = "none"  # "none" | "openai" | "anthropic" | ...
    ai_api_key: str = ""
    ai_chat_model: str = "gpt-4o-mini"
    ai_embedding_model: str = "text-embedding-3-small"
    ai_base_url: str = ""


@lru_cache
def get_settings() -> Settings:
    return Settings()
