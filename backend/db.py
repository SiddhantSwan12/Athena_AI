import logging

from pymongo import AsyncMongoClient
from pymongo.errors import (
    ConfigurationError,
    InvalidName,
    OperationFailure,
    PyMongoError,
)

from config import settings

logger = logging.getLogger(__name__)

# Settings that are missing or unusable. While there are any, the API answers
# every request that needs them with a 503 (see server.py).
setup_problems: list[str] = settings.missing()
if "MONGO_URL" not in setup_problems and not settings.MONGO_URL.startswith(
    ("mongodb://", "mongodb+srv://")
):
    setup_problems.append("MONGO_URL")  # the driver would take it for a host name


def _connect():
    # No TLS bypasses: Atlas uses valid certificates, so a failure here means network
    # access or credentials are wrong. Connecting is lazy, so importing never blocks.
    if not setup_problems:
        try:
            client = AsyncMongoClient(settings.MONGO_URL, serverSelectionTimeoutMS=5_000)
            return client, client[settings.DB_NAME]
        except InvalidName:
            setup_problems.append("DB_NAME")
        except (PyMongoError, ValueError):  # ValueError: for example a bad port
            setup_problems.append("MONGO_URL")
    client = AsyncMongoClient("mongodb://not-configured.invalid", serverSelectionTimeoutMS=1)
    return client, client["not-configured"]


_client, db = _connect()

users_col = db["users"]
documents_col = db["documents"]
chunks_col = db["chunks"]
conversations_col = db["conversations"]
rate_limits_col = db["rate_limits"]


async def ping() -> None:
    await _client.admin.command("ping")


def explain(exc: Exception) -> str:
    """Name the likely cause of a database failure without repeating the address."""
    if isinstance(exc, ConfigurationError):
        return "address_not_found"  # no DNS record: the cluster is paused, deleted or renamed
    if isinstance(exc, OperationFailure):
        return "login_rejected"
    return "no_response"  # network access list, or the server is down


async def ensure_indexes() -> None:
    await users_col.create_index("email", unique=True)
    await users_col.create_index("id", unique=True)
    await documents_col.create_index([("user_id", 1), ("created_at", -1)])
    await chunks_col.create_index("user_id")
    await chunks_col.create_index([("document_id", 1)])
    await conversations_col.create_index([("user_id", 1), ("updated_at", -1)])
    await conversations_col.create_index("id")
    # MongoDB deletes each counter once its window is over.
    await rate_limits_col.create_index("expires_at", expireAfterSeconds=0)
    # Only what a guest creates has this field, so nobody else's data expires.
    for collection in (users_col, documents_col, chunks_col, conversations_col):
        await collection.create_index("expires_at", expireAfterSeconds=0)
    logger.info("MongoDB indexes ensured")
