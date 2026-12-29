"""Search the sample library in memory: no account, database, model or cost.

It runs the same chunking, ranking and relevance threshold as the signed-in app
does without an embedding key, so visitors see real retrieval and not a recording.
"""
import time
from functools import lru_cache

from config import settings
from seed_kb import DOCS
from services.ingestion import split_text
from services.retriever import rank_chunks


@lru_cache(maxsize=1)
def _library() -> list[dict]:
    return [
        {
            "id": f"{d}-{i}",
            "document_id": str(d),
            "title": doc["title"],
            "vertical": doc["vertical"],
            "content": text,
        }
        for d, doc in enumerate(DOCS)
        for i, text in enumerate(split_text(doc["content"], settings.CHUNK_SIZE, settings.CHUNK_OVERLAP))
    ]


def search(question: str) -> dict:
    started = time.perf_counter()
    rows = _library()
    vertical = {row["id"]: row["vertical"] for row in rows}
    ranked = rank_chunks(question, None, rows, top_k=6, threshold=settings.LEXICAL_THRESHOLD)
    # Neighbouring passages overlap, so the same sentence can come back twice.
    found: list[dict] = []
    for candidate in ranked:
        if candidate["highlight"] and not any(candidate["highlight"] in kept["content"] for kept in found):
            found.append(candidate)
    return {
        "question": question,
        "passages": [
            {
                "title": c["title"],
                "vertical": vertical[c["id"]],
                "content": c["content"],
                "highlight": c["highlight"],
                "similarity": round(c["similarity"], 3),
            }
            for c in found[:3]
        ],
        "searched": len(rows),
        "documents": len(DOCS),
        "took_ms": round((time.perf_counter() - started) * 1000, 1),
    }
