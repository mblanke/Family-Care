"""Web Push delivery + subscription bookkeeping.

Sending is isolated here so the dispatcher and the /api/push/test endpoint share one code
path, and so tests can mock a single seam (`pywebpush.webpush`)."""
import hmac
import json
import logging
from datetime import datetime, UTC
from urllib.parse import urlparse

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.config import get_settings
from app.models.push import PushSubscription
from app.models.user import User

log = logging.getLogger("familyhub.push")

# SSRF guard: `endpoint` is a URL the browser hands us and the scheduler later POSTs to on a
# timer. Without this, an authenticated client (or XSS in the PWA) could register an endpoint
# pointing at an internal address and turn the server into an SSRF probe. Accept only real Web
# Push provider hosts over https. Allowlisting public providers also rules out loopback/RFC1918
# hosts (none of these resolve privately), so no per-request DNS check is needed.
_PUSH_HOST_SUFFIXES = (
    "fcm.googleapis.com",                 # Chrome / Android (FCM)
    "android.googleapis.com",             # legacy GCM/FCM
    "updates.push.services.mozilla.com",  # Firefox
    "push.services.mozilla.com",
    "notify.windows.com",                 # Edge / Windows (*.notify.windows.com)
    "web.push.apple.com",                 # Safari / iOS — the iPads
    "push.apple.com",
)


class InvalidEndpoint(ValueError):
    pass


class EndpointTaken(ValueError):
    pass


def validate_endpoint(endpoint: str) -> None:
    """Raise InvalidEndpoint unless `endpoint` is https on a known Web Push provider host."""
    u = urlparse(endpoint or "")
    if u.scheme != "https":
        raise InvalidEndpoint("push endpoint must use https")
    host = (u.hostname or "").lower().rstrip(".")
    if not host or not any(host == s or host.endswith("." + s) for s in _PUSH_HOST_SUFFIXES):
        raise InvalidEndpoint(f"push endpoint host not allowed: {host or '(none)'}")


def _now() -> datetime:
    return datetime.now(UTC).replace(tzinfo=None)


def register(
    db: Session, *, user_id: int, endpoint: str, p256dh: str, auth: str, user_agent: str | None
) -> PushSubscription:
    """Upsert by endpoint — re-subscribing the same device refreshes its keys, never dupes."""
    validate_endpoint(endpoint)  # reject SSRF-y endpoints before they ever reach the DB
    sub = db.scalar(select(PushSubscription).where(PushSubscription.endpoint == endpoint))
    if sub is None:
        sub = PushSubscription(user_id=user_id, endpoint=endpoint, p256dh=p256dh, auth=auth,
                               user_agent=user_agent)
        db.add(sub)
    else:
        # Owner check: another user may take over an endpoint only from the same browser, which
        # presents the same keys (a shared iPad). Knowing someone's endpoint URL alone is not enough.
        if sub.user_id != user_id and not (
            hmac.compare_digest(sub.p256dh, p256dh) and hmac.compare_digest(sub.auth, auth)
        ):
            raise EndpointTaken("push endpoint belongs to another account")
        sub.user_id = user_id
        sub.p256dh = p256dh
        sub.auth = auth
        sub.user_agent = user_agent
        sub.failure_count = 0
    db.commit(); db.refresh(sub)
    return sub


def unregister(db: Session, *, user_id: int, endpoint: str) -> bool:
    """Delete only the caller's own subscription; someone else's endpoint is left alone."""
    sub = db.scalar(select(PushSubscription).where(
        PushSubscription.endpoint == endpoint, PushSubscription.user_id == user_id))
    if sub is None:
        return False
    db.delete(sub); db.commit()
    return True


def subscriptions_for(db: Session, *, roles: tuple[str, ...] | None = None) -> list[PushSubscription]:
    # Deactivated accounts keep their rows (reactivation) but must not get household alerts.
    stmt = (select(PushSubscription).join(User, User.id == PushSubscription.user_id)
            .where(User.is_active.is_(True)))
    if roles is not None:
        stmt = stmt.where(User.role.in_(roles))
    return list(db.scalars(stmt))


def send_web_push(db: Session, sub: PushSubscription, payload: dict) -> bool:
    """Deliver one payload. Returns True on success. Prunes the subscription on 404/410
    (the browser dropped it) and counts other failures without raising."""
    from pywebpush import webpush, WebPushException
    s = get_settings()
    try:
        validate_endpoint(sub.endpoint)  # re-check at send time (allowlist may have shrunk)
    except InvalidEndpoint:
        log.warning("refusing to send to disallowed endpoint on sub %s", sub.id)
        return False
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
