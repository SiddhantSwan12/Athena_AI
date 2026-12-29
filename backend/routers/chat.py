import asyncio
import json
import logging
import uuid
from collections.abc import AsyncIterator
from datetime import UTC, datetime

from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile
from fastapi.responses import StreamingResponse
from pymongo.errors import PyMongoError

from db import conversations_col
from models.schemas import (
    ChatRequest,
    ChatResponse,
    SourceItem,
    Vertical,
    WebSourceItem,
    YouTubeChatRequest,
)
from services.auth_service import expiry
from services.classifier import classify_vertical
from services.fact_check import summarize_video_credibility, verify_claims
from services.generator import (
    format_rag_sources,
    format_web_sources,
    generate_answer,
    stream_answer_text,
)
from services.image_authenticity import (
    ImageAuthenticityError,
    assess_authenticity_from_observation,
    assess_image_authenticity,
    extract_image_metadata,
    format_authenticity_context,
    inconclusive_assessment,
    selected_source_results,
)
from services.investigation import (
    build_investigation,
    detect_investigation_intent,
    format_investigation_context,
    investigate_claims,
)
from services.rate_limit import hit, per_user
from services.retriever import retrieve_chunks
from services.speech import SpeechTranscriptionError, transcribe_audio
from services.vision import VisionAnalysisError, analyze_image
from services.web_search import web_search
from services.youtube import (
    YouTubeAnalysisError,
    analyze_youtube_video,
    build_video_timeline,
    parse_youtube_url,
)

router = APIRouter(prefix="/api/chat", tags=["chat"])
logger = logging.getLogger(__name__)
MAX_IMAGE_BYTES = 8 * 1024 * 1024
MAX_AUDIO_BYTES = 4 * 1024 * 1024
_HISTORY_LIMIT = 20  # last N messages (~10 turns) sent to Claude
_STORED_MESSAGES = 200  # keeps a conversation well below MongoDB's 16 MB document limit
_VISUAL_CONTEXT_HISTORY_LIMIT = 3000
_AUDIO_CONTEXT_HISTORY_LIMIT = 6000


# Every message costs money at several providers; an investigation costs far more.
_chat_user = per_user("chat", limit=40, guest_limit=15)


async def _enforce_investigation_limit(user: dict) -> None:
    limit = 3 if user.get("guest") else 10
    await hit("investigation", user["id"], limit=limit, window_seconds=600)


async def _load_history(conversation_id: str | None, user_id: str) -> list[dict]:
    """Return prior messages from a conversation as Claude-compatible {role, content} dicts.

    For user messages that had an image attachment, the stored visual_context is
    injected into the content so Claude knows what the image contained on follow-up turns.
    """
    if not conversation_id:
        return []
    convo = await conversations_col.find_one(
        {"id": conversation_id, "user_id": user_id},
        {"messages": 1},
    )
    if not convo:
        return []

    raw: list[dict] = (convo.get("messages") or [])[-_HISTORY_LIMIT:]
    history: list[dict] = []
    for m in raw:
        role = m.get("role")
        if role not in ("user", "assistant"):
            continue
        content = m.get("content", "")
        if role == "user":
            for att in m.get("attachments", []):
                if att.get("type") == "image" and att.get("visual_context"):
                    visual_context = att["visual_context"][
                        :_VISUAL_CONTEXT_HISTORY_LIMIT
                    ]
                    content = (
                        f"{content}\n\n"
                        f"[Image attached: {att.get('name', 'image')}]\n"
                        f"[Image analysis: {visual_context}]"
                    )
                if att.get("type") == "audio" and att.get("transcript"):
                    transcript = att["transcript"][:_AUDIO_CONTEXT_HISTORY_LIMIT]
                    content = (
                        f"{content}\n\n"
                        f"[Audio attached: {att.get('name', 'audio')}]\n"
                        f"[Audio transcript: {transcript}]"
                    )
                if att.get("type") == "youtube" and att.get("video_context"):
                    video_context = att["video_context"][
                        :_AUDIO_CONTEXT_HISTORY_LIMIT
                    ]
                    content = (
                        f"{content}\n\n"
                        f"[YouTube video: {att.get('url', '')}]\n"
                        f"[Video analysis: {video_context}]"
                    )
        history.append({"role": role, "content": content})

    # Anthropic requires alternating turns starting with "user"
    cleaned: list[dict] = []
    for msg in history:
        if cleaned and cleaned[-1]["role"] == msg["role"]:
            cleaned[-1]["content"] += "\n\n" + msg["content"]
        else:
            cleaned.append({"role": msg["role"], "content": msg["content"]})
    while cleaned and cleaned[0]["role"] != "user":
        cleaned.pop(0)

    return cleaned


