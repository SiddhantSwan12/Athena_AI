"""Authentication, abuse limits, upload limits and failure behaviour."""
import asyncio
from datetime import UTC, datetime, timedelta

import jwt
import pytest
from pymongo.errors import ServerSelectionTimeoutError

import db
import server
from config import settings
from services import auth_service

PASSWORD = "correct horse battery"


def login(client, email="alice@example.com", password=PASSWORD, **kwargs):
    return client.post("/api/auth/login", json={"email": email, "password": password}, **kwargs)


def test_every_route_except_the_public_ones_needs_a_token(client):
    public = {
        "/", "/api/health", "/api/demo/search",
        "/api/auth/login", "/api/auth/signup", "/api/auth/guest",
    }
    checked = 0
    for path, operations in server.app.openapi()["paths"].items():
        if path in public:
            continue
        for method in operations:
            response = client.request(method, path.replace("{", "").replace("}", ""))
            assert response.status_code == 401, f"{method} {path} gave {response.status_code}"
            checked += 1
    assert checked == 17


@pytest.mark.parametrize(
    "claims, key, algorithm",
    [
        ({"exp": datetime.now(UTC) - timedelta(minutes=1)}, None, "HS256"),
        ({}, None, "HS256"),  # no expiry
        ({"exp": datetime.now(UTC) + timedelta(hours=1)}, "another-secret-of-sufficient-length!", "HS256"),
        ({"exp": datetime.now(UTC) + timedelta(hours=1)}, "", "none"),
    ],
    ids=["expired", "never expires", "wrong key", "unsigned"],
)
def test_bad_tokens_are_rejected(client, signup, claims, key, algorithm):
    signup("alice")
    user = asyncio.run(db.users_col.find_one({}))
    token = jwt.encode(
        {"sub": user["id"], **claims}, settings.JWT_SECRET if key is None else key, algorithm=algorithm
    )
    assert client.get("/api/auth/me", headers={"Authorization": f"Bearer {token}"}).status_code == 401


def test_password_hashes_never_leave_the_api(client, signup):
    headers = signup("alice")
    assert "password" not in client.get("/api/auth/me", headers=headers).text
    assert "password" not in login(client).text


def test_signup_rules(client):
    def attempt(**overrides):
        body = {"name": "Al", "email": "al@example.com", "password": PASSWORD, **overrides}
        return client.post("/api/auth/signup", json=body).status_code

    assert attempt(password="short") == 422
    assert attempt(password="é" * 40) == 422  # 80 bytes: bcrypt would ignore the end
    assert attempt(email="nope") == 422
    assert attempt() == 200
    assert attempt(email="AL@example.com") == 400


def test_an_old_passlib_hash_still_logs_in():
    # Accounts made before this version were hashed by passlib with bcrypt 4.0.1.
    old = "$2b$12$aCntJAV2iZEMtpl0vrTMDeczH9a5a87tFH1ikg7cHX3rfj4iKfV4K"
    assert auth_service.verify_password("legacy-password", old)
    assert not auth_service.verify_password("legacy-passwore", old)


def test_unknown_accounts_cost_the_same_work_as_known_ones(client, signup, monkeypatch):
    signup("alice")
    checked = []
    real = auth_service.bcrypt.checkpw
    monkeypatch.setattr(auth_service.bcrypt, "checkpw", lambda p, h: checked.append(h) or real(p, h))
    known, unknown = login(client, password="wrong"), login(client, email="nobody@example.com")
    assert known.status_code == unknown.status_code == 401
    assert known.json() == unknown.json()
    assert len(checked) == 2


def test_password_guessing_is_cut_off(client, signup):
    signup("alice")
    codes = [login(client, password=f"guess {i}").status_code for i in range(12)]
    assert codes == [401] * 10 + [429] * 2
    blocked = login(client)
    assert blocked.status_code == 429
    assert int(blocked.headers["Retry-After"]) > 0


