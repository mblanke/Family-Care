import calendar
from dataclasses import dataclass
from datetime import datetime
from sqlalchemy import select
from sqlalchemy.orm import Session
from app.models.appointment import Appointment
from app.models.user import User

@dataclass
class Occurrence:
    appointment_id: int
    title: str
    start: datetime
    end: datetime | None
    location: str | None
    person_id: int | None
    for_both: bool
    needs_ride: bool
    notes: str | None
    driver_user_id: int | None = None
    driver_name: str | None = None  # resolved in list_between (needs the session)
    recurrence: str = "none"        # lets clients edit the series without silently ending it
    recur_day: int | None = None
    series_start: datetime | None = None  # first occurrence; send back on edit so the series keeps its anchor

def create(db: Session, *, title, start, end=None, location=None, person_id=None,
           for_both=False, needs_ride=False, notes=None, recurrence="none",
           recur_day=None, created_by) -> Appointment:
    a = Appointment(title=title, start=start, end=end, location=location, person_id=person_id,
                    for_both=for_both, needs_ride=needs_ride, notes=notes, recurrence=recurrence,
                    recur_day=recur_day, created_by=created_by)
    db.add(a); db.commit(); db.refresh(a)
    return a

def get(db: Session, appt_id: int) -> Appointment | None:
    return db.get(Appointment, appt_id)

def update(db: Session, appt_id: int, **fields) -> Appointment | None:
    a = db.get(Appointment, appt_id)
    if a is None:
        return None
    for k, v in fields.items():
        setattr(a, k, v)
    db.commit(); db.refresh(a)
    return a

def cancel(db: Session, appt_id: int) -> bool:
    a = db.get(Appointment, appt_id)
    if a is None:
        return False
    a.canceled = True; db.commit()
    return True

def _add_months(d: datetime, months: int) -> datetime:
    m = d.month - 1 + months
    year = d.year + m // 12
    month = m % 12 + 1
    # Clamp: a series on the 31st lands on the 30th/28th in shorter months.
    return d.replace(year=year, month=month, day=min(d.day, calendar.monthrange(year, month)[1]))

def expand_occurrences(a: Appointment, window_start: datetime, window_end: datetime) -> list[Occurrence]:
    def occ(start: datetime) -> Occurrence:
        return Occurrence(a.id, a.title, start, a.end, a.location, a.person_id,
                          a.for_both, a.needs_ride, a.notes, a.driver_user_id,
                          recurrence=a.recurrence or "none", recur_day=a.recur_day,
                          series_start=a.start)
    if a.recurrence == "none":
        return [occ(a.start)] if window_start <= a.start <= window_end else []
    out: list[Occurrence] = []
    # Count months from the series start so a clamped Feb 28 doesn't drag later months to the 28th.
    n = max(0, (window_start.year - a.start.year) * 12 + window_start.month - a.start.month - 1)
    cur = _add_months(a.start, n)
    while cur < window_start:
        n += 1; cur = _add_months(a.start, n)
    while cur <= window_end:
        out.append(occ(cur))
        n += 1; cur = _add_months(a.start, n)
    return out

def list_between(db: Session, start: datetime, end: datetime, *, include_canceled=False) -> list[Occurrence]:
    stmt = select(Appointment)
    if not include_canceled:
        stmt = stmt.where(Appointment.canceled.is_(False))
    rows = db.scalars(stmt).all()
    out: list[Occurrence] = []
    for a in rows:
        out.extend(expand_occurrences(a, start, end))
    # Resolve claimed drivers to display names ("Ann is driving") in one lookup.
    driver_ids = {o.driver_user_id for o in out if o.driver_user_id is not None}
    if driver_ids:
        names = dict(db.execute(
            select(User.id, User.display_name).where(User.id.in_(driver_ids))
        ).all())
        for o in out:
            if o.driver_user_id is not None:
                o.driver_name = names.get(o.driver_user_id)
    out.sort(key=lambda o: o.start)
    return out


def set_driver(db: Session, appt_id: int, *, driver_user_id: int | None) -> Appointment | None:
    """Claim ("I'll drive") or release a ride. Null clears the claim."""
    a = db.get(Appointment, appt_id)
    if a is None:
        return None
    a.driver_user_id = driver_user_id
    db.commit(); db.refresh(a)
    return a
