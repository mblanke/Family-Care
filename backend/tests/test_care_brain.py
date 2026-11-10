from datetime import date, datetime, timedelta
from app.services import (
    care_brain, medications as meds, med_admin, appointments, bp, bills,
    med_pickups, notes, auth, people,
)

# A fixed "now": June 26 2026, 7:30 PM local — past every slot's ready hour.
NOW = datetime(2026, 6, 26, 19, 30)
TODAY = NOW.date()


def _admin(db):
    return auth.create_user(db, username="a", password="p", display_name="A", role="admin")


def _kinds(nudges):
    return [n.kind for n in nudges]


def test_untaken_pills_become_a_nudge_after_their_time(db):
    u = _admin(db)
    p = people.create_person(db, name="Dad", slug="dad", color="#1f6feb")
    meds.add_med(db, person_id=p.id, name="Amlodipine", dose="10 mg", slot="morning",
                 recorded_by=u.id, times={"morning": 1.0})
    nudges = care_brain.evaluate(db, now=NOW, today=TODAY)
    assert "meds_due" in _kinds(nudges)


def test_taken_pills_do_not_nudge(db):
    u = _admin(db)
    p = people.create_person(db, name="Dad", slug="dad", color="#1f6feb")
    meds.add_med(db, person_id=p.id, name="Amlodipine", dose="10 mg", slot="morning",
                 recorded_by=u.id, times={"morning": 1.0})
    med_admin.mark_slot_taken(db, person_id=p.id, slot="morning", on=TODAY, recorded_by=u.id)
    assert "meds_due" not in _kinds(care_brain.evaluate(db, now=NOW, today=TODAY))


def test_bedtime_pills_do_not_nudge_in_the_morning(db):
    u = _admin(db)
    p = people.create_person(db, name="Dad", slug="dad", color="#1f6feb")
    meds.add_med(db, person_id=p.id, name="Statin", dose="20 mg", slot="bedtime",
                 recorded_by=u.id, times={"bedtime": 1.0})
    morning = datetime(2026, 6, 26, 8, 0)  # before the 21:00 ready hour
    assert "meds_due" not in _kinds(care_brain.evaluate(db, now=morning, today=morning.date()))


def test_ride_tomorrow_nudge(db):
    u = _admin(db)
    appointments.create(db, title="Cardiology", start=datetime(2026, 6, 27, 14, 0),
                        needs_ride=True, created_by=u.id)
    nudges = care_brain.evaluate(db, now=NOW, today=TODAY)
    assert "ride_tomorrow" in _kinds(nudges)


def test_bp_out_of_range_and_stale(db):
    u = _admin(db)
    p = people.create_person(db, name="Mom", slug="mom", color="#a855f7")
    bp.set_target(db, person_id=p.id, sys_low=110, sys_high=130, dia_low=70, dia_high=85,
                  doctor_label="Stage 1")
    # an old, high reading -> both out-of-range AND stale
    bp.log_reading(db, person_id=p.id, systolic=160, diastolic=95, recorded_by=u.id,
                   taken_at=NOW - timedelta(days=5))
    kinds = _kinds(care_brain.evaluate(db, now=NOW, today=TODAY, bp_stale_days=3))
    assert "bp_out_of_range" in kinds and "bp_stale" in kinds


def test_no_bp_target_means_no_bp_nudges(db):
    u = _admin(db)
    p = people.create_person(db, name="Mom", slug="mom", color="#a855f7")
    bp.log_reading(db, person_id=p.id, systolic=160, diastolic=95, recorded_by=u.id,
                   taken_at=NOW - timedelta(days=10))
    kinds = _kinds(care_brain.evaluate(db, now=NOW, today=TODAY))
    assert "bp_out_of_range" not in kinds and "bp_stale" not in kinds


def test_bill_and_pickup_and_notes(db):
    u = _admin(db)
    p = people.create_person(db, name="Dad", slug="dad", color="#1f6feb")
    bills.create(db, name="Hydro", due_day_start=28)
    med_pickups.upsert(db, person_id=p.id, cadence="monthly", next_pickup=TODAY + timedelta(days=1))
    notes.create(db, person_id=p.id, author_id=u.id, body="Watch his left foot")
    kinds = _kinds(care_brain.evaluate(db, now=NOW, today=TODAY))
    assert {"bill_due", "pickup_due", "note_unack"} <= set(kinds)


def test_nudges_sorted_by_priority(db):
    u = _admin(db)
    p = people.create_person(db, name="Dad", slug="dad", color="#1f6feb")
    bills.create(db, name="Hydro", due_day_start=28)          # priority 4
    meds.add_med(db, person_id=p.id, name="Amlodipine", dose="10 mg", slot="morning",
                 recorded_by=u.id, times={"morning": 1.0})     # priority 1
    # checkin_cutoff_hour=0 keeps this test about med/bill ordering; the
    # no-activity nudge has its own suite (test_checkin.py).
    nudges = care_brain.evaluate(db, now=NOW, today=TODAY, checkin_cutoff_hour=0)
    priorities = [n.priority for n in nudges]
    assert priorities == sorted(priorities)
    assert nudges[0].kind == "meds_due"


def test_empty_when_nothing_pending(db):
    assert care_brain.evaluate(db, now=NOW, today=TODAY, checkin_cutoff_hour=0) == []
