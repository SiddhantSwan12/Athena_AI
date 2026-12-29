import os
from pathlib import Path

from pydantic import Field
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    # Required. They default to empty so that a missing one is reported by
    # /api/health instead of crashing the process while it is being imported.
    MONGO_URL: str = ""
    DB_NAME: str = ""
    JWT_SECRET: str = ""

    # Auth
    JWT_ALGORITHM: str = "HS256"
    JWT_EXPIRES_MINUTES: int = 24 * 60
    # Lets visitors look around without signing up. Their data is deleted after GUEST_HOURS.
    GUEST_ACCESS: bool = True
    GUEST_HOURS: int = 24

    # Providers. Each one is optional: without it, the matching feature degrades
    # to the fallback named here instead of stopping the API from starting.
    ANTHROPIC_API_KEY: str = ""  # answers -> quoted knowledge-base passages
    GEMINI_API_KEY: str = ""  # embeddings -> keyword retrieval; image and video analysis -> off
    OPENAI_API_KEY: str = ""  # query routing -> keyword matching
    TAVILY_API_KEY: str = ""  # live web search -> off
    ELEVENLABS_API_KEY: str = ""  # speech -> off

    # Models are configuration because providers retire them on a schedule.
    # Comma-separated, tried in order when a model no longer exists.
    ANTHROPIC_MODELS: str = "claude-sonnet-5-6,claude-sonnet-5-5"
    GEMINI_VISION_MODELS: str = "gemini-3.8-flash,gemini-3.5-flash-lite"
    OPENAI_CLASSIFIER_MODEL: str = "gpt-6-luna"
    # Changing this means re-embedding every stored chunk.
    GEMINI_EMBEDDING_MODEL: str = "gemini-embedding-001"

    # HTTP
    CORS_ORIGINS: str = "http://localhost:3000"
    # Read the client address from X-Real-IP. Only safe behind a proxy that sets
    # it itself, as Vercel does; otherwise callers could forge it.
    TRUST_PROXY_HEADERS: bool = Field(default_factory=lambda: bool(os.getenv("VERCEL")))

    # Ingestion
    CHUNK_SIZE: int = 900
    CHUNK_OVERLAP: int = 120
    MAX_UPLOAD_BYTES: int = 4 * 1024 * 1024
    MAX_DOCUMENT_CHARS: int = 200_000
    MAX_PDF_PAGES: int = 150
    MAX_DOCUMENTS_PER_USER: int = 100

    # Retrieval
    TOP_K_CHUNKS: int = 5
    SIMILARITY_THRESHOLD: float = 0.55
    LEXICAL_THRESHOLD: float = 0.30  # chosen with evals/run.py

    model_config = SettingsConfigDict(
        env_file=str(Path(__file__).parent / ".env"),
        env_file_encoding="utf-8",
        extra="ignore",
    )

    def missing(self) -> list[str]:
        return [n for n in ("MONGO_URL", "DB_NAME", "JWT_SECRET") if not getattr(self, n).strip()]


def model_list(value: str) -> list[str]:
    return [name.strip() for name in value.split(",") if name.strip()]


settings = Settings()
