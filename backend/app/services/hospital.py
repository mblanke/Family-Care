"""Hospital stays, the per-person profile, and the summary shown to care staff.

Everything here records and reports facts as entered. Nothing is computed, suggested or
interpreted (project clinical rule)."""
from datetime import date, datetime, timedelta, UTC
from sqlalchemy import select
from sqlalchemy.orm import Session
from app.models.contact import Contact
from app.models.hospital_stay import HospitalStay
from app.models.person import Person
from app.services import bp, medications, notes

PROFILE_FIELDS = ("date_of_birth", "allergies", "conditions", "mobility_notes")
MAX_PROFILE_TEXT = 2000
MED_CHANGE_DAYS = 30
FALL_DAYS = 90
BP_READINGS = 5


class StayError(ValueError):
    """Raised when a stay or profile fails validation."""


def _text(v: str | None) -> str | None:
    s = (v or "").strip()
    return s or None


def _clean_stay(fields: dict) -> dict:
    out = dict(fields)
    out["hospital"] = (out.get("hospital") or "").strip()
    if not out["hospital"]:
        raise StayError("Hospital name is required.")
    for k in ("ward", "room", "ward_phone", "reason"):
        out[k] = _text(out.get(k))
    if out.get("discharged_on") and out["discharged_on"] < out["admitted_on"]:
        raise StayError("Discharge date cannot be before the admission date.")
    return out


def list_stays(db: Session, person_id: int) -> list[HospitalStay]:
    return list(db.scalars(
        select(HospitalStay).where(HospitalStay.person_id == person_id)
        .order_by(HospitalStay.admitted_on.desc(), HospitalStay.id.desc())))


def current_stay(db: Session, person_id: int) -> HospitalStay | None:
    return db.scalar(
        select(HospitalStay)
        .where(HospitalStay.person_id == person_id, HospitalStay.discharged_on.is_(None))
        .order_by(HospitalStay.admitted_on.desc(), HospitalStay.id.desc()))


def current_stays(db: Session) -> list[HospitalStay]:
    return list(db.scalars(
        select(HospitalStay).where(HospitalStay.discharged_on.is_(None))
        .order_by(HospitalStay.admitted_on.desc(), HospitalStay.id.desc())))


def _require_no_other_open_stay(db: Session, person_id: int, *, except_id: int | None = None) -> None:
    other = current_stay(db, person_id)
    if other is not None and other.id != except_id:
        raise StayError("This person already has an open hospital stay. Discharge it first.")


def create_stay(db: Session, *, person_id: int, created_by: int, **fields) -> HospitalStay:
    clean = _clean_stay(fields)
    if clean.get("discharged_on") is None:
        _require_no_other_open_stay(db, person_id)
    s = HospitalStay(person_id=person_id, created_by=created_by, **clean)
    db.add(s); db.commit(); db.refresh(s)
    return s


def update_stay(db: Session, stay_id: int, **fields) -> HospitalStay | None:
    s = db.get(HospitalStay, stay_id)
    if s is None:
        return None
    clean = _clean_stay(fields)
    if clean.get("discharged_on") is None:
        _require_no_other_open_stay(db, s.person_id, except_id=s.id)
    for k, v in clean.items():
        setattr(s, k, v)
    db.commit(); db.refresh(s)
    return s


def set_profile(db: Session, person_id: int, **fields) -> Person | None:
    p = db.get(Person, person_id)
    if p is None:
        return None
    for k in PROFILE_FIELDS:
        if k not in fields:
            continue
        v = fields[k]
        if k == "date_of_birth" and v is not None and v > datetime.now(UTC).date():
            raise StayError("Date of birth cannot be in the future.")
        if k != "date_of_birth":
            v = _text(v)
            if v and len(v) > MAX_PROFILE_TEXT:
                raise StayError(f"{k.replace('_', ' ').capitalize()} is too long (max {MAX_PROFILE_TEXT} characters).")
        setattr(p, k, v)
    db.commit(); db.refresh(p)
    return p


def _contacts_for(db: Session, person_id: int) -> list[Contact]:
    return list(db.scalars(
        select(Contact)
        .where((Contact.is_emergency.is_(True)) | (Contact.person_id == person_id))
        .order_by(Contact.is_emergency.desc(), Contact.sort_order, Contact.name)))


def summary(db: Session, person_id: int, *, local_now: datetime) -> dict | None:
    p = db.get(Person, person_id)
    if p is None:
        return None
    utc_now = datetime.now(UTC).replace(tzinfo=None)
    target = bp.get_target(db, person_id)
    readings = bp.list_readings(db, person_id)[:BP_READINGS]
    change_cut = utc_now - timedelta(days=MED_CHANGE_DAYS)
    return {
        "generated_at": local_now,
        "person": p,
        "current_stay": current_stay(db, person_id),
        "medications": [m for m in medications.list_regimen(db, person_id) if m.active],
        "medication_changes": [c for c in medications.history(db, person_id) if c.recorded_at >= change_cut],
        "bp_readings": [
            {"id": r.id, "systolic": r.systolic, "diastolic": r.diastolic, "pulse": r.pulse,
             "taken_at": r.taken_at, "note": r.note, "status": bp.status_for(r, target)}
            for r in readings
        ],
        "bp_target": target,
        "falls": notes.falls_since(db, person_id, since=utc_now - timedelta(days=FALL_DAYS)),
        "open_questions": notes.open_items(db, person_id, kind="question"),
        "contacts": _contacts_for(db, person_id),
    }


def days_in(stay: HospitalStay, today: date) -> int:
    """Day count for display ("day 3"): admission day is day 1."""
    return max((today - stay.admitted_on).days + 1, 1)