def test_a_forged_address_header_does_not_reset_the_limit(client, signup):
    signup("alice")
    codes = [
        login(client, password="wrong", headers={"X-Real-IP": f"10.0.0.{i}", "X-Forwarded-For": f"10.0.0.{i}"}).status_code
        for i in range(12)
    ]
    assert codes[-1] == 429


def test_stored_rate_limits_hold_no_personal_data(client, signup):
    signup("alice")
    login(client)

    async def dump():
        return [r async for r in db.rate_limits_col.find({})]

    records = asyncio.run(dump())
    assert records and "alice" not in str(records) and "testclient" not in str(records)


def test_expensive_routes_have_limits(client, signup, monkeypatch):
    headers = signup("alice")
    codes = {client.post("/api/chat", headers=headers, json={"query": "hi"}).status_code for _ in range(40)}
    assert codes == {200}
    assert client.post("/api/chat", headers=headers, json={"query": "hi"}).status_code == 429
    # Somebody else is not affected.
    assert client.post("/api/chat", headers=signup("bob"), json={"query": "hi"}).status_code == 200


def upload(client, headers, name, data, vertical="finance"):
    return client.post(
        "/api/ingest/file", headers=headers, files={"file": (name, data)},
        data={"vertical": vertical, "title": "T"},
    )


def test_uploads_are_bounded_and_checked(client, signup):
    headers = signup("alice")
    assert upload(client, headers, "a.txt", b"x" * (settings.MAX_UPLOAD_BYTES + 1)).status_code == 413
    assert upload(client, headers, "a.txt", b"word " * 50_000).status_code == 413
    assert upload(client, headers, "a.exe", b"MZ" * 100).status_code == 415
    assert upload(client, headers, "a.pdf", b"<script>" * 100).status_code == 415
    assert upload(client, headers, "a.pdf", b"%PDF-1.7 broken" * 20).status_code == 415
    assert upload(client, headers, "a.txt", b"tiny").status_code == 422
    assert upload(client, headers, "a.txt", b"hello world " * 20, vertical="astrology").status_code == 400
    assert upload(client, headers, "a.txt", b"hello world " * 20).status_code == 200


def test_the_document_quota_is_enforced(client, signup, monkeypatch):
    headers = signup("alice")
    monkeypatch.setattr(settings, "MAX_DOCUMENTS_PER_USER", 1)
    assert upload(client, headers, "a.txt", b"hello world " * 20).status_code == 200
    assert upload(client, headers, "b.txt", b"hello world " * 20).status_code == 409


def test_a_dead_database_is_reported_and_does_not_stop_the_api(client, monkeypatch):
    class Dead:
        def __getattr__(self, _name):
            async def fail(*_args, **_kwargs):
                raise ServerSelectionTimeoutError("mongodb://user:hunter2@host")
            return fail

    from routers import auth, health
    from services import rate_limit

    async def dead_ping():
        raise ServerSelectionTimeoutError("mongodb://user:hunter2@host")

    monkeypatch.setattr(health, "ping", dead_ping)
    monkeypatch.setattr(auth, "users_col", Dead())
    monkeypatch.setattr(rate_limit, "rate_limits_col", Dead())
    monkeypatch.setattr(server, "ensure_indexes", dead_ping)
    with server_client() as fresh:  # starts up even though the database is down
        health_response, login_response = fresh.get("/api/health"), login(fresh)
    assert health_response.status_code == 503
    assert health_response.json()["database"] == "unreachable"
    assert login_response.status_code == 503
    assert "hunter2" not in health_response.text + login_response.text


def server_client():
    from fastapi.testclient import TestClient

    return TestClient(server.app)


def test_headers_and_cors(client):
    response = client.get("/api/health", headers={"Origin": "https://evil.example"})
    assert response.headers["X-Content-Type-Options"] == "nosniff"
    assert response.headers["Cache-Control"] == "no-store"
    assert "access-control-allow-origin" not in response.headers
