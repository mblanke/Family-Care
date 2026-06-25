from datetime import datetime, date, UTC
from sqlalchemy import ForeignKey
from sqlalchemy.orm import Mapped, mapped_column
from app.db import Base

MED_SLOTS = ("morning", "noon", "evening", "bedtime")
# Friendly meal-time labels for the pillbox grid (keys match MED_SLOTS).
SLOT_LABELS = {"morning": "Breakfast", "noon": "Lunch", "evening": "Dinner", "bedtime": "Nighttime"}
CHANGE_TYPES = ("added", "stopped", "dose_changed", "note")


def _now() -> datetime:
    return datetime.now(UTC).replace(tzinfo=None)


def parse_times(raw: str | None) -> dict[str, float]:
    """Read the `slots` column into {slot: quantity}. Stored as JSON
    ('{"morning":0.5}'); also tolerates the legacy bare/comma format
    ('morning' or 'morning,evening') as quantity 1.0 each."""
    s = (raw or "").strip()
    if not s:
        return {}
    if s.startswith("{"):
        import json
        try:
            data = json.loads(s)
        except ValueError:
            return {}
        out: dict[str, float] = {}
        for k, v in data.items():
            if k in MED_SLOTS:
                try:
                    q = float(v)
                except (TypeError, ValueError):
                    continue
                if q > 0:
                    out[k] = q
        return {k: out[k] for k in MED_SLOTS if k in out}
    return {k: 1.0 for k in MED_SLOTS if k in s.split(",")}


def format_times(times: dict[str, float]) -> str:
    """Serialize {slot: quantity} to the `slots` column (canonical order, qty > 0)."""
    import json
    clean = {k: float(times[k]) for k in MED_SLOTS if times.get(k, 0) and float(times[k]) > 0}
    return json.dumps(clean)


class Medication(Base):
    __tablename__ = "medications"
    id: Mapped[int] = mapped_column(primary_key=True)
    person_id: Mapped[int] = mapped_column(
        ForeignKey("people.id"), nullable=False, index=True
    )
    name: Mapped[str] = mapped_column(nullable=False)
    dose: Mapped[str] = mapped_column(nullable=False)  # human text; app never computes
    purpose: Mapped[str | None] = mapped_column(nullable=True)
    slot: Mapped[str] = mapped_column(default="morning", nullable=False)  # primary slot (first of `slots`)
    slots: Mapped[str] = mapped_column(default="morning", nullable=False)  # comma-separated times taken
    prescriber: Mapped[str | None] = mapped_column(nullable=True)
    prn: Mapped[bool] = mapped_column(default=False, nullable=False)
    active: Mapped[bool] = mapped_column(default=True, nullable=False)
    pack_pickup: Mapped[date | None] = mapped_column(nullable=True)

    @property
    def times(self) -> dict[str, float]:
        """The schedule as {slot: quantity}, parsed from the stored `slots` string."""
        return parse_times(self.slots)


class MedicationChange(Base):
    __tablename__ = "medication_changes"
    id: Mapped[int] = mapped_column(primary_key=True)
    person_id: Mapped[int] = mapped_column(
        ForeignKey("people.id"), nullable=False, index=True
    )
    medication_id: Mapped[int | None] = mapped_column(
        ForeignKey("medications.id"), nullable=True
    )
    change_type: Mapped[str] = mapped_column(nullable=False)
    summary: Mapped[str] = mapped_column(nullable=False)
    reason: Mapped[str | None] = mapped_column(nullable=True)
    recorded_by: Mapped[int] = mapped_column(
        ForeignKey("users.id"), nullable=False
    )
    recorded_at: Mapped[datetime] = mapped_column(default=_now, nullable=False)
    photo_path: Mapped[str | None] = mapped_column(nullable=True)