SUPPORTED_IMAGE_TYPES = {
    "image/png",
    "image/jpeg",
    "image/webp",
    "image/heic",
    "image/heif",
}
SUPPORTED_AUDIO_TYPES = {
    "audio/mpeg",
    "audio/mp3",
    "audio/wav",
    "audio/x-wav",
    "audio/mp4",
    "audio/m4a",
    "audio/x-m4a",
    "audio/webm",
    "audio/ogg",
    "audio/aac",
}


def _matches_image_signature(image_bytes: bytes, image_type: str) -> bool:
    if image_type == "image/png":
        return image_bytes.startswith(b"\x89PNG\r\n\x1a\n")
    if image_type == "image/jpeg":
        return image_bytes.startswith(b"\xff\xd8\xff")
    if image_type == "image/webp":
        return (
            len(image_bytes) >= 12
            and image_bytes[:4] == b"RIFF"
            and image_bytes[8:12] == b"WEBP"
        )
    if image_type in {"image/heic", "image/heif"}:
        if len(image_bytes) < 12 or image_bytes[4:8] != b"ftyp":
            return False
        brand = image_bytes[8:12]
        heic_brands = {b"heic", b"heix", b"hevc", b"hevx"}
        heif_brands = {b"mif1", b"msf1", b"heif"}
        return brand in (
            heic_brands if image_type == "image/heic" else heif_brands
        )
    return False


def _matches_audio_signature(audio_bytes: bytes, audio_type: str) -> bool:
    if audio_type in {"audio/mpeg", "audio/mp3"}:
        return audio_bytes.startswith(b"ID3") or (
            len(audio_bytes) >= 2
            and audio_bytes[0] == 0xFF
            and audio_bytes[1] & 0xE0 == 0xE0
        )
    if audio_type in {"audio/wav", "audio/x-wav"}:
        return (
            len(audio_bytes) >= 12
            and audio_bytes[:4] == b"RIFF"
            and audio_bytes[8:12] == b"WAVE"
        )
    if audio_type in {"audio/mp4", "audio/m4a", "audio/x-m4a"}:
        return len(audio_bytes) >= 12 and audio_bytes[4:8] == b"ftyp"
    if audio_type == "audio/webm":
        return audio_bytes.startswith(b"\x1a\x45\xdf\xa3")
    if audio_type == "audio/ogg":
        return audio_bytes.startswith(b"OggS")
    if audio_type == "audio/aac":
        return (
            len(audio_bytes) >= 2
            and audio_bytes[0] == 0xFF
            and audio_bytes[1] & 0xF6 in {0xF0, 0xF2}
        )
    return False


def _sse(event: str, data: dict) -> str:
    return f"event: {event}\ndata: {json.dumps(data)}\n\n"


