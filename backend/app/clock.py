"""Local wall-clock helpers.

The DB stores naive-UTC timestamps; the app reasons about "today" in the family's timezone
(app_timezone). These mirror the private helpers in routers/today.py so the care brain,
scheduler, and med-admin endpoints all agree on what day it is."""
from datetime import date, datetime, UTC
from zoneinfo import ZoneInfo
from app.config import get_settings


def local_now() -> datetime:
    return datetime.now(UTC).astimezone(ZoneInfo(get_settings().app_timezone)).replace(tzinfo=None)


def local_today() -> date:
    return datetime.now(UTC).astimezone(ZoneInfo(get_settings().app_timezone)).date()
