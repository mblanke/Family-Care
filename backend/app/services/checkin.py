from datetime import date
from sqlalchemy import select
from sqlalchemy.orm import Session
from app.models.checkin import DailyCheckin
from app.models.med_admin import MedAdministration
from app.models.bp_reading import BpReading


def checked_in(db: Session, *, on: date) -> bool:
    return db.scalar(select(DailyCheckin.id).where(DailyCheckin.on_day == on)) is not None


def check_in(db: Session, *, on: date, user_id: int) -> DailyCheckin:
    """Record today's "we're doing fine". Idempotent — one row per day."""
    existing = db.scalar(select(DailyCheckin).where(DailyCheckin.on_day == on))
    if existing is not None:
        return existing
    row = DailyCheckin(on_day=on, user_id=user_id)
    db.add(row)
    db.commit(); db.refresh(row)
    return row


def any_activity(db: Session, *, on: date) -> bool:
    """Any sign of life on the board today: an explicit check-in, a pillbox tap,
    or a BP reading. Used to suppress the care brain's no-activity alert."""
    if checked_in(db, on=on):
        return True
    if db.scalar(select(MedAdministration.id).where(MedAdministration.taken_on == on)) is not None:
        return True
    # taken_at >= <date> compares against that day's midnight in both Postgres and SQLite.
    return db.scalar(select(BpReading.id).where(BpReading.taken_at >= on).limit(1)) is not None
