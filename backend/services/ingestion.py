"""Chunk a document, embed each chunk, and persist in MongoDB."""
import io
import logging
import uuid
from datetime import UTC, datetime

import pdfplumber

from config import settings
from db import chunks_col, documents_col
from services.embedder import EmbeddingUnavailable, embed_documents

logger = logging.getLogger(__name__)


def split_text(text: str, chunk_size: int, overlap: int) -> list[str]:
    """Split text into overlapping chunks that end on a sentence where possible.

    Each chunk starts `overlap` characters before the previous one ended, moved
    forward to a word boundary, so no text can fall between two chunks.
    """
    if not 0 <= overlap < chunk_size // 2:
        raise ValueError("overlap must be less than half of chunk_size")
    text = " ".join(text.split())
    chunks: list[str] = []
    start = 0
    while start < len(text):
        end = min(len(text), start + chunk_size)
        if end < len(text):
            half = start + chunk_size // 2
            sentence = text.rfind(". ", half, end)
            word = text.rfind(" ", half, end)
            end = sentence + 1 if sentence != -1 else word if word != -1 else end
        chunks.append(text[start:end].strip())
        if end == len(text):
            break
        start = end - overlap
        boundary = text.find(" ", start, end)
        start = boundary + 1 if boundary != -1 else start
    return [c for c in chunks if c]


def extract_text_from_file(filename: str, content_bytes: bytes) -> str:
    name = filename.lower()
    if name.endswith(".pdf"):
        if not content_bytes.startswith(b"%PDF-"):
            raise ValueError("This file is not a PDF")
        try:
            with pdfplumber.open(io.BytesIO(content_bytes)) as pdf:
                if len(pdf.pages) > settings.MAX_PDF_PAGES:
                    raise ValueError(f"PDFs can have at most {settings.MAX_PDF_PAGES} pages")
                pages, length = [], 0
                for page in pdf.pages:
                    text = page.extract_text() or ""
                    page.close()  # drop the parsed layout, which is far larger than the text
                    pages.append(text)
                    length += len(text)
                    if length > settings.MAX_DOCUMENT_CHARS:
                        break  # the caller rejects it; reading on would only cost time
                return "\n".join(pages)
        except ValueError:
            raise
        except Exception as exc:
            logger.info("PDF could not be parsed: %s", type(exc).__name__)
            raise ValueError("This PDF could not be read") from exc
    if name.endswith((".txt", ".md")):
        return content_bytes.decode("utf-8", errors="ignore")
    raise ValueError("Unsupported file type. Use .pdf, .txt or .md")


async def ingest_document(
    *, content: str, title: str, vertical: str, user_id: str, extra: dict | None = None
) -> dict:
    """Store a document. `extra` fields go on every record, such as a guest's expiry date."""
    texts = split_text(content, settings.CHUNK_SIZE, settings.CHUNK_OVERLAP)
    if not texts:
        raise ValueError("Document produced no chunks (content too short or unreadable)")

    try:
        embeddings: list[list[float] | None] = list(await embed_documents(texts))
    except EmbeddingUnavailable:
        logger.warning("Storing a document without embeddings; only keyword search will find it")
        embeddings = [None] * len(texts)

    doc_id = str(uuid.uuid4())
    now = datetime.now(UTC).isoformat()
    # Chunks first: if this fails, no document is listed that cannot be searched.
    await chunks_col.insert_many(
        [
            {
                "id": str(uuid.uuid4()),
                "document_id": doc_id,
                "user_id": user_id,
                "vertical": vertical,
                "content": text,
                "embedding": embedding,
                "chunk_index": i,
                "title": title,
                "created_at": now,
                **(extra or {}),
            }
            for i, (text, embedding) in enumerate(zip(texts, embeddings))
        ]
    )
    await documents_col.insert_one(
        {
            "id": doc_id,
            "user_id": user_id,
            "title": title,
            "vertical": vertical,
            "chunks_count": len(texts),
            "created_at": now,
            **(extra or {}),
        }
    )
    return {
        "document_id": doc_id,
        "chunks_inserted": len(texts),
        "title": title,
        "vertical": vertical,
    }
