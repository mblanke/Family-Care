import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool
from app.db import Base, get_db
from app.main import app as _app
from app.services import auth
import app.models  # noqa: F401


@pytest.fixture()
def env():
    engine = create_engine(
        "sqlite+pysqlite:///:memory:",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
    )
    Base.metadata.create_all(engine)
    TS = sessionmaker(bind=engine)
    db = TS()
    auth.create_user(db, username="admin", password="pw", display_name="Admin", role="admin")
    auth.create_user(db, username="fam", password="pw", display_name="Fam", role="family")
    auth.create_user(db, username="mom", password="pw", display_name="Mom", role="parent")
    db.close()

    def override():
        s = TS()
        try:
            yield s
        finally:
            s.close()

    _app.dependency_overrides[get_db] = override
    yield TestClient(_app)
    _app.dependency_overrides.clear()


def _login(c, u): c.post("/api/auth/login", json={"username": u, "password": "pw"})


def test_family_can_create_parent_cannot(env):
    _login(env, "fam")
    r = env.post("/api/appointments", json={"title": "Physio", "start": "2026-07-03T10:00:00",
                 "needs_ride": True})
    assert r.status_code == 200
    _login(env, "mom")
    assert env.post("/api/appointments", json={"title": "x", "start": "2026-07-03T10:00:00"}).status_code == 403


def test_list_returns_occurrences(env):
    _login(env, "admin")
    env.post("/api/appointments", json={"title": "Bank", "start": "2026-07-05T10:00:00",
             "location": "Bank", "recurrence": "monthly", "recur_day": 5})
    r = env.get("/api/appointments", params={"start": "2026-07-01T00:00:00", "end": "2026-09-30T00:00:00"})
    assert [o["start"][:7] for o in r.json()] == ["2026-07", "2026-08", "2026-09"]


def test_occurrences_carry_series_recurrence(env):
    _login(env, "admin")
    env.post("/api/appointments", json={"title": "Bank", "start": "2026-07-05T10:00:00",
             "recurrence": "monthly", "recur_day": 5})
    env.post("/api/appointments", json={"title": "Dentist", "start": "2026-07-09T10:00:00"})
    r = env.get("/api/appointments", params={"start": "2026-07-01T00:00:00", "end": "2026-07-31T00:00:00"})
    by_title = {o["title"]: o for o in r.json()}
    assert by_title["Bank"]["recurrence"] == "monthly" and by_title["Bank"]["recur_day"] == 5
    assert by_title["Dentist"]["recurrence"] == "none"
    r = env.get("/api/appointments", params={"start": "2026-09-01T00:00:00", "end": "2026-09-30T00:00:00"})
    assert r.json()[0]["series_start"].startswith("2026-07-05")


def test_rejects_unknown_recurrence(env):
    _login(env, "admin")
    r = env.post("/api/appointments", json={"title": "X", "start": "2026-07-05T10:00:00",
                 "recurrence": "weekly"})
    assert r.status_code == 422


def _bank_series(env):
    r = env.post("/api/appointments", json={"title": "Bank", "start": "2026-07-05T10:00:00",
                 "recurrence": "monthly", "recur_day": 5, "needs_ride": True})
    return r.json()["appointment_id"]


def _summer(env):
    r = env.get("/api/appointments", params={"start": "2026-07-01T00:00:00", "end": "2026-09-30T23:59:00"})
    return [(o["title"], o["start"][:16], o["recurrence"]) for o in r.json()]


def test_cancel_just_one_date_of_a_series(env):
    _login(env, "fam")
    sid = _bank_series(env)
    assert env.post(f"/api/appointments/{sid}/occurrences/2026-08-05/cancel").status_code == 200
    assert _summer(env) == [("Bank", "2026-07-05T10:00", "monthly"), ("Bank", "2026-09-05T10:00", "monthly")]
    # Twice, or on a date the series doesn't have: 404, nothing else changes.
    assert env.post(f"/api/appointments/{sid}/occurrences/2026-08-05/cancel").status_code == 404
    assert env.post(f"/api/appointments/{sid}/occurrences/2026-08-06/cancel").status_code == 404


