import uuid
from datetime import UTC, datetime, timedelta

from fastapi import APIRouter, Depends, HTTPException, Request, status
from pymongo.errors import DuplicateKeyError

from config import settings
from db import users_col
from models.schemas import AuthResponse, LoginRequest, SignupRequest, UserOut
from services.auth_service import (
    create_access_token,
    get_current_user,
    hash_password_async,
    verify_password_async,
)
from services.rate_limit import client_ip, hit

router = APIRouter(prefix="/api/auth", tags=["auth"])

_WINDOW = 15 * 60


def _user_payload(user: dict) -> dict:
    return {
        "id": user["id"],
        "email": user["email"],
        "name": user["name"],
        "created_at": user["created_at"],
        "guest": bool(user.get("guest")),
    }


@router.post("/signup", response_model=AuthResponse)
async def signup(req: SignupRequest, request: Request):
    await hit("signup-ip", client_ip(request), limit=10, window_seconds=_WINDOW)
    user = {
        "id": str(uuid.uuid4()),
        "email": req.email.lower(),
        "name": req.name.strip(),
        "password_hash": await hash_password_async(req.password),
        "created_at": datetime.now(UTC).isoformat(),
    }
    taken = HTTPException(status_code=400, detail="Email already registered")
    if await users_col.find_one({"email": user["email"]}):
        raise taken
    try:
        await users_col.insert_one(user)
    except DuplicateKeyError:  # a second signup won the race
        raise taken from None
    token = create_access_token(user["id"], user["email"])
    return AuthResponse(access_token=token, user=_user_payload(user))


@router.post("/guest", response_model=AuthResponse)
async def guest(request: Request):
    """Open a temporary account. MongoDB deletes it, and all it holds, after GUEST_HOURS."""
    if not settings.GUEST_ACCESS:
        raise HTTPException(status_code=404, detail="Guest access is switched off")
    await hit("guest-ip", client_ip(request), limit=15, window_seconds=3600)
    now = datetime.now(UTC)
    user_id = str(uuid.uuid4())
    user = {
        "id": user_id,
        "email": f"guest-{user_id}",  # not an address, so nobody can sign in with it
        "name": "Guest",
        "password_hash": None,
        "guest": True,
        "created_at": now.isoformat(),
        "expires_at": now + timedelta(hours=settings.GUEST_HOURS),
    }
    await users_col.insert_one(user)
    return AuthResponse(
        access_token=create_access_token(user_id, user["email"]), user=_user_payload(user)
    )


@router.post("/login", response_model=AuthResponse)
async def login(req: LoginRequest, request: Request):
    email, ip = req.email.lower(), client_ip(request)
    # One guesser on one account, one guesser on many accounts, and many guessers
    # on one account. The last limit is high, so that locking someone else out of
    # their own account takes real effort.
    await hit("login-ip-account", f"{ip}|{email}", limit=10, window_seconds=_WINDOW)
    await hit("login-ip", ip, limit=50, window_seconds=_WINDOW)
    await hit("login-account", email, limit=100, window_seconds=_WINDOW)

    user = await users_col.find_one({"email": email})
    valid = await verify_password_async(req.password, user["password_hash"] if user else None)
    if not valid:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid email or password",
        )
    token = create_access_token(user["id"], user["email"])
    return AuthResponse(access_token=token, user=_user_payload(user))


@router.get("/me", response_model=UserOut)
async def me(current_user: dict = Depends(get_current_user)):
    return UserOut(**_user_payload(current_user))
