"""V1 API router aggregator."""

from fastapi import APIRouter

from app.api.v1 import auth, activity, chat, documents, memory, projects, search, settings, tokens, usage

router = APIRouter()

router.include_router(auth.router)
router.include_router(projects.router)
router.include_router(documents.router)
router.include_router(chat.router)
router.include_router(memory.router)
router.include_router(settings.router)
router.include_router(usage.router)
router.include_router(activity.router)
router.include_router(tokens.router)
router.include_router(search.router)