from datetime import datetime, date, UTC
from sqlalchemy import ForeignKey, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column
from app.db import Base


def _now() -> datetime:
    return datetime.now(UTC).replace(tzinfo=None)


class DailyCheckin(Base):
    """One "we're doing fine" per household per day.

    Household-level (not per person) because the board is shared: any sign of
    life — the check-in button, a pillbox tap, a BP log — quiets the care
    brain's no-activity alert. The UNIQUE day makes the button idempotent.
    """

    __tablename__ = "daily_checkins"
    __table_args__ = (UniqueConstraint("on_day", name="uq_checkin_day"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    on_day: Mapped[date] = mapped_column(nullable=False)  # local calendar day
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id"), nullable=False)
    created_at: Mapped[datetime] = mapped_column(default=_now, nullable=False)