def _stream(events: AsyncIterator[str]) -> StreamingResponse:
    """Stream events, and report a failure as one.

    The 200 has already been sent by then, so an exception would only cut the
    connection and leave the browser guessing.
    """

    async def guarded():
        try:
            async for event in events:
                yield event
        except Exception as exc:
            logger.exception("Answer stream failed")
            detail = (
                "The database is unavailable right now. Please try again shortly."
                if isinstance(exc, PyMongoError)
                else "Athena couldn't finish this answer. Please try again."
            )
            yield _sse("error", {"detail": detail})

    return StreamingResponse(
        guarded(), media_type="text/event-stream", headers={"X-Accel-Buffering": "no"}
    )


async def _save_conversation(
    *,
    current_user: dict,
    query: str,
    answer: str,
    active: str,
    classified: str,
    sources: list[dict],
    web_sources: list[dict],
    conversation_id: str | None,
    attachment: dict | None = None,
    assistant_metadata: dict | None = None,
) -> str:
    now_iso = datetime.now(UTC).isoformat()

    user_msg = {
        "id": str(uuid.uuid4()),
        "role": "user",
        "content": query,
        "vertical": active,
        "timestamp": now_iso,
    }
    if attachment:
        user_msg["attachments"] = [attachment]
    assistant_msg = {
        "id": str(uuid.uuid4()),
        "role": "assistant",
        "content": answer,
        "vertical": active,
        "classified_vertical": classified,
        "sources": sources,
        "web_sources": web_sources,
        "timestamp": now_iso,
    }
    if assistant_metadata:
        assistant_msg.update(assistant_metadata)

    if conversation_id:
        updated = await conversations_col.update_one(
            {"id": conversation_id, "user_id": current_user["id"]},
            {
                "$push": {
                    "messages": {
                        "$each": [user_msg, assistant_msg],
                        "$slice": -_STORED_MESSAGES,
                    }
                },
                "$set": {"updated_at": now_iso, "vertical": active},
            },
        )
        if updated.matched_count:
            return conversation_id

    # New conversation, or the id was deleted or belongs to somebody else. Save the
    # exchange under a fresh id rather than losing it or reusing an id we don't own.
    convo_id = str(uuid.uuid4())
    title = query[:60] + ("…" if len(query) > 60 else "")
    await conversations_col.insert_one(
        {
            "id": convo_id,
            "user_id": current_user["id"],
            "title": title,
            "vertical": active,
            "messages": [user_msg, assistant_msg],
            "created_at": now_iso,
            "updated_at": now_iso,
            **expiry(current_user),
        }
    )
    return convo_id


