from datetime import datetime
from typing import Literal

from pydantic import BaseModel, EmailStr, Field, field_validator

Vertical = Literal[
    "finance",
    "health",
    "education",
    "technology",
    "geopolitics",
    "law",
    "environment",
    "business",
    "sports",
    "entertainment",
]


# ---------- Auth ----------
class SignupRequest(BaseModel):
    email: EmailStr
    password: str = Field(min_length=10, max_length=72)
    name: str = Field(min_length=1, max_length=80)

    @field_validator("password")
    @classmethod
    def fits_bcrypt(cls, value: str) -> str:
        # bcrypt ignores everything after 72 bytes, which is fewer than 72
        # characters when some of them are not ASCII.
        if len(value.encode()) > 72:
            raise ValueError("Password must be at most 72 bytes long")
        return value


class LoginRequest(BaseModel):
    email: EmailStr
    password: str = Field(min_length=1, max_length=1024)


class AuthResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    user: dict


class UserOut(BaseModel):
    id: str
    email: str  # guests have a placeholder, which is not a valid address
    name: str
    created_at: datetime
    guest: bool = False


# ---------- Chat ----------
class ChatRequest(BaseModel):
    query: str = Field(min_length=1, max_length=4000)
    vertical: Vertical | None = None
    conversation_id: str | None = Field(default=None, max_length=64)


class YouTubeChatRequest(ChatRequest):
    youtube_url: str = Field(min_length=10, max_length=500)


class SourceItem(BaseModel):
    id: str
    content: str
    similarity: float
    title: str | None = None
    highlight: str = ""


class WebSourceItem(BaseModel):
    title: str
    url: str
    content: str
    score: float = 0.0


class ChatResponse(BaseModel):
    answer: str
    vertical: Vertical
    classified_vertical: Vertical
    sources: list[SourceItem]
    web_sources: list[WebSourceItem] = []
    conversation_id: str
    investigation: dict | None = None


# ---------- Documents ----------
class DocumentOut(BaseModel):
    id: str
    title: str
    vertical: Vertical
    chunks_count: int
    created_at: datetime


class IngestTextRequest(BaseModel):
    title: str = Field(min_length=1, max_length=200)
    vertical: Vertical
    content: str = Field(min_length=20, max_length=200_000)


# ---------- Conversations ----------
class ConversationOut(BaseModel):
    id: str
    title: str
    vertical: Vertical | None = None
    updated_at: datetime
    messages: list[dict] = []
