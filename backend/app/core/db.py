"""Database engine and session management (SQLAlchemy 2.0 style)."""

from pathlib import Path

from sqlalchemy import create_engine
from sqlalchemy.orm import DeclarativeBase, sessionmaker

from app.core.config import get_settings


class Base(DeclarativeBase):
    pass


def _engine():
    settings = get_settings()
    url = settings.database_url

    # SQLite relative paths need their parent folder to exist.
    if url.startswith("sqlite"):
        path_part = url.split("///")[-1]
        if path_part not in (":memory:", ""):
            Path(path_part).parent.mkdir(parents=True, exist_ok=True)

    connect_args = {"check_same_thread": False} if url.startswith("sqlite") else {}
    return create_engine(
        url,
        echo=settings.database_echo,
        connect_args=connect_args,
        pool_pre_ping=True,
    )


engine = _engine()
SessionLocal = sessionmaker(bind=engine, autoflush=False, expire_on_commit=False)


def get_db():
    """FastAPI dependency yielding a database session."""
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()


def init_db():
    """Create all tables. Call at startup during development."""
    # Import models so they are registered on the Base metadata.
    import app.models  # noqa: F401

    Base.metadata.create_all(bind=engine)
