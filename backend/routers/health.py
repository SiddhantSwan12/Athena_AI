import asyncio
import logging

from fastapi import APIRouter, Response

from config import settings
from db import explain, ping, setup_problems

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/api", tags=["health"])
VERSION = "1.2.0"


@router.get("/health")
async def health(response: Response):
    """Report whether the API can serve requests, why not, and which features are on."""
    problem = None
    if setup_problems:
        problem = "not_configured"
    else:
        try:
            await asyncio.wait_for(ping(), timeout=6)
        except Exception as exc:
            problem = explain(exc)
            logger.error("Health check could not reach MongoDB: %s (%s)", problem, type(exc).__name__)
    if problem:
        response.status_code = 503
    return {
        "status": "degraded" if problem else "ok",
        "service": "athena.ai",
        "version": VERSION,
        "database": "unreachable" if problem else "ok",
        "problem": problem,
        # Names only, never values.
        "missing_settings": setup_problems,
        "features": {
            "answers": bool(settings.ANTHROPIC_API_KEY),
            "semantic_search": bool(settings.GEMINI_API_KEY),
            "media": bool(settings.GEMINI_API_KEY),
            "web_search": bool(settings.TAVILY_API_KEY),
            "speech": bool(settings.ELEVENLABS_API_KEY),
            "guest": settings.GUEST_ACCESS,
        },
    }
