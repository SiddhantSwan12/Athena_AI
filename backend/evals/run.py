"""Measure retrieval and routing quality on a labelled set.

    python -m evals.run             keyword retrieval; needs no keys or database
    python -m evals.run --hybrid    embeddings plus keywords; needs GEMINI_API_KEY

A retrieval hit means that a chunk containing the labelled phrase came back, not
only that the right document did.
"""
import argparse
import asyncio
import json
import os
import sys
from pathlib import Path

HERE = Path(__file__).parent
sys.path.insert(0, str(HERE.parent))
for name, value in {
    "MONGO_URL": "mongodb://unused.invalid", "DB_NAME": "unused", "JWT_SECRET": "unused",
}.items():
    os.environ.setdefault(name, value)

from config import settings  # noqa: E402
from seed_kb import DOCS  # noqa: E402
from services.classifier import classify_by_keywords  # noqa: E402
from services.embedder import embed_documents, embed_query  # noqa: E402
from services.ingestion import split_text  # noqa: E402
from services.retriever import rank_chunks  # noqa: E402


async def build_index(hybrid: bool) -> list[dict]:
    rows = [
        {"id": f"{d}-{i}", "document_id": str(d), "title": doc["title"], "vertical": doc["vertical"], "content": text}
        for d, doc in enumerate(DOCS)
        for i, text in enumerate(split_text(doc["content"], settings.CHUNK_SIZE, settings.CHUNK_OVERLAP))
    ]
    if hybrid:
        for row, vector in zip(rows, await embed_documents([r["content"] for r in rows]), strict=True):
            row["embedding"] = vector
    return rows


async def evaluate_retrieval(hybrid: bool = False) -> dict:
    data = json.loads((HERE / "retrieval.json").read_text())
    rows = await build_index(hybrid)

    async def search(query: str) -> list[dict]:
        return rank_chunks(
            query,
            await embed_query(query) if hybrid else None,
            rows,
            top_k=settings.TOP_K_CHUNKS,
            threshold=settings.SIMILARITY_THRESHOLD,
        )

    ranks, misses = [], []
    for query, _vertical, title, phrase in data["answerable"]:
        found = await search(query)
        rank = next(
            (i for i, c in enumerate(found, 1) if c["title"] == title and phrase in c["content"]), None
        )
        ranks.append(rank)
        if rank is None:
            misses.append(query)
    false_hits = [q for q, _vertical in data["unanswerable"] if await search(q)]
    n = len(ranks)
    return {
        "chunks": len(rows),
        "questions": n,
        "hit@1": sum(r == 1 for r in ranks) / n,
        "hit@5": sum(r is not None for r in ranks) / n,
        "mrr": sum(1 / r for r in ranks if r) / n,
        "unanswerable": len(data["unanswerable"]),
        "correctly_empty": 1 - len(false_hits) / len(data["unanswerable"]),
        "misses": misses,
        "false_hits": false_hits,
    }


def evaluate_routing(classify=classify_by_keywords) -> dict:
    results = {}
    for style, domains in json.loads((HERE / "routing.json").read_text()).items():
        cases = [(query, vertical) for vertical, queries in domains.items() for query in queries]
        wrong = [q for q, vertical in cases if classify(q) != vertical]
        results[style] = {
            "questions": len(cases), "accuracy": 1 - len(wrong) / len(cases), "wrong": wrong,
        }
    return results


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawTextHelpFormatter)
    parser.add_argument("--hybrid", action="store_true")
    args = parser.parse_args()
    print(json.dumps(
        {
            "retrieval": asyncio.run(evaluate_retrieval(args.hybrid)),
            "keyword_routing": evaluate_routing(),
        },
        indent=2,
    ))


if __name__ == "__main__":
    main()
