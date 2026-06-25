from app.services import medications as svc, people, auth


def _seed(db):
    p = people.create_person(db, name="Dad", slug="dad", color="#1f6feb")
    admin = auth.create_user(db, username="admin", password="pw", display_name="Admin", role="admin")
    return p, admin


def test_add_med_seeds_one_at_its_slot(db):
    p, admin = _seed(db)
    m = svc.add_med(db, person_id=p.id, name="Metformin", dose="500mg", slot="morning", recorded_by=admin.id)
    assert m.times == {"morning": 1.0}


def test_set_times_quantities_in_canonical_order(db):
    p, admin = _seed(db)
    m = svc.add_med(db, person_id=p.id, name="Apixaban", dose="5mg", slot="morning", recorded_by=admin.id)
    out = svc.set_times(db, medication_id=m.id, times={"bedtime": 1, "morning": 1}, recorded_by=admin.id)
    assert list(out.times.items()) == [("morning", 1.0), ("bedtime", 1.0)]  # morning + bedtime
    assert out.slot == "morning"


def test_set_times_supports_half_and_drops_zero_and_invalid(db):
    p, admin = _seed(db)
    m = svc.add_med(db, person_id=p.id, name="Allopurinol", dose="300mg", slot="morning", recorded_by=admin.id)
    out = svc.set_times(db, medication_id=m.id, times={"morning": 0.5, "noon": 0, "bogus": 2}, recorded_by=admin.id)
    assert out.times == {"morning": 0.5}


def test_set_times_missing_returns_none(db):
    _, admin = _seed(db)
    assert svc.set_times(db, medication_id=999, times={"noon": 1}, recorded_by=admin.id) is None


def test_resume_reactivates_a_stopped_med(db):
    p, admin = _seed(db)
    m = svc.add_med(db, person_id=p.id, name="X", dose="1", slot="morning", recorded_by=admin.id)
    svc.stop_med(db, medication_id=m.id, recorded_by=admin.id)
    assert svc.resume(db, medication_id=m.id, recorded_by=admin.id).active is True