def test_change_just_one_date_of_a_series(env):
    _login(env, "fam")
    sid = _bank_series(env)
    env.post(f"/api/appointments/{sid}/ride-claim", json={"claim": True, "on": "2026-08-05"})
    r = env.put(f"/api/appointments/{sid}/occurrences/2026-08-05", json={
        "title": "Bank (moved)", "start": "2026-08-07T14:00:00", "recurrence": "monthly", "recur_day": 7,
        "needs_ride": True})
    assert r.status_code == 200 and r.json()["recurrence"] == "none"
    assert _summer(env) == [("Bank", "2026-07-05T10:00", "monthly"), ("Bank (moved)", "2026-08-07T14:00", "none"),
                            ("Bank", "2026-09-05T10:00", "monthly")]
    # The claimed driver comes along with the moved date.
    moved = [o for o in env.get("/api/appointments", params={"start": "2026-08-01T00:00:00",
             "end": "2026-08-31T00:00:00"}).json()][0]
    assert moved["driver_name"] == "Fam"


def test_one_date_endpoints_need_a_repeating_appointment_and_an_editor(env):
    _login(env, "fam")
    one = env.post("/api/appointments", json={"title": "Dentist", "start": "2026-07-09T10:00:00"}).json()
    assert env.post(f"/api/appointments/{one['appointment_id']}/occurrences/2026-07-09/cancel").status_code == 404
    sid = _bank_series(env)
    _login(env, "mom")
    assert env.post(f"/api/appointments/{sid}/occurrences/2026-08-05/cancel").status_code == 403


def _drivers(env):
    r = env.get("/api/appointments", params={"start": "2026-07-01T00:00:00", "end": "2026-09-30T23:59:00"})
    return [o["driver_name"] for o in r.json()]


def test_claiming_one_month_leaves_the_others_open(env):
    _login(env, "fam")
    sid = _bank_series(env)
    url = f"/api/appointments/{sid}/ride-claim"
    assert env.post(url, json={"claim": True, "on": "2026-08-05"}).status_code == 200
    assert _drivers(env) == [None, "Fam", None]
    _login(env, "admin")
    env.post(url, json={"claim": True, "on": "2026-09-05"})
    env.post(url, json={"claim": True, "on": "2026-08-05"})  # taking over a claimed date
    assert _drivers(env) == [None, "Admin", "Admin"]
    env.post(url, json={"claim": False, "on": "2026-08-05"})
    assert _drivers(env) == [None, None, "Admin"]


def test_monthly_claim_needs_a_real_date(env):
    _login(env, "fam")
    sid = _bank_series(env)
    url = f"/api/appointments/{sid}/ride-claim"
    assert env.post(url, json={"claim": True}).status_code == 422
    assert env.post(url, json={"claim": True, "on": "2026-08-06"}).status_code == 404
    assert _drivers(env) == [None, None, None]


def test_turning_repeat_on_or_off_keeps_only_that_dates_driver(env):
    _login(env, "fam")
    one = {"title": "Bank", "start": "2026-07-05T10:00:00", "needs_ride": True}
    monthly = {**one, "recurrence": "monthly", "recur_day": 5}
    sid = env.post("/api/appointments", json=one).json()["appointment_id"]
    env.post(f"/api/appointments/{sid}/ride-claim", json={"claim": True})
    env.put(f"/api/appointments/{sid}", json=monthly)
    assert _drivers(env) == ["Fam", None, None]
    env.put(f"/api/appointments/{sid}", json=one)
    assert _drivers(env) == ["Fam"]
    env.put(f"/api/appointments/{sid}", json=monthly)
    assert _drivers(env) == ["Fam", None, None]


def test_week_and_today_with_appointments_in_them(env):
    from datetime import timedelta
    from app.routers.today import _local_today
    _login(env, "fam")
    day = _local_today()
    for d in (day, day + timedelta(days=2)):
        env.post("/api/appointments", json={"title": "Physio", "start": f"{d}T10:00:00", "needs_ride": True})
    week = env.get("/api/week")
    assert week.status_code == 200
    assert [len(d["appointments"]) for d in week.json()["days"]] == [1, 0, 1, 0, 0, 0, 0]
    assert len(week.json()["driver_runs"]) == 2
    assert env.get("/api/today").json()["appointments"][0]["title"] == "Physio"
