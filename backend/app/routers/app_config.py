from fastapi import APIRouter, Depends
from app.config import get_settings
from app.deps import current_user
from app.models.user import User

router = APIRouter(prefix="/api", tags=["config"])


@router.get("/config")
def app_config(_: User = Depends(current_user)):
    """One bootstrap call telling the client which optional features are live,
    so it can hide dead UI (voice mic, scan, push button) instead of probing
    endpoints or rendering controls that 503."""
    s = get_settings()
    llm = bool(s.llm_router_url)
    return {
        "voice_enabled": llm,
        "scan_enabled": llm,
        "push_enabled": s.push_enabled,
        "vapid_public_key": s.vapid_public_key,
        "weather_enabled": bool(s.weather_lat and s.weather_lon),
    }
