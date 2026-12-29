from fastapi import APIRouter
from pydantic import BaseModel, Field

from services.demo import search

router = APIRouter(prefix="/api/demo", tags=["demo"])


class DemoQuestion(BaseModel):
    question: str = Field(min_length=3, max_length=300)


# Public and not rate limited: each call is a few milliseconds of arithmetic over
# public text. The limiter needs the database, which this must work without.
@router.post("/search")
def demo_search(req: DemoQuestion) -> dict:
    return search(req.question)