async def _image_events(
    *,
    query: str,
    visual_context: str,
    image_bytes: bytes,
    image_name: str,
    image_type: str,
    vertical: str | None,
    conversation_id: str | None,
    current_user: dict,
    history: list[dict],
):
    yield _sse(
        "progress",
        {"stage": "observing", "label": "Reading image details"},
    )
    evidence_query = f"{query}\nImage context: {visual_context[:900]}"
    search_query = (
        f"{query[:160]} Image description: {visual_context[:210]}"
    ).strip()
    classified = await classify_vertical(evidence_query)
    active = vertical or classified
    chunks, web_results = await asyncio.gather(
        retrieve_chunks(evidence_query, user_id=current_user["id"]),
        web_search(search_query, active, max_results=5),
    )
    metadata = extract_image_metadata(image_bytes, image_type)
    yield _sse(
        "progress",
        {"stage": "authenticity", "label": "Checking image signals"},
    )
    try:
        authenticity = await assess_image_authenticity(
            image_bytes,
            image_type,
            metadata,
            web_results,
        )
    except ImageAuthenticityError as exc:
        logger.warning(
            "Direct image authenticity screening failed, using observation "
            "fallback: %s",
            exc,
        )
        try:
            authenticity = await assess_authenticity_from_observation(
                visual_context,
                metadata,
                web_results,
            )
        except ImageAuthenticityError as fallback_exc:
            logger.warning(
                "Image authenticity fallback failed: %s",
                fallback_exc,
            )
            authenticity = inconclusive_assessment(
                metadata,
                str(fallback_exc),
            )
    authenticity_context = format_authenticity_context(authenticity)
    corroborating_web_results = selected_source_results(
        authenticity,
        web_results,
    )
    should_investigate, route_reason = detect_investigation_intent(query)
    claim_checks = []
    if should_investigate:
        yield _sse(
            "progress",
            {"stage": "claims", "label": "Checking image claims"},
        )
        claim_checks = await investigate_claims(
            visual_context, active, user_id=current_user["id"]
        )

    sources = format_rag_sources(chunks)
    web_sources = format_web_sources(corroborating_web_results)
    investigation = build_investigation(
        input_type="image",
        query=query,
        vertical=active,
        claims=claim_checks,
        authenticity=authenticity,
        sources=sources,
        web_sources=web_sources,
        route_reason=route_reason
        if should_investigate
        else "automatic image authenticity investigation",
        limitations=authenticity.get("limitations", []),
    )
    investigation_context = format_investigation_context(investigation)
    yield _sse(
        "meta",
        {
            "vertical": active,
            "classified_vertical": classified,
            "sources": sources,
            "web_sources": web_sources,
            "authenticity": authenticity,
            "investigation": investigation,
        },
    )

    answer_parts: list[str] = []
    async for text in stream_answer_text(
        query,
        chunks,
        active,
        corroborating_web_results,
        visual_context=visual_context,
        authenticity_context=authenticity_context,
        investigation_context=investigation_context,
        history=history,
    ):
        answer_parts.append(text)
        yield _sse("token", {"text": text})

    answer = "".join(answer_parts)
    attachment = {
        "type": "image",
        "name": image_name,
        "mime_type": image_type,
        "visual_context": visual_context,
        "authenticity": authenticity,
    }
    convo_id = await _save_conversation(
        current_user=current_user,
        query=query,
        answer=answer,
        active=active,
        classified=classified,
        sources=sources,
        web_sources=web_sources,
        conversation_id=conversation_id,
        attachment=attachment,
        assistant_metadata={
            "authenticity": authenticity,
            "investigation": investigation,
        },
    )
    yield _sse(
        "done",
        {
            "answer": answer,
            "vertical": active,
            "classified_vertical": classified,
            "sources": sources,
            "web_sources": web_sources,
            "conversation_id": convo_id,
            "authenticity": authenticity,
            "investigation": investigation,
        },
    )


async def _audio_events(
    *,
    query: str,
    transcript: str,
    audio_name: str,
    audio_type: str,
    language_code: str | None,
    duration_seconds: float,
    vertical: str | None,
    conversation_id: str | None,
    current_user: dict,
    history: list[dict],
):
    yield _sse(
        "progress",
        {"stage": "transcript", "label": "Reviewing transcript"},
    )
    evidence_query = f"{query}\nAudio transcript: {transcript[:1800]}"
    classified = await classify_vertical(evidence_query)
    active = vertical or classified
    chunks, web_results = await asyncio.gather(
        retrieve_chunks(evidence_query, user_id=current_user["id"]),
        web_search(query, active)
        if query != "Analyze this audio recording."
        else asyncio.sleep(0, result=[]),
    )

    sources = format_rag_sources(chunks)
    web_sources = format_web_sources(web_results)
    should_investigate, route_reason = detect_investigation_intent(query)
    claim_checks = []
    investigation = None
    investigation_context = None
    if should_investigate:
        yield _sse(
            "progress",
            {"stage": "claims", "label": "Checking spoken claims"},
        )
        claim_checks = await investigate_claims(transcript, active, user_id=current_user["id"])
        investigation = build_investigation(
            input_type="audio",
            query=query,
            vertical=active,
            claims=claim_checks,
            sources=sources,
            web_sources=web_sources,
            route_reason=route_reason,
        )
        investigation_context = format_investigation_context(investigation)
    yield _sse(
        "meta",
        {
            "vertical": active,
            "classified_vertical": classified,
            "sources": sources,
            "web_sources": web_sources,
            "transcript": transcript,
            "language_code": language_code,
            "duration_seconds": duration_seconds,
            "investigation": investigation,
        },
    )

    answer_parts: list[str] = []
    async for text in stream_answer_text(
        query,
        chunks,
        active,
        web_results,
        audio_context=transcript,
        investigation_context=investigation_context,
        history=history,
    ):
        answer_parts.append(text)
        yield _sse("token", {"text": text})

    answer = "".join(answer_parts)
    attachment = {
        "type": "audio",
        "name": audio_name,
        "mime_type": audio_type,
        "transcript": transcript,
        "language_code": language_code,
        "duration_seconds": duration_seconds,
    }
    convo_id = await _save_conversation(
        current_user=current_user,
        query=query,
        answer=answer,
        active=active,
        classified=classified,
        sources=sources,
        web_sources=web_sources,
        conversation_id=conversation_id,
        attachment=attachment,
        assistant_metadata=(
            {"investigation": investigation} if investigation else None
        ),
    )
    yield _sse(
        "done",
        {
            "answer": answer,
            "vertical": active,
            "classified_vertical": classified,
            "sources": sources,
            "web_sources": web_sources,
            "conversation_id": convo_id,
            "transcript": transcript,
            "language_code": language_code,
            "duration_seconds": duration_seconds,
            "investigation": investigation,
        },
    )


