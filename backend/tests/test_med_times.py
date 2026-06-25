from app.services import medications as svc, people, auth


def _seed(db):
    p = people.create_person(db, name="Dad", slug="dad", color="#1f6feb")
    admin = auth.create_user(db, username="admin", password="pw", display_name="Admin", role="admin")
    return p, admin


def test_add_med_sets_slots(db):
    p, admin = _seed(db)
    m = svc.add_med(db, person_id=p.id, name="Metformin", dose="500mg", slot="morning", recorded_by=admin.id)
    assert m.slots == "morning"


def test_set_times_multi_in_canonical_order(db):
    p, admin = _seed(db)
    m = svc.add_med(db, person_id=p.id, name="Metformin", dose="500mg", slot="morning", recorded_by=admin.id)
    out = svc.set_times(db, medication_id=m.id, slots=["evening", "morning"], recorded_by=admin.id)
    assert out.slots == "morning,evening"   # canonical MED_SLOTS order, not input order
    assert out.slot == "morning"            # primary slot = first chosen


def test_set_times_drops_invalid_and_duplicates(db):
    p, admin = _seed(db)
    m = svc.add_med(db, person_id=p.id, name="X", dose="1", slot="morning", recorded_by=admin.id)
    out = svc.set_times(db, medication_id=m.id, slots=["noon", "noon", "bogus"], recorded_by=admin.id)
    assert out.slots == "noon"


def test_set_times_missing_returns_none(db):
    _, admin = _seed(db)
    assert svc.set_times(db, medication_id=999, slots=["noon"], recorded_by=admin.id) is None


def test_resume_reactivates_a_stopped_med(db):
    p, admin = _seed(db)
    m = svc.add_med(db, person_id=p.id, name="X", dose="1", slot="morning", recorded_by=admin.id)
    svc.stop_med(db, medication_id=m.id, recorded_by=admin.id)
    assert svc.resume(db, medication_id=m.id, recorded_by=admin.id).active is True
