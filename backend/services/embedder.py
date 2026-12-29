"""Convert text to a vector using Gemini embeddings (google-genai SDK)."""
import asyncio

from google import genai
from google.genai import types

from config import settings

_client = genai.Client(api_key=settings.GEMINI_API_KEY or "not-configured")
_CONCURRENCY = 8


class EmbeddingUnavailable(RuntimeError):
    pass


def _embed_sync(text: str, task_type: str) -> list[float]:
    if not settings.GEMINI_API_KEY:
        raise EmbeddingUnavailable("GEMINI_API_KEY is not set")
    result = _client.models.embed_content(
        model=settings.GEMINI_EMBEDDING_MODEL,
        contents=text,
        config=types.EmbedContentConfig(task_type=task_type),
    )
    return list(result.embeddings[0].values)


async def embed_query(text: str) -> list[float]:
    return await asyncio.to_thread(_embed_sync, text, "RETRIEVAL_QUERY")


async def embed_documents(texts: list[str]) -> list[list[float]]:
    slots = asyncio.Semaphore(_CONCURRENCY)

    async def embed(text: str) -> list[float]:
        async with slots:
            return await asyncio.to_thread(_embed_sync, text, "RETRIEVAL_DOCUMENT")

    return await asyncio.gather(*(embed(text) for text in texts))
