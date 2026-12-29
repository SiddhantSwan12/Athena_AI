from fastapi import APIRouter, Depends

from services.rate_limit import per_user
from services.speech import create_realtime_token

router = APIRouter(prefix="/api/speech", tags=["speech"])
_speech_user = per_user("speech", limit=20, guest_limit=5)


@router.post("/realtime-token")
async def realtime_token(current_user: dict = Depends(_speech_user)) -> dict:
    token = await create_realtime_token()
    return {"token": token, "expires_in": 900}
