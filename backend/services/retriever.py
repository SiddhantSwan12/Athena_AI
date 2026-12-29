"""Hybrid retrieval over MongoDB chunks: embeddings and keywords, fused by rank."""
import logging
from typing import Any

import numpy as np

from config import settings
from db import chunks_col
from services import lexical
from services.embedder import embed_query

logger = logging.getLogger(__name__)

# Owner of the documents seed_kb.py loads. Everybody can read them. Real user ids
# are UUIDs, so no account can take this one.
SHARED_OWNER = "seed-public"

_RRF_K = 60  # the usual constant for reciprocal rank fusion


def visible_chunks(user_id: str) -> dict[str, Any]:
    """Build the filter for what one user may search.

    This is the tenant boundary: a caller's own documents plus the shared ones, and
    never anyone else's uploads. It deliberately does not filter by domain, because
    one wrong guess by the router would then hide the right document.
    """
    if not user_id:
        raise ValueError("Retrieval needs the id of the user asking")
    return {"user_id": {"$in": [user_id, SHARED_OWNER]}}


def _similarities(query: list[float], rows: list[dict[str, Any]]) -> np.ndarray:
    """Cosine similarity of the query to each row; 0 where a vector is missing or odd-sized."""
    q = np.asarray(query, dtype=np.float32)
    result = np.zeros(len(rows), dtype=np.float32)
    usable = [i for i, row in enumerate(rows) if len(row.get("embedding") or ()) == len(q)]
    if usable:
        matrix = np.asarray([rows[i]["embedding"] for i in usable], dtype=np.float32)
        norms = np.linalg.norm(matrix, axis=1) * np.linalg.norm(q)
        result[usable] = matrix @ q / np.where(norms == 0, 1, norms)
    return result


def _ranks(scores: np.ndarray) -> np.ndarray:
    ranks = np.empty(len(scores), dtype=int)
    ranks[np.argsort(-scores, kind="stable")] = np.arange(1, len(scores) + 1)
    return ranks


def rank_chunks(
    query: str,
    query_vector: list[float] | None,
    rows: list[dict[str, Any]],
    *,
    top_k: int,
    threshold: float,
) -> list[dict[str, Any]]:
    """Pick the best chunks, or none when nothing is relevant enough.

    With embeddings, similarity decides what qualifies, and the order fuses the
    similarity rank with the keyword rank, which rescues exact terms such as
    "401(k)" that embeddings blur. Without them, keyword coverage does both.
    """
    if not rows:
        return []
    keyword = lexical.score(query, [f"{r.get('title') or ''} {r['content']}" for r in rows])
    bm25 = np.array([s for s, _ in keyword], dtype=np.float32)

    if query_vector is None:
        relevance = np.array([coverage for _, coverage in keyword], dtype=np.float32)
        order, minimum, method = bm25, settings.LEXICAL_THRESHOLD, "keyword"
    else:
        relevance = _similarities(query_vector, rows)
        order = 1 / (_RRF_K + _ranks(relevance)) + np.where(bm25 > 0, 1 / (_RRF_K + _ranks(bm25)), 0)
        minimum, method = threshold, "hybrid"

    best = [i for i in np.argsort(-order, kind="stable") if relevance[i] >= minimum]
    highlights: list[str] = []
    for i in best[:top_k]:
        highlights.append(lexical.best_sentence(query, rows[i]["content"], skip=highlights))
    return [
        {
            "id": rows[i]["id"],
            "document_id": rows[i]["document_id"],
            "content": rows[i]["content"],
            "title": rows[i].get("title"),
            "similarity": float(relevance[i]),
            "method": method,
            "highlight": highlight,
        }
        for i, highlight in zip(best, highlights)
    ]


async def retrieve_chunks(
    query: str,
    *,
    user_id: str,
    top_k: int | None = None,
    threshold: float | None = None,
) -> list[dict[str, Any]]:
    try:
        vector = await embed_query(query)
    except Exception as exc:
        logger.warning("Embedding failed, using keyword retrieval: %s", type(exc).__name__)
        vector = None

    fields = {"_id": 0, "id": 1, "document_id": 1, "content": 1, "title": 1}
    if vector is not None:
        fields["embedding"] = 1
    rows = [row async for row in chunks_col.find(visible_chunks(user_id), fields)]
    return rank_chunks(
        query,
        vector,
        rows,
        top_k=top_k or settings.TOP_K_CHUNKS,
        threshold=settings.SIMILARITY_THRESHOLD if threshold is None else threshold,
    )
