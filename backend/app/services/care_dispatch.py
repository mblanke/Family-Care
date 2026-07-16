"""Run the care brain and push any nudge we haven't already sent.

The ledger (`nudge_sends`, keyed by Nudge.key) is what makes the scheduler safe to run on
a short interval: each nudge is delivered once over its lifetime, no matter how many ticks
see it. Keys are day/event-scoped, so they retire on their own."""
import logging
from datetime import date, datetime

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.config import get_settings
from app.models.push import NudgeSend
from app.services import care_brain, push

log = logging.getLogger("familyhub.care")

# Who gets reminders. Everyone with the app installed — the parents and the caregiver.
PUSH_ROLES = ("admin", "family", "parent")


def _already_sent(db: Session, key: str) -> bool:
    return db.scalar(select(NudgeSend.id).where(NudgeSend.nudge_key == key)) is not None


def dispatch(db: Session, *, now: datetime, today: date) -> dict:
    """Evaluate + deliver. Returns a small summary for logging/the manual-run endpoint."""
    s = get_settings()
    nudges = care_brain.evaluate(db, now=now, today=today, bp_stale_days=s.bp_stale_days,
                                 checkin_cutoff_hour=s.checkin_cutoff_hour)
    fresh = [n for n in nudges if not _already_sent(db, n.key)]

    deliveries = 0
    for n in fresh:
        payload = {
            "title": n.title,
            "body": n.body,
            "url": n.deep_link or "/",
            "tag": n.kind,  # same-tag notifications replace each other on the device
        }
        deliveries += push.broadcast(db, payload=payload, roles=PUSH_ROLES)
        # Record the key whether or not anyone was subscribed, so we don't re-fire it.
        # (push.broadcast no-ops cleanly when push is disabled / no subscriptions.)
        db.add(NudgeSend(nudge_key=n.key, kind=n.kind, channel="push"))
        db.commit()

    summary = {"nudges": len(nudges), "new": len(fresh), "deliveries": deliveries}
    return summary
