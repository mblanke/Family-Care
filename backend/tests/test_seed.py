from sqlalchemy import select

from app import seed
from app.models.bill import Bill
from app.models.med_pickup import MedPickup
from app.models.user import User
from app.services import birthdays as birthdays_svc, people


def test_seed_people(db, monkeypatch):
    monkeypatch.setenv("ADMIN_USERNAME", "boss")
    monkeypatch.setenv("ADMIN_PASSWORD", "pw")
    from app.config import get_settings
    get_settings.cache_clear()
    seed.seed(db)
    persons = people.list_people(db)
    assert len(persons) == 2
    assert {p.slug for p in persons} == {"dad", "mom"}
    names = {p.name for p in persons}
    assert "Werner" in names
    assert "Lise" in names


def test_seed_birthdays(db, monkeypatch):
    monkeypatch.setenv("ADMIN_USERNAME", "boss")
    monkeypatch.setenv("ADMIN_PASSWORD", "pw")
    from app.config import get_settings
    get_settings.cache_clear()
    seed.seed(db)
    all_bdays = birthdays_svc.list_all(db)
    assert len(all_bdays) == 13
    lise = next((b for b in all_bdays if b.name == "Lise Blanke"), None)
    assert lise is not None
    assert lise.month == 2
    assert lise.day == 8


def test_seed_bills(db, monkeypatch):
    monkeypatch.setenv("ADMIN_USERNAME", "boss")
    monkeypatch.setenv("ADMIN_PASSWORD", "pw")
    from app.config import get_settings
    get_settings.cache_clear()
    seed.seed(db)
    all_bills = list(db.scalars(select(Bill)))
    names = [b.name for b in all_bills]
    assert "Hydro" in names
    hydro = next(b for b in all_bills if b.name == "Hydro")
    assert hydro.due_day_start == 20
    assert hydro.due_day_end == 23


def test_seed_med_pickups(db, monkeypatch):
    monkeypatch.setenv("ADMIN_USERNAME", "boss")
    monkeypatch.setenv("ADMIN_PASSWORD", "pw")
    from app.config import get_settings
    get_settings.cache_clear()
    seed.seed(db)
    all_pickups = list(db.scalars(select(MedPickup)))
    assert len(all_pickups) == 2
    cadences = {p.cadence for p in all_pickups}
    assert "monthly" in cadences
    assert "biweekly" in cadences

    lise = people.get_person_by_slug(db, "mom")
    werner = people.get_person_by_slug(db, "dad")
    assert lise is not None and werner is not None

    lise_pickup = next((p for p in all_pickups if p.person_id == lise.id), None)
    werner_pickup = next((p for p in all_pickups if p.person_id == werner.id), None)
    assert lise_pickup is not None and lise_pickup.cadence == "monthly"
    assert werner_pickup is not None and werner_pickup.cadence == "biweekly"


def test_seed_is_idempotent(db, monkeypatch):
    monkeypatch.setenv("ADMIN_USERNAME", "boss")
    monkeypatch.setenv("ADMIN_PASSWORD", "pw")
    from app.config import get_settings
    get_settings.cache_clear()
    seed.seed(db)
    seed.seed(db)   # twice → no duplicates
    assert len(people.list_people(db)) == 2
    assert db.scalar(select(User).where(User.username == "boss")) is not None
    assert {p.slug for p in people.list_people(db)} == {"dad", "mom"}
    assert len(birthdays_svc.list_all(db)) == 13
    assert len(list(db.scalars(select(Bill)))) == 8
    assert len(list(db.scalars(select(MedPickup)))) == 2


def test_seed_refuses_default_admin_password(db, monkeypatch):
    import pytest
    monkeypatch.setenv("ADMIN_PASSWORD", "")
    from app.config import get_settings
    get_settings.cache_clear()
    with pytest.raises(RuntimeError):
        seed.seed(db)
    get_settings.cache_clear()
