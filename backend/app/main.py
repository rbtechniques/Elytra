
"""ELYTRA backend — FastAPI application factory."""

from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles

from app.api.v1 import router as api_v1
from app.core.config import get_settings
from app.core.db import init_db


@asynccontextmanager
async def lifespan(app: FastAPI):
    # Startup
    init_db()
    yield
    # Shutdown (close any persistent clients here)


def create_app() -> FastAPI:
    settings = get_settings()

    app = FastAPI(
        title=settings.app_name,
        version="0.1.0",
        docs_url="/api/docs" if settings.app_env == "development" else None,
        redoc_url="/api/redoc" if settings.app_env == "development" else None,
        lifespan=lifespan,
    )

    # CORS — allow the frontend origin(s). In a same-origin production deploy
    # the frontend is served from this app, so CORS is a no-op.
    app.add_middleware(
        CORSMiddleware,
        allow_origins=[o.strip() for o in settings.cors_origins.split(",") if o.strip()],
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )

    # API routes
    app.include_router(api_v1, prefix=settings.api_v1_prefix)

    # Uploaded files. Served from the configured uploads dir (absolute in
    # containers, relative to CWD in dev).
    from pathlib import Path

    uploads_dir = Path(settings.uploads_dir)
    uploads_dir.mkdir(parents=True, exist_ok=True)
    app.mount("/uploads", StaticFiles(directory=uploads_dir), name="uploads")

    @app.get("/api/health")
    def health():
        return {"status": "ok", "env": settings.app_env}

    # Frontend SPA (production): serve the built files, with a fallback to
    # index.html for client-side routes.
    from fastapi.responses import FileResponse

    from fastapi.responses import JSONResponse

    dist_dir = Path(settings.frontend_dist_dir)
    if dist_dir.is_dir():
        index_html = dist_dir / "index.html"

        @app.get("/{full_path:path}", include_in_schema=False)
        def spa(full_path: str):
            # Let /api/* and /uploads/* fall through untouched (they're mounted
            # before this route and take precedence).
            if full_path.startswith(("api/", "uploads/")) or full_path in ("api", "uploads"):
                return JSONResponse({"detail": "Not found"}, status_code=404)
            candidate = (dist_dir / full_path).resolve()
            if (
                candidate.is_file()
                and str(candidate).startswith(str(dist_dir.resolve()))
            ):
                return FileResponse(candidate)
            return FileResponse(index_html)

    return app


app = create_app()