from datetime import date
from app.services import med_admin as svc, medications as meds, auth, people


def _setup(db):
    u = auth.create_user(db, username="a", password="p", display_name="A", role="admin")
    p = people.create_person(db, name="Dad", slug="dad", color="#1f6feb")
    return u, p


def test_due_slots_from_active_scheduled_meds(db):
    u, p = _setup(db)
    meds.add_med(db, person_id=p.id, name="Amlodipine", dose="10 mg", slot="morning",
                 recorded_by=u.id, times={"morning": 1.0, "bedtime": 1.0})
    meds.add_med(db, person_id=p.id, name="Metformin", dose="500 mg", slot="noon",
                 recorded_by=u.id, times={"noon": 1.0})
    # canonical MED_SLOTS order, no duplicates
    assert svc.due_slots(db, person_id=p.id) == ["morning", "noon", "bedtime"]


def test_prn_and_stopped_meds_excluded_from_due(db):
    u, p = _setup(db)
    meds.add_med(db, person_id=p.id, name="Tylenol", dose="500 mg", slot="morning",
                 recorded_by=u.id, prn=True)
    m = meds.add_med(db, person_id=p.id, name="Old", dose="1", slot="evening", recorded_by=u.id)
    meds.stop_med(db, medication_id=m.id, recorded_by=u.id)
    assert svc.due_slots(db, person_id=p.id) == []


def test_mark_slot_taken_is_idempotent(db):
    u, p = _setup(db)
    on = date(2026, 6, 26)
    a = svc.mark_slot_taken(db, person_id=p.id, slot="morning", on=on, recorded_by=u.id)
    b = svc.mark_slot_taken(db, person_id=p.id, slot="morning", on=on, recorded_by=u.id, source="voice")
    assert a.id == b.id  # same fact, one row
    assert svc.taken_slots(db, person_id=p.id, on=on) == {"morning"}


def test_taken_slots_are_scoped_to_the_day(db):
    u, p = _setup(db)
    svc.mark_slot_taken(db, person_id=p.id, slot="morning", on=date(2026, 6, 26), recorded_by=u.id)
    assert svc.taken_slots(db, person_id=p.id, on=date(2026, 6, 27)) == set()


def test_unmark_removes_the_row(db):
    u, p = _setup(db)
    on = date(2026, 6, 26)
    svc.mark_slot_taken(db, person_id=p.id, slot="bedtime", on=on, recorded_by=u.id)
    assert svc.unmark_slot(db, person_id=p.id, slot="bedtime", on=on) is True
    assert svc.unmark_slot(db, person_id=p.id, slot="bedtime", on=on) is False  # already gone
    assert svc.taken_slots(db, person_id=p.id, on=on) == set()


def test_slot_status_marks_taken(db):
    u, p = _setup(db)
    on = date(2026, 6, 26)
    meds.add_med(db, person_id=p.id, name="Amlodipine", dose="10 mg", slot="morning",
                 recorded_by=u.id, times={"morning": 1.0, "evening": 1.0})
    svc.mark_slot_taken(db, person_id=p.id, slot="morning", on=on, recorded_by=u.id)
    status = {s["slot"]: s["taken"] for s in svc.slot_status(db, person_id=p.id, on=on)}
    assert status == {"morning": True, "evening": False}


def test_invalid_slot_rejected(db):
    u, p = _setup(db)
    try:
        svc.mark_slot_taken(db, person_id=p.id, slot="elevenses", on=date(2026, 6, 26), recorded_by=u.id)
        assert False, "expected ValueError"
    except ValueError:
        pass
