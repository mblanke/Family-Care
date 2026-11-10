from sqlalchemy import select
from sqlalchemy.orm import Session
from app.models.medication import (
    Medication, MedicationChange, MED_SLOTS, SLOT_LABELS, parse_times, format_times,
)


def _qty(q: float) -> str:
    whole, half = int(q), q - int(q)
    s = ("" if whole == 0 and half else str(whole)) + ("½" if abs(half - 0.5) < 1e-6 else "")
    return s or str(q)

_SLOT_ORDER = {s: i for i, s in enumerate(MED_SLOTS)}


def list_regimen(db: Session, person_id: int) -> list[Medication]:
    rows = db.scalars(select(Medication).where(Medication.person_id == person_id)).all()
    return sorted(rows, key=lambda m: (not m.active, _SLOT_ORDER.get(m.slot, 9), m.name))


def history(db: Session, person_id: int) -> list[MedicationChange]:
    return list(db.scalars(
        select(MedicationChange).where(MedicationChange.person_id == person_id)
        .order_by(MedicationChange.recorded_at.desc(), MedicationChange.id.desc())))


def _log(db, *, person_id, medication_id, change_type, summary, reason, recorded_by, photo_path=None) -> MedicationChange:
    c = MedicationChange(
        person_id=person_id,
        medication_id=medication_id,
        change_type=change_type,
        summary=summary,
        reason=reason,
        recorded_by=recorded_by,
        photo_path=photo_path,
    )
    db.add(c)
    return c


def add_med(
    db: Session,
    *,
    person_id,
    name,
    dose,
    slot,
    recorded_by,
    times=None,
    purpose=None,
    prescriber=None,
    prn=False,
    reason=None,
    photo_path=None,
) -> Medication:
    schedule = times or {slot: 1.0}
    slots_str = format_times(schedule)
    primary = next(iter(parse_times(slots_str)), slot)  # first slot in canonical order
    m = Medication(
        person_id=person_id,
        name=name,
        dose=dose,
        slot=primary,
        slots=slots_str,
        purpose=purpose,
        prescriber=prescriber,
        prn=prn,
    )
    db.add(m)
    db.flush()
    _log(
        db,
        person_id=person_id,
        medication_id=m.id,
        change_type="added",
        summary=f"Started {name} {dose} ({primary})",
        reason=reason,
        recorded_by=recorded_by,
        photo_path=photo_path,
    )
    db.commit()
    db.refresh(m)
    return m


def change_dose(
    db: Session, *, medication_id, new_dose, recorded_by, reason=None, photo_path=None
) -> Medication | None:
    m = db.get(Medication, medication_id)
    if m is None:
        return None
    old = m.dose
    m.dose = new_dose
    _log(
        db,
        person_id=m.person_id,
        medication_id=m.id,
        change_type="dose_changed",
        summary=f"{m.name} dose changed from {old} to {new_dose}",
        reason=reason,
        recorded_by=recorded_by,
        photo_path=photo_path,
    )
    db.commit()
    db.refresh(m)
    return m


def stop_med(
    db: Session, *, medication_id, recorded_by, reason=None
) -> Medication | None:
    m = db.get(Medication, medication_id)
    if m is None:
        return None
    m.active = False
    _log(
        db,
        person_id=m.person_id,
        medication_id=m.id,
        change_type="stopped",
        summary=f"Stopped {m.name}",
        reason=reason,
        recorded_by=recorded_by,
    )
    db.commit()
    db.refresh(m)
    return m


def set_times(
    db: Session, *, medication_id, times, recorded_by
) -> Medication | None:
    """Set how many of a med are taken at each time of day. `times` is a mapping of
    slot key -> quantity; invalid slots and non-positive quantities are dropped and
    the result is stored in canonical order."""
    m = db.get(Medication, medication_id)
    if m is None:
        return None
    m.slots = format_times(times)
    kept = parse_times(m.slots)
    if kept:
        m.slot = next(iter(kept))  # first slot in canonical order
    labels = ", ".join(f"{SLOT_LABELS[s]} {_qty(q)}" for s, q in kept.items()) or "none"
    _log(
        db,
        person_id=m.person_id,
        medication_id=m.id,
        change_type="note",
        summary=f"Updated schedule for {m.name}: {labels}",
        reason=None,
        recorded_by=recorded_by,
    )
    db.commit()
    db.refresh(m)
    return m


def resume(db: Session, *, medication_id, recorded_by) -> Medication | None:
    """Re-activate a stopped medication."""
    m = db.get(Medication, medication_id)
    if m is None:
        return None
    m.active = True
    _log(
        db,
        person_id=m.person_id,
        medication_id=m.id,
        change_type="note",
        summary=f"Resumed {m.name}",
        reason=None,
        recorded_by=recorded_by,
    )
    db.commit()
    db.refresh(m)
    return m


def add_note(
    db: Session, *, person_id, summary, recorded_by, medication_id=None
) -> MedicationChange:
    c = _log(
        db,
        person_id=person_id,
        medication_id=medication_id,
        change_type="note",
        summary=summary,
        reason=None,
        recorded_by=recorded_by,
    )
    db.commit()
    db.refresh(c)
    return c