def _format_video_context(
    analysis: dict,
    fact_checks: list[dict] | None = None,
) -> str:
    lines = [
        "UNVERIFIED VIDEO OBSERVATIONS",
        "The following content describes what the video says or shows. It is "
        "not independent evidence of real-world truth.",
        f"Overview: {analysis['overview']}",
    ]
    for moment in analysis.get("moments", []):
        timestamp = moment.get("timestamp") or "00:00"
        lines.append(
            f"[{timestamp}] {moment.get('label', 'Moment')}: "
            f"{moment.get('observation', '')}"
        )
    for claim in analysis.get("claims", []):
        timestamp = claim.get("timestamp") or "00:00"
        lines.append(f"[Claim at {timestamp}] {claim.get('claim', '')}")
    if fact_checks:
        lines.extend(
            [
                "",
                "VERIFIED VIDEO CLAIMS",
                "These evidence-backed verdicts override conflicting statements "
                "in the unverified observations above.",
            ]
        )
    for check in fact_checks or []:
        lines.append(
            f"[Fact-check at {check['timestamp']}] "
            f"{check['verdict'].upper()} ({check['confidence']:.0%} confidence): "
            f"Claim: {check.get('claim', '')}\n"
            f"Explanation: {check['explanation']}"
        )
        for evidence in check.get("evidence", []):
            lines.append(
                f"  [Verified evidence] {evidence.get('title', 'Source')} — "
                f"{evidence.get('url') or evidence.get('quality_label', 'source')}"
            )
    return "\n".join(lines)


