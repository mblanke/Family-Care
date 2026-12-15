import calendar
from dataclasses import dataclass
from datetime import date, datetime, time
from sqlalchemy import select
from sqlalchemy.orm import Session
from app.models.appointment import Appointment, AppointmentSkip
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

def expand_occurrences(a: Appointment, window_start: datetime, window_end: datetime,
                       skip: frozenset[date] = frozenset()) -> list[Occurrence]:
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
        if cur.date() not in skip:
            out.append(occ(cur))
        n += 1; cur = _add_months(a.start, n)
    return out

def list_between(db: Session, start: datetime, end: datetime, *, include_canceled=False) -> list[Occurrence]:
    stmt = select(Appointment)
    if not include_canceled:
        stmt = stmt.where(Appointment.canceled.is_(False))
    rows = db.scalars(stmt).all()
    skips: dict[int, set[date]] = {}
    for appt_id, on in db.execute(select(AppointmentSkip.appointment_id, AppointmentSkip.on_date)):
        skips.setdefault(appt_id, set()).add(on)
    out: list[Occurrence] = []
    for a in rows:
        out.extend(expand_occurrences(a, start, end, frozenset(skips.get(a.id, ()))))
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


class NotAnOccurrence(LookupError):
    pass


def _series_on(db: Session, appt_id: int, on: date) -> Appointment:
    """The monthly series that really has an occurrence on `on` (and hasn't skipped it)."""
    a = db.get(Appointment, appt_id)
    if a is None or a.canceled or a.recurrence != "monthly":
        raise NotAnOccurrence("not a repeating appointment")
    skipped = db.scalar(select(AppointmentSkip.id).where(
        AppointmentSkip.appointment_id == appt_id, AppointmentSkip.on_date == on))
    if skipped or not expand_occurrences(a, datetime.combine(on, time.min), datetime.combine(on, time.max)):
        raise NotAnOccurrence("the series has no repeat on that date")
    return a


def skip_occurrence(db: Session, appt_id: int, on: date) -> None:
    """Cancel just one date of a monthly series; the other months stay."""
    _series_on(db, appt_id, on)
    db.add(AppointmentSkip(appointment_id=appt_id, on_date=on)); db.commit()


def edit_occurrence(db: Session, appt_id: int, on: date, *, created_by: int, **fields) -> Appointment:
    """Change just one date of a monthly series: that date leaves the series and becomes its own
    one-off appointment with the new details. One commit, so it can't half-happen."""
    a = _series_on(db, appt_id, on)
    fields.update(recurrence="none", recur_day=None)
    one = Appointment(created_by=created_by, driver_user_id=a.driver_user_id, **fields)
    db.add(AppointmentSkip(appointment_id=appt_id, on_date=on))
    db.add(one); db.commit(); db.refresh(one)
    return one
