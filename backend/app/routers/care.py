from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session
from app.clock import local_now, local_today
from app.config import get_settings
from app.db import get_db
from app.deps import current_user, require_role
from app.models.user import User
from app.schemas.care import CareFeedOut
from app.services import care_brain, care_dispatch

router = APIRouter(prefix="/api/care", tags=["care"])
_admin = require_role("admin")


@router.get("/feed", response_model=CareFeedOut)
def feed(db: Session = Depends(get_db), _: User = Depends(current_user)):
    """What needs attention right now — the on-screen, always-available version of the
    same nudges the scheduler pushes. Works even when notifications are off (degraded mode)."""
    now = local_now()
    s = get_settings()
    nudges = care_brain.evaluate(db, now=now, today=now.date(),
                                 bp_stale_days=getattr(s, "bp_stale_days", 3),
                                 checkin_cutoff_hour=getattr(s, "checkin_cutoff_hour", 12))
    return CareFeedOut(nudges=[n.to_dict() for n in nudges])


@router.post("/run")
def run(db: Session = Depends(get_db), _: User = Depends(_admin)):
    """Manually fire a care tick (evaluate + push new nudges). Admin-only. Doubles as the
    external-cron entry point if the scheduler is ever moved out of the api process."""
    now = local_now()
    return care_dispatch.dispatch(db, now=now, today=now.date())