async def _youtube_events(
    *,
    query: str,
    youtube: dict[str, str],
    analysis: dict,
    vertical: str | None,
    conversation_id: str | None,
    current_user: dict,
    history: list[dict],
):
    yield _sse(
        "progress",
        {"stage": "claims", "label": "Verifying video claims"},
    )
    preliminary_context = _format_video_context(analysis)
    evidence_query = f"{query}\nYouTube video analysis: {preliminary_context[:2200]}"
    classified = await classify_vertical(evidence_query)
    active = vertical or classified
    generic_queries = {
        "Analyze this YouTube video.",
        "Summarize this YouTube video.",
    }
    chunks, web_results, fact_checks = await asyncio.gather(
        retrieve_chunks(evidence_query, user_id=current_user["id"]),
        web_search(query, active)
        if query not in generic_queries
        else asyncio.sleep(0, result=[]),
        verify_claims(analysis.get("claims", []), active, user_id=current_user["id"]),
    )
    video_context = _format_video_context(analysis, fact_checks)
    credibility = summarize_video_credibility(
        fact_checks,
        len(analysis.get("claims", [])),
    )
    timeline = build_video_timeline(
        analysis.get("moments", []),
        fact_checks,
    )

    sources = format_rag_sources(chunks)
    web_sources = format_web_sources(web_results)
    video_meta = {
        "video_id": youtube["video_id"],
        "url": youtube["url"],
        "embed_url": youtube["embed_url"],
        "overview": analysis["overview"],
        "language": analysis.get("language", "unknown"),
        "moments": analysis.get("moments", []),
        "claims": analysis.get("claims", []),
        "fact_checks": fact_checks,
        "credibility": credibility,
        "timeline": timeline,
    }
    investigation = build_investigation(
        input_type="youtube",
        query=query,
        vertical=active,
        claims=fact_checks,
        timeline=timeline,
        sources=sources,
        web_sources=web_sources,
        route_reason="automatic YouTube investigation",
        limitations=[
            "Video observations describe what was seen or heard; claim verdicts "
            "depend on the available external evidence."
        ],
    )
    yield _sse(
        "meta",
        {
            "vertical": active,
            "classified_vertical": classified,
            "sources": sources,
            "web_sources": web_sources,
            "video": video_meta,
            "investigation": investigation,
        },
    )

    answer_parts: list[str] = []
    async for text in stream_answer_text(
        query,
        chunks,
        active,
        web_results,
        video_context=video_context,
        investigation_context=format_investigation_context(investigation),
        history=history,
    ):
        answer_parts.append(text)
        yield _sse("token", {"text": text})

    answer = "".join(answer_parts)
    attachment = {
        "type": "youtube",
        **video_meta,
        "video_context": video_context,
    }
    convo_id = await _save_conversation(
        current_user=current_user,
        query=query,
        answer=answer,
        active=active,
        classified=classified,
        sources=sources,
        web_sources=web_sources,
        conversation_id=conversation_id,
        attachment=attachment,
        assistant_metadata={
            "video": video_meta,
            "investigation": investigation,
        },
    )
    yield _sse(
        "done",
        {
            "answer": answer,
            "vertical": active,
            "classified_vertical": classified,
            "sources": sources,
            "web_sources": web_sources,
            "conversation_id": convo_id,
            "video": video_meta,
            "investigation": investigation,
        },
    )


@router.post("", response_model=ChatResponse)
async def chat(req: ChatRequest, current_user: dict = Depends(_chat_user)):
    if not req.query.strip():
        raise HTTPException(status_code=400, detail="Query cannot be empty")

    should_investigate, route_reason = detect_investigation_intent(req.query)
    if should_investigate:
        await _enforce_investigation_limit(current_user)
    history = await _load_history(req.conversation_id, current_user["id"])
    classified = await classify_vertical(req.query)
    active = req.vertical or classified

    # Run RAG retrieval + live web search in parallel — no added latency.
    chunks, web_results = await asyncio.gather(
        retrieve_chunks(req.query, user_id=current_user["id"]),
        web_search(req.query, active),
    )
    claim_checks = (
        await investigate_claims(req.query, active, user_id=current_user["id"])
        if should_investigate
        else []
    )
    formatted_sources = format_rag_sources(chunks)
    formatted_web_sources = format_web_sources(web_results)
    investigation = (
        build_investigation(
            input_type="text",
            query=req.query,
            vertical=active,
            claims=claim_checks,
            sources=formatted_sources,
            web_sources=formatted_web_sources,
            route_reason=route_reason,
        )
        if should_investigate
        else None
    )

    result = await generate_answer(
        req.query,
        chunks,
        active,
        web_results,
        investigation_context=(
            format_investigation_context(investigation)
            if investigation
            else None
        ),
        history=history,
    )

    convo_id = await _save_conversation(
        current_user=current_user,
        query=req.query,
        answer=result["answer"],
        active=active,
        classified=classified,
        sources=result["sources"],
        web_sources=result["web_sources"],
        conversation_id=req.conversation_id,
        assistant_metadata=(
            {"investigation": investigation} if investigation else None
        ),
    )

    return ChatResponse(
        answer=result["answer"],
        vertical=active,
        classified_vertical=classified,
        sources=[SourceItem(**s) for s in result["sources"]],
        web_sources=[WebSourceItem(**s) for s in result["web_sources"]],
        conversation_id=convo_id,
        investigation=investigation,
    )


