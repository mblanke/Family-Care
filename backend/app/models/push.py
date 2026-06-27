from datetime import datetime, UTC
from sqlalchemy import ForeignKey
from sqlalchemy.orm import Mapped, mapped_column
from app.db import Base


def _now() -> datetime:
    return datetime.now(UTC).replace(tzinfo=None)


class PushSubscription(Base):
    """A browser Web Push subscription (one per installed PWA / device per user).

    endpoint+keys come straight from the browser's PushManager.subscribe(). We prune a row
    when the push service replies 404/410 (subscription gone) — see services/push.py."""
    __tablename__ = "push_subscriptions"
    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id"), nullable=False, index=True)
    endpoint: Mapped[str] = mapped_column(unique=True, nullable=False)
    p256dh: Mapped[str] = mapped_column(nullable=False)  # client public key
    auth: Mapped[str] = mapped_column(nullable=False)     # client auth secret
    user_agent: Mapped[str | None] = mapped_column(nullable=True)
    created_at: Mapped[datetime] = mapped_column(default=_now, nullable=False)
    last_success_at: Mapped[datetime | None] = mapped_column(nullable=True)
    failure_count: Mapped[int] = mapped_column(default=0, nullable=False)


class NudgeSend(Base):
    """Ledger of nudges already pushed, keyed by the care brain's stable Nudge.key.

    This is the dedupe primitive: the dispatcher inserts a row the first time it pushes a
    key and skips it forever after, so a reminder fires once — not every scheduler tick."""
    __tablename__ = "nudge_sends"
    id: Mapped[int] = mapped_column(primary_key=True)
    nudge_key: Mapped[str] = mapped_column(unique=True, nullable=False)
    kind: Mapped[str] = mapped_column(nullable=False)
    sent_at: Mapped[datetime] = mapped_column(default=_now, nullable=False)
    channel: Mapped[str] = mapped_column(default="push", nullable=False)
