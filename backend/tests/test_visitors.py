"""What someone can do without an account: the public demo and a guest session."""
import asyncio

import pytest
from pymongo.errors import ServerSelectionTimeoutError

import db
from config import settings
from routers import chat as chat_module
from services import lexical
from services.retriever import SHARED_OWNER, rank_chunks

TEXT = "Adults need 7-9 hours of sleep. Tea is a drink. " * 3


def test_demo_finds_the_passage_and_the_sentence(client):
    body = client.post("/api/demo/search", json={"question": "What is the wash sale rule?"}).json()
    top = body["passages"][0]
    assert top["title"] == "US Tax Basics for Individuals"
    assert "within 30 days" in top["highlight"]
    assert top["highlight"] in top["content"]
    assert body["searched"] > len(body["passages"]) == 1  # the overlapping copy is dropped


def test_demo_admits_when_it_has_no_answer(client):
    body = client.post("/api/demo/search", json={"question": "Who won the 1998 football World Cup?"}).json()
    assert body["passages"] == []


@pytest.mark.parametrize("question", ["", "ab", "x" * 301])
def test_demo_limits_the_question_length(client, question):
    assert client.post("/api/demo/search", json={"question": question}).status_code == 422


def test_best_sentence_needs_a_match():
    assert lexical.best_sentence("sleep hours", TEXT).startswith("Adults need")
    assert lexical.best_sentence("volcano", TEXT) == ""
    assert lexical.best_sentence("the of and", TEXT) == ""
    assert lexical.best_sentence("sleep", "") == ""


@pytest.fixture
def guest(client):
    response = client.post("/api/auth/guest")
    assert response.status_code == 200, response.text
    assert response.json()["user"]["guest"] is True
    return {"Authorization": f"Bearer {response.json()['access_token']}"}


def test_guest_can_use_the_app_and_everything_they_make_expires(client, guest, signup):
    member = signup("member")
    document = {"title": "Sleep", "vertical": "health", "content": TEXT}
    for headers in (guest, member):
        assert client.post("/api/ingest/text", json=document, headers=headers).status_code == 200
        done = client.post("/api/chat/stream", json={"query": "How many hours of sleep?"}, headers=headers)
        assert "event: done" in done.text
    guest_id = client.get("/api/auth/me", headers=guest).json()["id"]

    async def split(collection):
        rows = [r async for r in collection.find({})]
        key = "id" if collection is db.users_col else "user_id"
        assert {r[key] == guest_id for r in rows} == {True, False}
        return all(("expires_at" in r) == (r[key] == guest_id) for r in rows)

    for collection in (db.users_col, db.documents_col, db.chunks_col, db.conversations_col):
        assert asyncio.run(split(collection)), collection.name


def test_guest_cannot_be_signed_in_to_with_a_password(client, guest):
    email = client.get("/api/auth/me", headers=guest).json()["email"]
    for password in ("", "None", "guest"):
        response = client.post("/api/auth/login", json={"email": email, "password": password})
        assert response.status_code == 422


def test_guest_limits_are_lower(client, guest):
    statuses = [
        client.post("/api/chat/stream", json={"query": "sleep"}, headers=guest).status_code
        for _ in range(16)
    ]
    assert statuses == [200] * 15 + [429]


def test_guest_accounts_are_limited_per_address(client):
    statuses = [client.post("/api/auth/guest").status_code for _ in range(16)]
    assert statuses == [200] * 15 + [429]


def test_guest_access_can_be_switched_off(client, monkeypatch):
    monkeypatch.setattr(settings, "GUEST_ACCESS", False)
    assert client.post("/api/auth/guest").status_code == 404
    assert client.get("/api/health").json()["features"]["guest"] is False


@pytest.mark.parametrize(
    ("failure", "expected"),
    [(ServerSelectionTimeoutError("host:27017"), "database is unavailable"), (KeyError("secret"), "try again")],
)
def test_a_failure_after_the_stream_began_reaches_the_browser(client, signup, monkeypatch, failure, expected):
    async def fail(*_args, **_kwargs):
        raise failure

    headers = signup("ann")
    monkeypatch.setattr(chat_module, "retrieve_chunks", fail)
    response = client.post("/api/chat/stream", json={"query": "sleep"}, headers=headers)
    assert response.status_code == 200
    assert "event: error" in response.text and expected in response.text
    assert "event: done" not in response.text
    assert "27017" not in response.text and "secret" not in response.text


def test_sources_carry_the_whole_passage_and_the_evidence(client, signup):
    headers = signup("ben")
    content = "Filler text about nothing at all. " * 12 + "The merger closes on 4 May."
    client.post("/api/ingest/text", json={"title": "Memo", "vertical": "business", "content": content}, headers=headers)
    done = client.post("/api/chat", json={"query": "When does the merger close?"}, headers=headers).json()
    source = done["sources"][0]
    assert source["highlight"] == "The merger closes on 4 May."
    assert source["highlight"] in source["content"]


def test_neighbouring_passages_do_not_repeat_a_highlight():
    rows = [
        {"id": str(i), "document_id": "d", "title": "Tax", "content": text}
        for i, text in enumerate(
            ["Rates vary. Wash sale rules last 30 days.", "Wash sale rules last 30 days. A sale can be taxed."]
        )
    ]
    found = rank_chunks("wash sale rules", None, rows, top_k=5, threshold=0)
    assert len(found) == 2
    assert len({c["highlight"] for c in found}) == 2


def test_excerpt_keeps_whole_sentences_around_the_match():
    text = "One is first. Two is second. Three is third. Four is fourth."
    assert lexical.excerpt(text, "Two is second.", limit=32) == "Two is second. Three is third."
    assert lexical.excerpt(text, "Two is second.", limit=500) == text
    assert lexical.excerpt(text, "", limit=5) == "One is first."
    assert lexical.excerpt("", "") == ""


def test_the_sample_library_is_listed_without_anyones_uploads(client, signup):
    ann, bob = signup("ann"), signup("bob")
    asyncio.run(
        db.documents_col.insert_one(
            {"id": "s1", "user_id": SHARED_OWNER, "title": "Sample", "vertical": "health", "chunks_count": 2}
        )
    )
    client.post(
        "/api/ingest/text", json={"title": "Private", "vertical": "health", "content": TEXT}, headers=ann
    )
    listed = client.get("/api/ingest/documents/shared", headers=bob).json()
    assert listed == [{"id": "s1", "title": "Sample", "vertical": "health", "chunks_count": 2}]
