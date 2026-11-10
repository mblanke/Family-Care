"""Weather chip for the Today board — Open-Meteo (free, keyless), proxied and
cached server-side so a whole day of iPad refreshes is a handful of upstream
calls. Disabled unless WEATHER_LAT/WEATHER_LON are set."""
import time

import httpx
from fastapi import APIRouter, Depends, HTTPException

from app.config import get_settings
from app.deps import current_user

router = APIRouter(prefix="/api", tags=["weather"])

# WMO weather codes → plain words an elderly reader recognises at a glance.
_CODE_WORDS: list[tuple[range, str]] = [
    (range(0, 1), "Clear"),
    (range(1, 4), "Partly cloudy"),
    (range(45, 49), "Foggy"),
    (range(51, 58), "Drizzle"),
    (range(61, 68), "Rain"),
    (range(71, 78), "Snow"),
    (range(80, 83), "Showers"),
    (range(85, 87), "Snow showers"),
    (range(95, 100), "Thunderstorm"),
]

_cache: dict = {"at": 0.0, "data": None}
CACHE_SECONDS = 30 * 60


def _word(code: int) -> str:
    for rng, word in _CODE_WORDS:
        if code in rng:
            return word
    return "Cloudy"


def _fetch(lat: float, lon: float) -> dict:
    r = httpx.get(
        "https://api.open-meteo.com/v1/forecast",
        params={
            "latitude": lat,
            "longitude": lon,
            "current": "temperature_2m,weather_code",
            "daily": "temperature_2m_max,temperature_2m_min",
            "forecast_days": 1,
            "timezone": "auto",
        },
        timeout=8,
    )
    r.raise_for_status()
    j = r.json()
    return {
        "temp": round(j["current"]["temperature_2m"]),
        "condition": _word(int(j["current"]["weather_code"])),
        "high": round(j["daily"]["temperature_2m_max"][0]),
        "low": round(j["daily"]["temperature_2m_min"][0]),
    }


@router.get("/weather")
def weather(_=Depends(current_user)):
    s = get_settings()
    if not (s.weather_lat and s.weather_lon):
        raise HTTPException(404, "Weather is not configured")
    now = time.time()
    if _cache["data"] is None or now - _cache["at"] > CACHE_SECONDS:
        try:
            _cache["data"] = _fetch(s.weather_lat, s.weather_lon)
            _cache["at"] = now
        except Exception:
            if _cache["data"] is None:
                raise HTTPException(503, "Weather service unavailable")
            # keep serving the stale copy rather than erroring the board
    return _cache["data"]
