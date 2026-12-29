"""Run the suite with no services and no real keys: an in-memory MongoDB, fake providers."""
import os

# Set, not defaulted: a developer's real .env must never reach the tests.
os.environ.update(
    MONGO_URL="mongodb://unused.invalid",
    DB_NAME="athena_test",
    JWT_SECRET="test-secret-that-is-long-enough-to-sign-with",
    ANTHROPIC_API_KEY="test-key",
    GEMINI_API_KEY="test-key",
    OPENAI_API_KEY="",
    TAVILY_API_KEY="",
    ELEVENLABS_API_KEY="",
)

import pymongo  # noqa: E402
from mongomock_motor import AsyncMongoMockClient  # noqa: E402

pymongo.AsyncMongoClient = AsyncMongoMockClient

import pytest  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402

import db  # noqa: E402
import server  # noqa: E402
from services import embedder  # noqa: E402

COLLECTIONS = (
    db.users_col, db.documents_col, db.chunks_col, db.conversations_col, db.rate_limits_col,
)


def fake_embedding(text: str, _task: str) -> list[float]:
    """Embed deterministically by topic word, so tests can reason about similarity."""
    topics = ("merger", "salary", "sleep", "newton")
    return [1.0 if t in text.lower() else 0.0 for t in topics] + [0.01]


@pytest.fixture
def client(monkeypatch):
    import asyncio

    async def clear():
        for collection in COLLECTIONS:
            await collection.delete_many({})

    asyncio.run(clear())
    monkeypatch.setattr(embedder, "_embed_sync", fake_embedding)
    with TestClient(server.app) as test_client:
        yield test_client


@pytest.fixture
def signup(client):
    def create(name: str) -> dict:
        response = client.post(
            "/api/auth/signup",
            json={"name": name, "email": f"{name}@example.com", "password": "correct horse battery"},
        )
        assert response.status_code == 200, response.text
        return {"Authorization": f"Bearer {response.json()['access_token']}"}

    return create
