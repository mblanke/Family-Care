"""Web Push delivery + subscription bookkeeping.

Sending is isolated here so the dispatcher and the /api/push/test endpoint share one code
path, and so tests can mock a single seam (`pywebpush.webpush`)."""
import json
import logging
from datetime import datetime, UTC

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.config import get_settings
from app.models.push import PushSubscription
from app.models.user import User

log = logging.getLogger("familyhub.push")


def _now() -> datetime:
    return datetime.now(UTC).replace(tzinfo=None)


def register(
    db: Session, *, user_id: int, endpoint: str, p256dh: str, auth: str, user_agent: str | None
) -> PushSubscription:
    """Upsert by endpoint — re-subscribing the same device refreshes its keys, never dupes."""
    sub = db.scalar(select(PushSubscription).where(PushSubscription.endpoint == endpoint))
    if sub is None:
        sub = PushSubscription(user_id=user_id, endpoint=endpoint, p256dh=p256dh, auth=auth,
                               user_agent=user_agent)
        db.add(sub)
    else:
        sub.user_id = user_id
        sub.p256dh = p256dh
        sub.auth = auth
        sub.user_agent = user_agent
        sub.failure_count = 0
    db.commit(); db.refresh(sub)
    return sub


def unregister(db: Session, *, endpoint: str) -> bool:
    sub = db.scalar(select(PushSubscription).where(PushSubscription.endpoint == endpoint))
    if sub is None:
        return False
    db.delete(sub); db.commit()
    return True


def subscriptions_for(db: Session, *, roles: tuple[str, ...] | None = None) -> list[PushSubscription]:
    stmt = select(PushSubscription)
    if roles is not None:
        stmt = stmt.join(User, User.id == PushSubscription.user_id).where(User.role.in_(roles))
    return list(db.scalars(stmt))


def send_web_push(db: Session, sub: PushSubscription, payload: dict) -> bool:
    """Deliver one payload. Returns True on success. Prunes the subscription on 404/410
    (the browser dropped it) and counts other failures without raising."""
    from pywebpush import webpush, WebPushException
    s = get_settings()
    try:
        webpush(
            subscription_info={
                "endpoint": sub.endpoint,
                "keys": {"p256dh": sub.p256dh, "auth": sub.auth},
            },
            data=json.dumps(payload),
            vapid_private_key=s.vapid_private_key,
            vapid_claims={"sub": s.vapid_subject},
            timeout=10,
        )
        sub.last_success_at = _now()
        sub.failure_count = 0
        db.commit()
        return True
    except WebPushException as e:
        status = getattr(getattr(e, "response", None), "status_code", None)
        if status in (404, 410):
            log.info("pruning dead push subscription %s (%s)", sub.id, status)
            db.delete(sub); db.commit()
        else:
            sub.failure_count += 1
            db.commit()
            log.warning("web push to %s failed: %s", sub.id, e)
        return False


def broadcast(db: Session, *, payload: dict, roles: tuple[str, ...] | None = None) -> int:
    """Send one payload to every subscription (optionally filtered by user role).
    Returns the number of successful deliveries."""
    if not get_settings().push_enabled:
        return 0
    sent = 0
    for sub in subscriptions_for(db, roles=roles):
        if send_web_push(db, sub, payload):
            sent += 1
    return sent
