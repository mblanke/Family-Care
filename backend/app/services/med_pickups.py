import calendar
from datetime import date, timedelta
from sqlalchemy import select
from sqlalchemy.orm import Session
from app.models.med_pickup import MedPickup
from app.models.person import Person


def get_for_person(db: Session, person_id: int) -> MedPickup | None:
    return db.scalar(select(MedPickup).where(MedPickup.person_id == person_id))


def list_all(db: Session) -> list[MedPickup]:
    return list(db.scalars(select(MedPickup)))


def upsert(db: Session, *, person_id: int, cadence: str, next_pickup: date) -> MedPickup:
    row = get_for_person(db, person_id)
    if row is None:
        row = MedPickup(person_id=person_id, cadence=cadence, next_pickup=next_pickup)
        db.add(row)
    else:
        row.cadence = cadence
        row.next_pickup = next_pickup
    db.commit(); db.refresh(row)
    return row


def _advance(d: date, cadence: str) -> date:
    if cadence == "weekly":
        return d + timedelta(days=7)
    if cadence == "biweekly":
        return d + timedelta(days=14)
    ny, nm = (d.year + 1, 1) if d.month == 12 else (d.year, d.month + 1)
    return date(ny, nm, min(d.day, calendar.monthrange(ny, nm)[1]))


def mark_picked_up(db: Session, person_id: int) -> MedPickup | None:
    row = get_for_person(db, person_id)
    if row is None:
        return None
    row.next_pickup = _advance(row.next_pickup, row.cadence)
    db.commit(); db.refresh(row)
    return row


def due_soon(db: Session, *, today: date, within_days: int = 3) -> list[dict]:
    out = []
    for row in db.execute(
        select(MedPickup, Person).join(Person, Person.id == MedPickup.person_id)
        .where(MedPickup.active.is_(True))
    ).all():
        m, p = row
        if 0 <= (m.next_pickup - today).days <= within_days:
            out.append({"person_id": p.id, "person_name": p.name, "next_pickup": m.next_pickup})
    out.sort(key=lambda d: d["next_pickup"])
    return out
