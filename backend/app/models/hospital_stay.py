from datetime import date, datetime, UTC
from sqlalchemy import ForeignKey, Text
from sqlalchemy.orm import Mapped, mapped_column
from app.db import Base


def _now() -> datetime:
    return datetime.now(UTC).replace(tzinfo=None)


class HospitalStay(Base):
    """One admission. `discharged_on` NULL means the person is in hospital now."""
    __tablename__ = "hospital_stays"
    id: Mapped[int] = mapped_column(primary_key=True)
    person_id: Mapped[int] = mapped_column(ForeignKey("people.id"), nullable=False, index=True)
    hospital: Mapped[str] = mapped_column(nullable=False)
    ward: Mapped[str | None] = mapped_column(nullable=True)
    room: Mapped[str | None] = mapped_column(nullable=True)
    ward_phone: Mapped[str | None] = mapped_column(nullable=True)
    reason: Mapped[str | None] = mapped_column(Text, nullable=True)
    admitted_on: Mapped[date] = mapped_column(nullable=False)
    discharged_on: Mapped[date | None] = mapped_column(nullable=True)
    created_by: Mapped[int] = mapped_column(ForeignKey("users.id"), nullable=False)
    created_at: Mapped[datetime] = mapped_column(default=_now, nullable=False)
