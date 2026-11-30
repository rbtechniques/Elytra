# Multi-stage build: Node (frontend) → Python (backend + static SPA)
# Result: single image serving both API and frontend on port 8765.

# =====================================================================
# STAGE 1: Build the React frontend
# =====================================================================
FROM node:22-alpine AS frontend-builder

WORKDIR /app/frontend

# Copy package files first for cache efficiency
COPY frontend/package*.json ./
RUN npm ci

# Copy the rest of the frontend source
COPY frontend/ ./

# Build the production bundle into /app/frontend/dist
RUN npm run build

# =====================================================================
# STAGE 2: Python backend (also serves the built SPA)
# =====================================================================
FROM python:3.13-slim AS runtime

# Install runtime deps: curl for healthchecks, tini for proper signal handling
RUN apt-get update && apt-get install -y --no-install-recommends \
    curl \
    tini \
    && rm -rf /var/lib/apt/lists/*

# Create non-root user
RUN useradd --uid 1000 --create-home --shell /bin/bash appuser
WORKDIR /app

# Install Python dependencies. Copy the package source first — an editable
# install has to find `app*` to register it, so order matters.
COPY backend/pyproject.toml ./pyproject.toml
COPY backend/app ./app

RUN pip install --no-cache-dir --upgrade pip \
    && pip install --no-cache-dir -e .

# Copy built frontend from stage 1 into the configured static dir
# (matches Settings.frontend_dist_dir default "static/dist")
COPY --from=frontend-builder /app/frontend/dist ./static/dist

# Create uploads directory and set ownership (runtime volume can override)
RUN mkdir -p /app/data/uploads /app/data/db \
    && chown -R appuser:appuser /app

# Switch to non-root
USER appuser

# Defaults — override via env / docker-compose / platform config
ENV APP_ENV=production \
    DATABASE_URL=sqlite:///./data/db/elytra.db \
    UPLOADS_DIR=/app/data/uploads \
    FRONTEND_DIST_DIR=static/dist \
    CORS_ORIGINS="http://localhost:5173,http://127.0.0.1:5173,tauri://localhost" \
    PYTHONUNBUFFERED=1

# Expose the single port the app listens on
EXPOSE 8765

# Use tini as init so signals (SIGTERM) reach uvicorn for graceful shutdown
ENTRYPOINT ["tini", "--"]

# Run uvicorn with the module-level app instance (not the factory)
CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8765"]