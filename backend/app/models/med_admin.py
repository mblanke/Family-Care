from datetime import datetime, date, UTC
from sqlalchemy import ForeignKey, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column
from app.db import Base

# Where a "taken" record came from. Mirrors the medication-photo source idea: we keep
# provenance so the change is auditable, the same way medication_changes records recorded_by.
ADMIN_SOURCES = ("tap", "voice", "mcp")


def _now() -> datetime:
    return datetime.now(UTC).replace(tzinfo=None)


class MedAdministration(Base):
    """One pillbox slot marked taken for a person on a given day.

    Grain is (person, slot, day) — NOT per-medication — because the pillbox is filled by
    time-of-day and a parent says "I took my morning pills", acknowledging the whole slot.
    The UNIQUE constraint makes `mark_slot_taken` idempotent: saying it twice is one row.
    """

    __tablename__ = "med_administrations"
    __table_args__ = (
        UniqueConstraint("person_id", "slot", "taken_on", name="uq_med_admin_person_slot_day"),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    person_id: Mapped[int] = mapped_column(ForeignKey("people.id"), nullable=False, index=True)
    slot: Mapped[str] = mapped_column(nullable=False)  # one of MED_SLOTS
    taken_on: Mapped[date] = mapped_column(nullable=False)  # local calendar day the slot belongs to
    taken_at: Mapped[datetime] = mapped_column(default=_now, nullable=False)  # UTC wall-clock of the tap
    recorded_by: Mapped[int] = mapped_column(ForeignKey("users.id"), nullable=False)
    source: Mapped[str] = mapped_column(default="tap", nullable=False)
