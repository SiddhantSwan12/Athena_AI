import asyncio
import logging
from typing import get_args

from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile
from pymongo.errors import PyMongoError

from config import settings
from db import chunks_col, documents_col
from models.schemas import IngestTextRequest, Vertical
from services.auth_service import expiry, get_current_user
from services.ingestion import extract_text_from_file, ingest_document
from services.rate_limit import per_user
from services.retriever import SHARED_OWNER

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/api/ingest", tags=["ingest"])

ALLOWED_VERTICALS = frozenset(get_args(Vertical))
_ingest_user = per_user("ingest", limit=20, guest_limit=5)


async def _ingest(*, content: str, title: str, vertical: str, user: dict) -> dict:
    user_id = user["id"]
    if not title:
        raise HTTPException(status_code=422, detail="Title is required")
    if len(content.strip()) < 50:
        raise HTTPException(status_code=422, detail="Document appears empty or unreadable")
    if len(content) > settings.MAX_DOCUMENT_CHARS:
        raise HTTPException(
            status_code=413,
            detail=f"Documents can have at most {settings.MAX_DOCUMENT_CHARS:,} characters of text",
        )
    if await documents_col.count_documents({"user_id": user_id}) >= settings.MAX_DOCUMENTS_PER_USER:
        raise HTTPException(
            status_code=409,
            detail=f"You can keep up to {settings.MAX_DOCUMENTS_PER_USER} documents. Delete one first.",
        )
    try:
        return await ingest_document(
            content=content, title=title, vertical=vertical, user_id=user_id, extra=expiry(user)
        )
    except PyMongoError:
        raise
    except Exception as exc:
        logger.exception("Embedding failed during ingestion")
        raise HTTPException(
            status_code=503, detail="Indexing is unavailable right now. Please try again shortly."
        ) from exc


@router.post("/file")
async def ingest_file(
    file: UploadFile = File(...),
    vertical: str = Form(...),
    title: str = Form(..., max_length=200),
    current_user: dict = Depends(_ingest_user),
):
    if vertical not in ALLOWED_VERTICALS:
        raise HTTPException(status_code=400, detail=f"vertical must be one of {sorted(ALLOWED_VERTICALS)}")
    if not file.filename:
        raise HTTPException(status_code=400, detail="Missing filename")

    raw = await file.read(settings.MAX_UPLOAD_BYTES + 1)
    if len(raw) > settings.MAX_UPLOAD_BYTES:
        raise HTTPException(
            status_code=413,
            detail=f"Files can be at most {settings.MAX_UPLOAD_BYTES // (1024 * 1024)} MB",
        )
    try:
        text = await asyncio.to_thread(extract_text_from_file, file.filename, raw)
    except ValueError as exc:
        raise HTTPException(status_code=415, detail=str(exc)) from exc
    return await _ingest(
        content=text, title=title.strip(), vertical=vertical, user=current_user
    )


@router.post("/text")
async def ingest_text(req: IngestTextRequest, current_user: dict = Depends(_ingest_user)):
    return await _ingest(
        content=req.content,
        title=req.title.strip(),
        vertical=req.vertical,
        user=current_user,
    )


@router.get("/documents")
async def list_documents(current_user: dict = Depends(get_current_user)):
    cursor = documents_col.find(
        {"user_id": current_user["id"]}, {"_id": 0}
    ).sort("created_at", -1)
    return [doc async for doc in cursor]


@router.get("/documents/shared")
async def list_shared_documents(_: dict = Depends(get_current_user)):
    """List the sample library that every answer can also draw on."""
    cursor = documents_col.find(
        {"user_id": SHARED_OWNER}, {"_id": 0, "id": 1, "title": 1, "vertical": 1, "chunks_count": 1}
    ).sort("title", 1)
    return [doc async for doc in cursor]


@router.delete("/documents/{document_id}")
async def delete_document(document_id: str, current_user: dict = Depends(get_current_user)):
    owned = {"user_id": current_user["id"]}
    if not await documents_col.find_one({"id": document_id, **owned}):
        raise HTTPException(status_code=404, detail="Document not found")
    await chunks_col.delete_many({"document_id": document_id, **owned})
    await documents_col.delete_one({"id": document_id, **owned})
    return {"deleted": True, "document_id": document_id}
