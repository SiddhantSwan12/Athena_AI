"""Keep retrieval quality from slipping: floors sit just below the measured numbers."""
import asyncio

from evals.run import evaluate_retrieval


def test_keyword_retrieval_quality():
    result = asyncio.run(evaluate_retrieval())
    assert result["hit@1"] >= 0.80
    assert result["hit@5"] >= 0.84
    assert result["correctly_empty"] >= 0.80
