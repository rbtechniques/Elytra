# Deployment (Docker)

Single container serving both the FastAPI backend and the built React SPA on
port **8765**. The frontend build happens inside the image (multi-stage
Node → Python), so only the source tree is needed.

## Build & run

```bash
# Build the image (frontend + backend)
docker build -t elytra:local .

# Or, with compose (recommended: persistence + healthcheck)
docker compose up -d --build
```

- App URL: `http://localhost:8765` (SPA) / `http://localhost:8765/api/v1` (API)
- Health: `http://localhost:8765/api/health`

## Configuration

All config is via environment variables (see `backend/.env.example`). In
compose, override the sensitive ones from a local `.env` file next to
`docker-compose.yml`:

```ini
# .env
JWT_SECRET=<long random string>
# AI_PROVIDER=none | openai | anthropic
# AI_API_KEY=...
```

- `JWT_SECRET` — required to change; rotate it if ever leaked.
- `AI_PROVIDER` — `none` (default) = keyword search only, no key needed.

## Data & persistence

SQLite and uploads live in `/app/data` inside the container. Compose mounts
a named volume (`elytra-data`) there, so the DB and uploaded files survive
rebuilds and container replacement. For bare `docker run`:

```bash
docker run -d --name elytra \
  -p 8765:8765 \
  -v elytra-data:/app/data \
  -e JWT_SECRET=... \
  elytra:local
```

To back up: `docker run --rm -v elytra-data:/data -v <host-dir>:/backup \
  alpine cp /data/db/elytra.db /backup/`.

## Notes for remote / reverse-proxy deploys

- The container listens on `0.0.0.0:8765`; put TLS termination at the
  proxy (nginx, Caddy, cloud LB).
- SPA routes are served by a catch-all that falls back to `index.html`, so
  client-side routing works on any path.
- Set `CORS_ORIGINS` only if the frontend is served from a different origin
  than the API; same-origin deploys don't need it.
- Multi-replica deploys need shared storage for `/app/data` and a real
  `DATABASE_URL` (Postgres) — V1 is single-instance by design.
