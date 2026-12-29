import logging
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from pymongo.errors import PyMongoError

from config import settings
from db import ensure_indexes, explain, setup_problems
from routers import auth as auth_router
from routers import chat as chat_router
from routers import conversations as conversations_router
from routers import demo as demo_router
from routers import health as health_router
from routers import ingest as ingest_router
from routers import speech as speech_router

logging.basicConfig(level=logging.INFO)
logger = logging.getLogger(__name__)


@asynccontextmanager
async def lifespan(_: FastAPI):
    if setup_problems:
        logger.error("Set these before the API can be used: %s", ", ".join(setup_problems))
        yield
        return
    if len(settings.JWT_SECRET.encode()) < 32:
        logger.warning("JWT_SECRET is shorter than 32 bytes; generate a longer random value")
    # An unreachable database must not take the whole function down: on a
    # serverless host that turns every route, health checks included, into an
    # opaque 500. Start anyway, and let /api/health and the 503s below say why.
    try:
        await ensure_indexes()
    except PyMongoError as exc:
        logger.error(
            "MongoDB is unreachable (%s, %s). Check that the cluster is not paused, that this "
            "host is on its network access list, and that MONGO_URL is right.",
            explain(exc),
            type(exc).__name__,
        )
    yield


app = FastAPI(title="Athena.ai API", version=health_router.VERSION, lifespan=lifespan)

app.add_middleware(
    CORSMiddleware,
    allow_origins=[o.strip() for o in settings.CORS_ORIGINS.split(",") if o.strip()],
    allow_credentials=False,  # the API reads a bearer token, never a cookie
    allow_methods=["GET", "POST", "DELETE"],
    allow_headers=["Authorization", "Content-Type"],
)


# These work without a database, so they stay up when the rest cannot.
_ALWAYS_AVAILABLE = ("/api/health", "/api/demo")


@app.middleware("http")
async def security_headers(request: Request, call_next):
    # The route path, without the prefix that Vercel mounts this service under.
    path = request.scope["path"].removeprefix(request.scope.get("root_path", ""))
    is_api = path.startswith("/api/")
    if setup_problems and is_api and not path.startswith(_ALWAYS_AVAILABLE):
        # Also keeps an empty JWT_SECRET from ever signing or accepting a token.
        response = JSONResponse(
            status_code=503, content={"detail": "This server is not fully set up yet."}
        )
    else:
        response = await call_next(request)
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["Referrer-Policy"] = "no-referrer"
    if is_api:
        response.headers["Cache-Control"] = "no-store"
    return response


@app.exception_handler(PyMongoError)
async def database_unavailable(_: Request, exc: PyMongoError):
    logger.error("Database error: %s", type(exc).__name__)
    return JSONResponse(
        status_code=503,
        content={"detail": "The database is unavailable right now. Please try again shortly."},
    )


app.include_router(health_router.router)
app.include_router(demo_router.router)
app.include_router(auth_router.router)
app.include_router(chat_router.router)
app.include_router(ingest_router.router)
app.include_router(conversations_router.router)
app.include_router(speech_router.router)


@app.get("/")
async def root() -> dict:
    return {"name": "Athena.ai API", "docs": "/docs"}
