import asyncio
from datetime import UTC, datetime, timedelta

import bcrypt
import jwt
from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer

from config import settings
from db import users_col

bearer = HTTPBearer(auto_error=False)

# bcrypt reads only the first 72 bytes. Signup rejects longer passwords; checking
# truncates, because accounts made before that rule were hashed that way.
MAX_PASSWORD_BYTES = 72

# Compared against when the email is unknown, so that a failed login takes the
# same time whether or not the account exists.
_DUMMY_HASH = bcrypt.hashpw(b"no-such-account", bcrypt.gensalt()).decode()


def hash_password(password: str) -> str:
    return bcrypt.hashpw(password.encode(), bcrypt.gensalt()).decode()


def verify_password(plain: str, hashed: str | None) -> bool:
    matches = bcrypt.checkpw(
        plain.encode()[:MAX_PASSWORD_BYTES], (hashed or _DUMMY_HASH).encode()
    )
    return matches and hashed is not None


# bcrypt is deliberately slow, so it runs off the event loop.
async def hash_password_async(password: str) -> str:
    return await asyncio.to_thread(hash_password, password)


async def verify_password_async(plain: str, hashed: str | None) -> bool:
    return await asyncio.to_thread(verify_password, plain, hashed)


def create_access_token(user_id: str, email: str) -> str:
    now = datetime.now(UTC)
    payload = {
        "sub": user_id,
        "email": email,
        "iat": now,
        "exp": now + timedelta(minutes=settings.JWT_EXPIRES_MINUTES),
    }
    return jwt.encode(payload, settings.JWT_SECRET, algorithm=settings.JWT_ALGORITHM)


def expiry(user: dict) -> dict:
    """Return the field that makes MongoDB delete a guest's data; empty for real accounts."""
    return {"expires_at": user["expires_at"]} if user.get("guest") else {}


async def get_current_user(
    creds: HTTPAuthorizationCredentials | None = Depends(bearer),
) -> dict:
    unauthorized = HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED,
        detail="Could not validate credentials",
        headers={"WWW-Authenticate": "Bearer"},
    )
    if creds is None:
        raise unauthorized
    try:
        payload = jwt.decode(
            creds.credentials,
            settings.JWT_SECRET,
            algorithms=[settings.JWT_ALGORITHM],
            options={"require": ["sub", "exp"]},
        )
    except jwt.InvalidTokenError:
        raise unauthorized from None

    user = await users_col.find_one({"id": payload["sub"]})
    if user is None:
        raise unauthorized
    return user
