"""Fixed-window rate limits kept in MongoDB.

Serverless instances share no memory, so a per-process counter would give an
attacker a fresh allowance on every instance.
"""
import hashlib
import logging
import time
from datetime import UTC, datetime, timedelta

from fastapi import Depends, HTTPException, Request
from pymongo import ReturnDocument
from pymongo.errors import DuplicateKeyError

from config import settings
from db import rate_limits_col
from services.auth_service import get_current_user

logger = logging.getLogger(__name__)


def client_ip(request: Request) -> str:
    if settings.TRUST_PROXY_HEADERS:
        forwarded = request.headers.get("x-real-ip", "").strip()
        if forwarded:
            return forwarded
    return request.client.host if request.client else "unknown"


async def hit(scope: str, identity: str, *, limit: int, window_seconds: int) -> None:
    """Count one request, and raise 429 once `limit` is passed in the current window."""
    now = time.time()
    window = int(now // window_seconds)
    # Hashed, so the collection does not become a list of emails and IP addresses.
    digest = hashlib.sha256(f"{settings.JWT_SECRET}:{scope}:{identity}".encode()).hexdigest()
    key = f"{scope}:{digest}:{window}"
    update = {
        "$inc": {"count": 1},
        "$setOnInsert": {
            "expires_at": datetime.now(UTC) + timedelta(seconds=window_seconds)
        },
    }
    try:
        record = await rate_limits_col.find_one_and_update(
            {"_id": key}, update, upsert=True, return_document=ReturnDocument.AFTER
        )
    except DuplicateKeyError:  # two first requests raced to create the counter
        record = await rate_limits_col.find_one_and_update(
            {"_id": key}, update, return_document=ReturnDocument.AFTER
        )
    if record["count"] > limit:
        retry_after = int((window + 1) * window_seconds - now) + 1
        logger.warning("Rate limit reached: %s", scope)
        raise HTTPException(
            status_code=429,
            detail="Too many requests. Please wait a few minutes and try again.",
            headers={"Retry-After": str(retry_after)},
        )


def per_user(scope: str, *, limit: int, guest_limit: int, window_seconds: int = 600):
    """Build a dependency that returns the signed-in user after counting the request."""

    async def dependency(user: dict = Depends(get_current_user)) -> dict:
        allowed = guest_limit if user.get("guest") else limit
        await hit(scope, user["id"], limit=allowed, window_seconds=window_seconds)
        return user

    return dependency
