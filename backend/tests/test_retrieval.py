import random

import pytest

from services import embedder, lexical, retriever
from services.ingestion import split_text


@pytest.mark.parametrize("seed", range(20))
def test_chunking_never_loses_text(seed):
    rng = random.Random(seed)
    text = " ".join(
        " ".join(f"w{rng.randrange(10_000)}" for _ in range(rng.randrange(1, 90))) + "." for _ in range(40)
    )
    chunks = split_text(text, 900, 120)
    position, covered_to = 0, 0
    for chunk in chunks:
        assert len(chunk) <= 900
        position = text.index(chunk, position)
        assert text[covered_to:position].strip() == "", "text fell between two chunks"
        covered_to = position + len(chunk)
    assert covered_to == len(text)


def test_chunking_handles_text_without_spaces_or_content():
    assert "".join(split_text("x" * 2000, 900, 0)) == "x" * 2000
    assert len(split_text("x" * 5000, 900, 120)) < 10
    assert split_text("  \n ", 900, 120) == []


def rows(*contents, embeddings=None):
    embeddings = embeddings or [None] * len(contents)
    return [
        {"id": str(i), "document_id": "d", "content": c, "title": None, "embedding": e}
        for i, (c, e) in enumerate(zip(contents, embeddings, strict=True))
    ]


def rank(query, vector, data, threshold=0.55, top_k=5):
    return [r["id"] for r in retriever.rank_chunks(query, vector, data, top_k=top_k, threshold=threshold)]


def test_exact_terms_break_ties_between_similar_passages():
    data = rows(
        "Retirement accounts lower your taxes.",
        "The 401(k) limit is 23,000 dollars.",
        embeddings=[[1.0, 0.0], [1.0, 0.0]],
    )
    assert rank("What is the 401k 401 k limit?", [1.0, 0.0], data)[0] == "1"


def test_irrelevant_passages_are_dropped_even_when_keywords_match():
    data = rows("Interest rates and bonds", embeddings=[[0.0, 1.0]])
    assert rank("interest in bonds", [1.0, 0.0], data) == []


def test_rows_with_missing_or_odd_vectors_are_ignored_not_fatal():
    data = rows("a", "b", "c", embeddings=[None, [1.0, 0.0, 0.0], [1.0, 0.0]])
    assert rank("anything", [1.0, 0.0], data) == ["2"]


def test_keywords_take_over_without_embeddings():
    data = rows("Caffeine has a half-life of five hours.", "Newton published the Principia in 1687.")
    assert rank("When was the Principia published?", None, data) == ["1"]
    assert rank("Who won the football match?", None, data) == []


def test_bm25_prefers_rare_terms():
    scores = [s for s, _ in lexical.score("bank covenant", ["bank " * 3, "bank covenant", "bank"])]
    assert scores[1] == max(scores)


def test_a_missing_key_is_reported_without_a_network_call(monkeypatch):
    monkeypatch.setattr(embedder.settings, "GEMINI_API_KEY", "")
    with pytest.raises(embedder.EmbeddingUnavailable):
        embedder._embed_sync("x", "RETRIEVAL_QUERY")
