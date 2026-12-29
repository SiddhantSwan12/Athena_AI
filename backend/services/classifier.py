"""Route a query to one of Athena's ten domains.

A small OpenAI model does the routing. Without a key, or if the call fails, keyword
matching takes over; `evals/` measures how accurate that fallback is.
"""
import logging
import re
from typing import get_args

from openai import AsyncOpenAI

from config import settings
from models.schemas import Vertical

logger = logging.getLogger(__name__)

# Initialise once at import time; the async client is safe to share.
_client = AsyncOpenAI(api_key=settings.OPENAI_API_KEY) if settings.OPENAI_API_KEY else None

_SYSTEM_INSTRUCTION = (
    "You are a query router for Athena.ai. "
    "Classify the user query into EXACTLY ONE of: "
    "finance, health, education, technology, geopolitics, law, environment, business, sports, entertainment. "
    "Respond with ONE WORD only — no punctuation, no explanation."
)

_USER_PROMPT = """Domains:
- finance      (investments, tax, budgeting, banking, markets, crypto, economics, stock, funds)
- health       (medicine, symptoms, disease, fitness, nutrition, mental health, drugs, therapy, wellness)
- education    (learning, courses, science, math, history, concepts, exams, university, skills)
- technology   (AI, software, hardware, cybersecurity, programming, gadgets, internet, robotics, cloud)
- geopolitics  (war, diplomacy, sanctions, elections, international relations, treaties, conflict, NATO, UN)
- law          (legislation, court, rights, contracts, criminal, compliance, regulations, lawsuit, attorney)
- environment  (climate change, sustainability, pollution, biodiversity, energy, emissions, ecology, deforestation)
- business     (startups, entrepreneurship, strategy, marketing, supply chain, merger, acquisition, revenue)
- sports       (game, athlete, tournament, championship, team, score, Olympics, league, match)
- entertainment (movie, music, celebrity, award, pop culture, TV show, streaming, gaming, concert)

Query: {query}
Domain:"""

# Keyword fallback — used when the LLM call fails or key is not set.
# Keywords are intentionally distinct per domain to minimise cross-domain matches.
_KEYWORD_FALLBACK: dict[str, list[str]] = {
    "finance": [
        "stock", "invest", "tax", "bank", "market", "budget", "money", "crypto",
        "loan", "fund", "etf", "ipo", "interest", "mortgage", "portfolio", "trading",
        "dividend", "bond", "forex", "inflation", "gdp", "recession",
    ],
    "health": [
        "symptom", "disease", "doctor", "medicine", "diet", "exercise", "mental",
        "vitamin", "hospital", "drug", "therapy", "nutrition", "sleep", "anxiety",
        "cancer", "diabetes", "vaccine", "surgery", "prescription", "pandemic",
    ],
    "education": [
        "learn", "study", "course", "university", "concept", "explain", "history",
        "science", "math", "physics", "biology", "chemistry", "theorem", "essay",
        "exam", "degree", "school", "lecture", "curriculum", "scholarship",
    ],
    "technology": [
        "ai", "software", "hardware", "code", "programming", "cyber", "hack",
        "algorithm", "machine learning", "neural", "cloud", "blockchain", "robot",
        "app", "startup tech", "gpu", "processor", "database", "api", "devops",
    ],
    "geopolitics": [
        "war", "conflict", "sanction", "treaty", "diplomat", "nato", "un", "election",
        "president", "government", "military", "invasion", "ceasefire", "refugee",
        "foreign policy", "geopolit", "alliance", "coup", "protest", "sovereignty",
    ],
    "law": [
        "law", "legal", "court", "judge", "lawyer", "attorney", "lawsuit", "rights",
        "constitution", "verdict", "regulation", "compliance", "contract", "crime",
        "arrest", "legislation", "statute", "tribunal", "appeal", "jury",
    ],
    "environment": [
        "climate", "carbon", "emission", "pollution", "renewable", "solar", "wind",
        "biodiversity", "deforestation", "ocean", "plastic", "recycle", "ecology",
        "glacier", "drought", "flood", "species", "conservation", "greenhouse",
    ],
    "business": [
        "startup", "entrepreneur", "revenue", "profit", "marketing", "brand", "ceo",
        "acquisition", "merger", "supply chain", "b2b", "saas", "venture", "pitch",
        "product launch", "customer", "sales", "strategy", "franchise", "business model",
    ],
    "sports": [
        "sport", "game", "team", "player", "match", "tournament", "champion", "score",
        "athlete", "olympic", "league", "fifa", "nba", "cricket", "football", "tennis",
        "coach", "stadium", "transfer", "goal", "wicket", "race",
    ],
    "entertainment": [
        "movie", "film", "music", "album", "celebrity", "actor", "singer", "award",
        "netflix", "streaming", "concert", "tv show", "gaming", "trailer", "box office",
        "oscars", "grammy", "pop culture", "series", "episode", "director",
    ],
}

VERTICALS: tuple[str, ...] = get_args(Vertical)

# Whole words only, with common endings. Plain substring matching finds "ai" in
# "daily", "un" in "fund" and "app" in "happen", and routes the query wrongly.
_PATTERNS = {
    vertical: [re.compile(rf"\b{re.escape(k)}(?:s|es|ed|ing|ment|ments|or|ors)?\b") for k in keywords]
    for vertical, keywords in _KEYWORD_FALLBACK.items()
}


def classify_by_keywords(query: str) -> str:
    text = query.lower()
    scores = {v: sum(bool(p.search(text)) for p in patterns) for v, patterns in _PATTERNS.items()}
    best = max(scores, key=scores.get)
    return best if scores[best] else "education"


async def classify_vertical(query: str) -> str:
    if _client is not None:
        try:
            response = await _client.chat.completions.create(
                model=settings.OPENAI_CLASSIFIER_MODEL,
                messages=[
                    {"role": "system", "content": _SYSTEM_INSTRUCTION},
                    {"role": "user", "content": _USER_PROMPT.format(query=query[:2000])},
                ],
                max_completion_tokens=512,
            )
            words = re.findall(r"[a-z]+", (response.choices[0].message.content or "").lower())
            for vertical in VERTICALS:
                if vertical in words:
                    return vertical
            logger.warning("Classifier returned no known domain; using keywords")
        except Exception as exc:
            logger.warning("OpenAI classifier failed, using keywords: %s", type(exc).__name__)
    return classify_by_keywords(query)
