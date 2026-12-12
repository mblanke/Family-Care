from datetime import datetime, timedelta, date
from sqlalchemy import select
from sqlalchemy.orm import Session
from app.config import get_settings, require_admin_password
from app.db import SessionLocal
from app.models.appointment import Appointment
from app.models.birthday import Birthday
from app.models.bill import Bill
from app.models.contact import Contact
from app.models.med_pickup import MedPickup
from app.models.user import User
from app.services import auth, people, appointments, birthdays, contacts as contacts_svc, bills, med_pickups

_PEOPLE = [("Werner", "dad", "#1f6feb", 0), ("Lise", "mom", "#a855f7", 1)]

_BIRTHDAYS = [
    ("Werner Blanke",     4,  3, 1936),
    ("Lise Blanke",       2,  8, 1941),
    ("Eric Blanke",      11, 24, 1964),
    ("Jill Blanke",       7, 10, 1962),
    ("Sara Blanke",       8, 18, 1994),
    ("Laura Blanke",      7,  9, 1997),
    ("Ann Hédou",        11, 10, 1963),
    ("Emilie Hédou",      3, 20, 1990),
    ("Kélanie Hédou",    12, 15, 1993),
    ("Heidi Manimanakis", 4, 14, 1971),
    ("Mike Manimanakis",  8, 17, 1966),
    ("Ellia Manimanakis", 3, 30, 2003),
    ("Lionel Manimanakis",9, 29, 2005),
]

_CONTACTS = [
    # (name, role, phone, is_emergency, notes)
    ("Noriko (in-home foot care)",                         "other",      "613-204-3212", False, None),
    ("Pharmacy - Browns Independent Grocer (Stittsville)", "pharmacist", "613-831-9277", False, None),
    ("Dr. Ron Hall (Family Doctor)",                       "doctor",     "343-598-6938", False, "ronlhalloffice@gmail.com"),
    ("Ambulance",                                          "paramedics", "911",          True,  None),
]

_BILLS = [
    # (name, cadence, due_day_start, holder, month, due_day_end)
    ("CAA",          "annual",  1,  None,   10, None),
    ("Canada Life",  "annual",  1,  "Eric", 10, None),
    ("Canada Life",  "annual",  1,  "Dad",  10, None),
    ("Bell Canada",  "monthly", 16, None,  None, None),
    ("Enercare",     "monthly", 11, None,  None, None),
    ("Enbridge",     "monthly", 15, None,  None, 19),
    ("Hydro",        "monthly", 20, None,  None, 23),
    ("Mastercard",   "monthly",  3, None,  None, None),
]


def seed(db: Session) -> None:
    s = get_settings()

    # --- Admin user ---
    if db.scalar(select(User).where(User.username == s.admin_username)) is None:
        require_admin_password(s)
        auth.create_user(db, username=s.admin_username, password=s.admin_password,
                         display_name="Admin", role="admin")

    # --- People (always idempotent per-slug) ---
    for name, slug, color, order in _PEOPLE:
        if people.get_person_by_slug(db, slug) is None:
            people.create_person(db, name=name, slug=slug, color=color, sort_order=order)

    admin = db.scalar(select(User).where(User.username == s.admin_username))

    # --- Birthdays ---
    if db.scalar(select(Birthday)) is None:
        for name, month, day, year in _BIRTHDAYS:
            birthdays.add(db, name=name, month=month, day=day, year=year)

    # --- Contacts ---
    if db.scalar(select(Contact)) is None:
        for i, (name, role, phone, is_emergency, notes) in enumerate(_CONTACTS):
            contacts_svc.create(db, name=name, role=role, phone=phone, notes=notes,
                                is_emergency=is_emergency, sort_order=i)

    # --- Appointments ---
    if db.scalar(select(Appointment)) is None and admin:
        year = date.today().year
        # Hearing test (Lise + Warner) — June 8, 1pm, needs a ride
        appointments.create(
            db,
            title="Hearing test",
            start=datetime(year, 6, 8, 13, 0),
            for_both=True,
            needs_ride=True,
            recurrence="none",
            created_by=admin.id,
        )
        # Noriko in-home foot care — both, monthly on the 30th at 2pm, $70 each
        appointments.create(
            db,
            title="Noriko in-home foot care",
            start=datetime(year, 6, 30, 14, 0),
            for_both=True,
            needs_ride=False,
            notes="$70 each",
            recurrence="monthly",
            recur_day=30,
            created_by=admin.id,
        )

    # --- Bills ---
    if db.scalar(select(Bill)) is None:
        for name, cadence, due_day_start, holder, month, due_day_end in _BILLS:
            bills.create(db, name=name, cadence=cadence, due_day_start=due_day_start,
                         holder=holder, month=month, due_day_end=due_day_end)

    # --- Med pickups ---
    if db.scalar(select(MedPickup)) is None:
        near_date = date.today() + timedelta(days=2)
        for slug, cadence in (("mom", "monthly"), ("dad", "biweekly")):
            person = people.get_person_by_slug(db, slug)
            if person is not None:
                med_pickups.upsert(db, person_id=person.id, cadence=cadence,
                                   next_pickup=near_date)


if __name__ == "__main__":
    db = SessionLocal()
    try:
        seed(db)
        print("Seeded.")
    finally:
        db.close()