@router.post("/stream")
async def chat_stream(req: ChatRequest, current_user: dict = Depends(_chat_user)):
    if not req.query.strip():
        raise HTTPException(status_code=400, detail="Query cannot be empty")
    if detect_investigation_intent(req.query)[0]:
        await _enforce_investigation_limit(current_user)

    async def events():
        yield _sse("progress", {"stage": "searching", "label": "Searching your library"})
        history = await _load_history(req.conversation_id, current_user["id"])
        classified = await classify_vertical(req.query)
        active = req.vertical or classified
        chunks, web_results = await asyncio.gather(
            retrieve_chunks(req.query, user_id=current_user["id"]),
            web_search(req.query, active),
        )

        sources = format_rag_sources(chunks)
        web_sources = format_web_sources(web_results)
        should_investigate, route_reason = detect_investigation_intent(req.query)
        investigation = None
        if should_investigate:
            yield _sse(
                "progress",
                {"stage": "claims", "label": "Checking factual claims"},
            )
            claim_checks = await investigate_claims(req.query, active, user_id=current_user["id"])
            investigation = build_investigation(
                input_type="text",
                query=req.query,
                vertical=active,
                claims=claim_checks,
                sources=sources,
                web_sources=web_sources,
                route_reason=route_reason,
            )
        yield _sse(
            "meta",
            {
                "vertical": active,
                "classified_vertical": classified,
                "sources": sources,
                "web_sources": web_sources,
                "investigation": investigation,
            },
        )
        yield _sse("progress", {"stage": "writing", "label": "Writing the answer"})

        answer_parts: list[str] = []
        async for text in stream_answer_text(
            req.query,
            chunks,
            active,
            web_results,
            investigation_context=(
                format_investigation_context(investigation)
                if investigation
                else None
            ),
            history=history,
        ):
            answer_parts.append(text)
            yield _sse("token", {"text": text})

        answer = "".join(answer_parts)
        convo_id = await _save_conversation(
            current_user=current_user,
            query=req.query,
            answer=answer,
            active=active,
            classified=classified,
            sources=sources,
            web_sources=web_sources,
            conversation_id=req.conversation_id,
            assistant_metadata=(
                {"investigation": investigation} if investigation else None
            ),
        )
        yield _sse(
            "done",
            {
                "answer": answer,
                "vertical": active,
                "classified_vertical": classified,
                "sources": sources,
                "web_sources": web_sources,
                "conversation_id": convo_id,
                "investigation": investigation,
            },
        )

    return _stream(events())


