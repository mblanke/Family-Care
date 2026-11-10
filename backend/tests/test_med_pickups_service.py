from datetime import date
from app.services import med_pickups as mp, people


def test_upsert_creates_then_updates(db):
    p = people.create_person(db, name="Lise", slug="mom", color="#a855f7")
    mp.upsert(db, person_id=p.id, cadence="monthly", next_pickup=date(2026, 7, 1))
    mp.upsert(db, person_id=p.id, cadence="biweekly", next_pickup=date(2026, 7, 5))
    row = mp.get_for_person(db, p.id)
    assert row.cadence == "biweekly" and row.next_pickup == date(2026, 7, 5)
    assert len(mp.list_all(db)) == 1     # single schedule per person


def test_mark_picked_up_rolls(db):
    p = people.create_person(db, name="Werner", slug="dad", color="#1f6feb")
    mp.upsert(db, person_id=p.id, cadence="biweekly", next_pickup=date(2026, 6, 24))
    assert mp.mark_picked_up(db, p.id).next_pickup == date(2026, 7, 8)   # +14
    mp.upsert(db, person_id=p.id, cadence="monthly", next_pickup=date(2026, 1, 31))
    assert mp.mark_picked_up(db, p.id).next_pickup == date(2026, 2, 28)  # +1 month, clamped


def test_due_soon(db):
    p = people.create_person(db, name="Lise", slug="mom", color="#a855f7")
    mp.upsert(db, person_id=p.id, cadence="monthly", next_pickup=date(2026, 6, 26))
    assert [d["person_name"] for d in mp.due_soon(db, today=date(2026, 6, 24), within_days=3)] == ["Lise"]
    assert mp.due_soon(db, today=date(2026, 6, 1), within_days=3) == []
