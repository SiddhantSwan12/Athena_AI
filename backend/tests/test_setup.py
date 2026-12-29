"""A badly configured server must start, say what is wrong, and refuse everything else.

Each case runs in its own process, because the settings are read on import. This is
the failure that once took the live site down: the database address had stopped
existing, the import crashed, and every route answered with the host's opaque 500.
"""
import json
import os
import subprocess
import sys
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import pytest

BACKEND = Path(__file__).parent.parent
GOOD = {
    "MONGO_URL": "mongodb://127.0.0.1:1",
    "DB_NAME": "athena_setup_test",
    "JWT_SECRET": "a-secret-value-that-must-never-be-shown",
}
SCRIPT = """
import json, jwt
import db, server
from fastapi.testclient import TestClient

forged = jwt.encode({"sub": "someone", "exp": 9999999999}, "x" * 32, algorithm="HS256")
with TestClient(server.app, raise_server_exceptions=False, root_path="/_/backend") as c:
    calls = {
        "root": c.get("/"),
        "health": c.get("/api/health"),
        "login": c.post("/api/auth/login", json={"email": "a@example.com", "password": "x"}),
        "forged": c.get("/api/conversations", headers={"Authorization": f"Bearer {forged}"}),
        "demo": c.post("/api/demo/search", json={"question": "How many hours should adults sleep?"}),
    }
print("RESULT" + json.dumps({k: [r.status_code, r.json()] for k, r in calls.items()}))
"""


def run(**settings) -> dict:
    # An empty value beats a developer's .env file, which must not reach this test.
    env = {**os.environ, **{name: "" for name in GOOD}, **settings, "PYTHONDONTWRITEBYTECODE": "1"}
    done = subprocess.run(  # noqa: S603 - runs this file's own script
        [sys.executable, "-c", SCRIPT], cwd=BACKEND, env=env, capture_output=True, text=True, timeout=90
    )
    assert done.returncode == 0, done.stderr[-2000:]
    output = done.stdout + done.stderr
    assert GOOD["JWT_SECRET"] not in output
    return json.loads(done.stdout.split("RESULT")[1])


CASES = {
    "nothing set": {},
    "no secret": {**GOOD, "JWT_SECRET": ""},
    "not an address": {**GOOD, "MONGO_URL": "cluster.example.net"},
    "bad port": {**GOOD, "MONGO_URL": "mongodb://host:notaport"},
    "bad name": {**GOOD, "DB_NAME": "bad name.with $"},
    "unreachable": GOOD,
}


@pytest.fixture(scope="module")
def results():
    """Start all cases at once: each spends its time waiting, not computing."""
    with ThreadPoolExecutor(3) as pool:
        futures = {name: pool.submit(run, **settings) for name, settings in CASES.items()}
        return {name: future.result() for name, future in futures.items()}


@pytest.mark.parametrize(
    ("case", "missing"),
    [
        ("nothing set", ["MONGO_URL", "DB_NAME", "JWT_SECRET"]),
        ("no secret", ["JWT_SECRET"]),
        ("not an address", ["MONGO_URL"]),
        ("bad port", ["MONGO_URL"]),
        ("bad name", ["DB_NAME"]),
    ],
)
def test_bad_settings_are_named_and_block_the_api(results, case, missing):
    result = results[case]
    assert result["root"][0] == 200
    status, health = result["health"]
    assert (status, health["problem"], health["missing_settings"]) == (503, "not_configured", missing)
    assert result["login"][0] == result["forged"][0] == 503
    assert result["demo"][0] == 200


def test_an_unreachable_database_leaves_the_rest_running(results):
    result = results["unreachable"]
    status, health = result["health"]
    assert (status, health["status"], health["problem"]) == (503, "degraded", "no_response")
    assert health["missing_settings"] == []
    assert result["login"][0] == 503
    assert "database is unavailable" in result["login"][1]["detail"]
    assert result["forged"][0] == 401
    assert result["demo"][1]["passages"]


def test_a_vanished_atlas_address_is_recognised():
    from pymongo.errors import ConfigurationError, OperationFailure, ServerSelectionTimeoutError

    from db import explain

    assert explain(ConfigurationError("The DNS query name does not exist")) == "address_not_found"
    assert explain(OperationFailure("bad auth")) == "login_rejected"
    assert explain(ServerSelectionTimeoutError("timed out")) == "no_response"
