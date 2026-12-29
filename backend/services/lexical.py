"""Keyword relevance (BM25), used beside embeddings and in place of them."""
import math
import re
from collections import Counter
from collections.abc import Collection

_TOKEN = re.compile(r"[^\W_]+")
_SENTENCE = re.compile(r"(?<=[.!?])\s+")
_STOPWORDS = frozenset(
    "a about an and any are as at be been but by can could did do does for from get give had has "
    "have how i if in into is it its just me my of on or our should so than that the their them "
    "then there these they this to up us was we were what when where which who why will with "
    "would you your tell explain describe many much".split()
)
_K1, _B = 1.5, 0.75


def _stem(word: str) -> str:
    """Strip common English endings, so that "investments" matches "investing"."""
    for suffix, minimum in (("ments", 4), ("ment", 4), ("ing", 4), ("ies", 3), ("ed", 4), ("es", 4)):
        if word.endswith(suffix) and len(word) - len(suffix) >= minimum:
            return word[: -len(suffix)] + ("y" if suffix == "ies" else "")
    if word.endswith("s") and not word.endswith("ss") and len(word) > 3:
        word = word[:-1]
    return word[:-1] if word.endswith("e") and len(word) > 4 else word


def tokenize(text: str) -> list[str]:
    return [_stem(t) for t in _TOKEN.findall(text.lower()) if t not in _STOPWORDS]


def score(query: str, documents: list[str]) -> list[tuple[float, float]]:
    """Return (BM25 score, coverage) for each document.

    Coverage is the share of the query's information content that the document
    contains, from 0 to 1. BM25 ranks well but has no fixed scale, so coverage is
    what decides whether a match is good enough to use at all.
    """
    terms = set(tokenize(query))
    counts = [Counter(tokenize(d)) for d in documents]
    if not terms or not counts:
        return [(0.0, 0.0)] * len(documents)
    n = len(counts)
    lengths = [sum(c.values()) for c in counts]
    average = sum(lengths) / n or 1.0
    idf = {}
    for term in terms:
        df = sum(term in c for c in counts)
        idf[term] = math.log(1 + (n - df + 0.5) / (df + 0.5))
    total = sum(idf.values())

    results = []
    for count, length in zip(counts, lengths):
        bm25 = sum(
            idf[t] * count[t] * (_K1 + 1) / (count[t] + _K1 * (1 - _B + _B * length / average))
            for t in terms
            if count[t]
        )
        results.append((bm25, sum(idf[t] for t in terms if count[t]) / total))
    return results


def best_sentence(query: str, text: str, skip: Collection[str] = ()) -> str:
    """Return the sentence that best matches the query, or "" when none does.

    The app highlights it, so a reader sees at once why a passage was used. `skip`
    holds sentences already shown, which neighbouring passages can share.
    """
    sentences = [s for s in _SENTENCE.split(text) if s.strip() and s not in skip]
    ranked = score(query, sentences)
    if not ranked:
        return ""
    best = max(range(len(ranked)), key=lambda i: ranked[i][0])
    return sentences[best] if ranked[best][0] > 0 else ""


def excerpt(text: str, sentence: str, limit: int = 320) -> str:
    """Return whole sentences around `sentence`, up to about `limit` characters."""
    sentences = _SENTENCE.split(text)
    first = last = sentences.index(sentence) if sentence in sentences else 0
    size = len(sentences[first])
    # What follows usually explains a statement, so it comes before what precedes it.
    while last + 1 < len(sentences) and size + len(sentences[last + 1]) < limit:
        last += 1
        size += len(sentences[last]) + 1
    while first > 0 and size + len(sentences[first - 1]) < limit:
        first -= 1
        size += len(sentences[first]) + 1
    return " ".join(sentences[first : last + 1])
