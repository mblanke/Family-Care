from collections import defaultdict
from datetime import date, timedelta
from sqlalchemy import select
from sqlalchemy.orm import Session
from app.models.med_admin import MedAdministration
from app.models.medication import Medication, MED_SLOTS


def due_slots(db: Session, *, person_id: int) -> list[str]:
    """Slots (in canonical MED_SLOTS order) that have at least one active, scheduled med.

    PRN ("as needed") meds are excluded — they aren't on a fixed time, so the pillbox
    never nags about them. Reuses Medication.times (parsed from the `slots` column)."""
    meds = db.scalars(
        select(Medication).where(
            Medication.person_id == person_id,
            Medication.active.is_(True),
            Medication.prn.is_(False),
        )
    )
    scheduled: set[str] = set()
    for m in meds:
        scheduled.update(m.times.keys())
    return [s for s in MED_SLOTS if s in scheduled]


def taken_slots(db: Session, *, person_id: int, on: date) -> set[str]:
    """Slots already marked taken for this person on the given calendar day."""
    rows = db.scalars(
        select(MedAdministration.slot).where(
            MedAdministration.person_id == person_id,
            MedAdministration.taken_on == on,
        )
    )
    return set(rows)


def mark_slot_taken(
    db: Session,
    *,
    person_id: int,
    slot: str,
    on: date,
    recorded_by: int,
    source: str = "tap",
) -> MedAdministration:
    """Record a pillbox slot as taken. Idempotent: the same (person, slot, day) returns the
    existing row instead of inserting a duplicate, so "I took my morning pills" said twice
    (voice + tap, or two taps) stays a single fact."""
    if slot not in MED_SLOTS:
        raise ValueError(f"slot must be one of: {', '.join(MED_SLOTS)}")
    existing = db.scalar(
        select(MedAdministration).where(
            MedAdministration.person_id == person_id,
            MedAdministration.slot == slot,
            MedAdministration.taken_on == on,
        )
    )
    if existing is not None:
        return existing
    row = MedAdministration(
        person_id=person_id, slot=slot, taken_on=on, recorded_by=recorded_by, source=source
    )
    db.add(row)
    db.commit(); db.refresh(row)
    return row


def unmark_slot(db: Session, *, person_id: int, slot: str, on: date) -> bool:
    """Undo a "taken" mark (tapped by mistake). Returns True if a row was removed."""
    row = db.scalar(
        select(MedAdministration).where(
            MedAdministration.person_id == person_id,
            MedAdministration.slot == slot,
            MedAdministration.taken_on == on,
        )
    )
    if row is None:
        return False
    db.delete(row); db.commit()
    return True


def slot_status(db: Session, *, person_id: int, on: date) -> list[dict]:
    """Per-slot {slot, due, taken} for a person's day — drives the pillbox tap affordance
    and the care brain's "meds not yet taken" nudge."""
    taken = taken_slots(db, person_id=person_id, on=on)
    return [{"slot": s, "due": True, "taken": s in taken} for s in due_slots(db, person_id=person_id)]


def adherence_summary(db: Session, *, person_id: int, end: date, days: int) -> list[dict]:
    """Per-day {on, due, taken} for the `days` days ending at `end` (inclusive, oldest first).

    Due slots come from the CURRENT regimen (regimen history isn't versioned), so
    long lookbacks drift after a med change — fine for the 7–30 day strips this
    feeds. PRN meds are excluded via due_slots. Taken counts only slots that are
    currently due, so a day can never exceed 100%."""
    due = due_slots(db, person_id=person_id)
    due_set = set(due)
    start = end - timedelta(days=days - 1)
    rows = db.execute(
        select(MedAdministration.taken_on, MedAdministration.slot).where(
            MedAdministration.person_id == person_id,
            MedAdministration.taken_on >= start,
            MedAdministration.taken_on <= end,
        )
    ).all()
    taken_by_day: dict[date, set[str]] = defaultdict(set)
    for taken_on, slot in rows:
        if slot in due_set:
            taken_by_day[taken_on].add(slot)
    return [
        {"on": start + timedelta(days=i), "due": len(due), "taken": len(taken_by_day[start + timedelta(days=i)])}
        for i in range(days)
    ]