@router.post("/stream-image")
async def chat_stream_image(
    query: str = Form(""),
    vertical: Vertical | None = Form(None),
    conversation_id: str | None = Form(None),
    image: UploadFile = File(...),
    current_user: dict = Depends(_chat_user),
):
    await _enforce_investigation_limit(current_user)
    clean_query = query.strip() or "Analyze this image."
    if len(clean_query) > 4000:
        raise HTTPException(status_code=400, detail="Query is too long")

    image_type = (image.content_type or "").lower()
    if image_type not in SUPPORTED_IMAGE_TYPES:
        raise HTTPException(
            status_code=400,
            detail="Unsupported image type. Use PNG, JPEG, WebP, HEIC, or HEIF.",
        )

    image_bytes = await image.read(MAX_IMAGE_BYTES + 1)
    await image.close()
    if not image_bytes:
        raise HTTPException(status_code=400, detail="Image is empty")
    if len(image_bytes) > MAX_IMAGE_BYTES:
        raise HTTPException(status_code=413, detail="Image must be 8 MB or smaller")
    if not _matches_image_signature(image_bytes, image_type):
        raise HTTPException(
            status_code=400,
            detail="The uploaded file does not match its declared image type",
        )

    try:
        visual_context = await analyze_image(image_bytes, image_type, clean_query)
    except VisionAnalysisError as exc:
        raise HTTPException(
            status_code=502,
            detail=str(exc),
        ) from exc

    history = await _load_history(conversation_id, current_user["id"])

    return _stream(
        _image_events(
            query=clean_query,
            visual_context=visual_context,
            image_bytes=image_bytes,
            image_name=(image.filename or "image")[:200],
            image_type=image_type,
            vertical=vertical,
            conversation_id=conversation_id,
            current_user=current_user,
            history=history,
        )
    )


@router.post("/stream-audio")
async def chat_stream_audio(
    query: str = Form(""),
    vertical: Vertical | None = Form(None),
    conversation_id: str | None = Form(None),
    audio: UploadFile = File(...),
    current_user: dict = Depends(_chat_user),
):
    clean_query = query.strip() or "Analyze this audio recording."
    if detect_investigation_intent(clean_query)[0]:
        await _enforce_investigation_limit(current_user)
    if len(clean_query) > 4000:
        raise HTTPException(status_code=400, detail="Query is too long")

    audio_type = (audio.content_type or "").lower()
    if audio_type not in SUPPORTED_AUDIO_TYPES:
        raise HTTPException(
            status_code=400,
            detail="Unsupported audio type. Use MP3, WAV, M4A, WebM, OGG, or AAC.",
        )

    audio_bytes = await audio.read(MAX_AUDIO_BYTES + 1)
    await audio.close()
    if not audio_bytes:
        raise HTTPException(status_code=400, detail="Audio file is empty")
    if len(audio_bytes) > MAX_AUDIO_BYTES:
        raise HTTPException(
            status_code=413,
            detail="Audio must be 4 MB or smaller for this deployment",
        )
    if not _matches_audio_signature(audio_bytes, audio_type):
        raise HTTPException(
            status_code=400,
            detail="The uploaded file does not match its declared audio type",
        )

    audio_name = (audio.filename or "audio")[:200]
    try:
        transcription = await transcribe_audio(
            audio_bytes,
            audio_name,
            audio_type,
        )
    except SpeechTranscriptionError as exc:
        raise HTTPException(status_code=502, detail=str(exc)) from exc

    history = await _load_history(conversation_id, current_user["id"])
    return _stream(
        _audio_events(
            query=clean_query,
            transcript=transcription["text"],
            audio_name=audio_name,
            audio_type=audio_type,
            language_code=transcription.get("language_code"),
            duration_seconds=transcription.get("duration_seconds", 0),
            vertical=vertical,
            conversation_id=conversation_id,
            current_user=current_user,
            history=history,
        )
    )


@router.post("/stream-youtube")
async def chat_stream_youtube(
    req: YouTubeChatRequest,
    current_user: dict = Depends(_chat_user),
):
    await _enforce_investigation_limit(current_user)
    clean_query = req.query.strip() or "Analyze this YouTube video."
    try:
        youtube = parse_youtube_url(req.youtube_url)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

    try:
        analysis = await analyze_youtube_video(youtube["url"], clean_query)
    except YouTubeAnalysisError as exc:
        raise HTTPException(status_code=502, detail=str(exc)) from exc

    history = await _load_history(req.conversation_id, current_user["id"])
    return _stream(
        _youtube_events(
            query=clean_query,
            youtube=youtube,
            analysis=analysis,
            vertical=req.vertical,
            conversation_id=req.conversation_id,
            current_user=current_user,
            history=history,
        )
    )
