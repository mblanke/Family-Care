from datetime import date, datetime
import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool
from app.db import Base, get_db
from app.main import app as _app
from app.services import auth, care_brain, checkin as svc, med_admin, people
import app.models  # noqa: F401

TODAY = date(2026, 7, 16)


@pytest.fixture()
def db():
    engine = create_engine(
        "sqlite+pysqlite:///:memory:",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
    )
    Base.metadata.create_all(engine)
    s = sessionmaker(bind=engine)()
    yield s
    s.close()


@pytest.fixture()
def env(db):
    u = auth.create_user(db, username="admin", password="pw", display_name="Admin", role="admin")
    people.create_person(db, name="Dad", slug="dad", color="#1f6feb")
    db.commit()
    return {"db": db, "user": u}


def _eval(db, hour: int, cutoff: int = 12):
    now = datetime(2026, 7, 16, hour, 0)
    return care_brain.evaluate(db, now=now, today=TODAY, checkin_cutoff_hour=cutoff)


def _kinds(nudges):
    return [n.kind for n in nudges]


def test_checkin_is_idempotent(env):
    db, u = env["db"], env["user"]
    a = svc.check_in(db, on=TODAY, user_id=u.id)
    b = svc.check_in(db, on=TODAY, user_id=u.id)
    assert a.id == b.id
    assert svc.checked_in(db, on=TODAY)


def test_no_alert_before_cutoff(env):
    assert "checkin_missing" not in _kinds(_eval(env["db"], hour=9))


def test_alert_after_cutoff_without_activity(env):
    nudges = _eval(env["db"], hour=13)
    assert _kinds(nudges)[0] == "checkin_missing"  # top priority


def test_checkin_suppresses_alert(env):
    db, u = env["db"], env["user"]
    svc.check_in(db, on=TODAY, user_id=u.id)
    assert "checkin_missing" not in _kinds(_eval(db, hour=13))


def test_pillbox_activity_suppresses_alert(env):
    db, u = env["db"], env["user"]
    med_admin.mark_slot_taken(db, person_id=1, slot="morning", on=TODAY, recorded_by=u.id)
    assert "checkin_missing" not in _kinds(_eval(db, hour=13))


def test_zero_cutoff_disables_check(env):
    assert "checkin_missing" not in _kinds(_eval(env["db"], hour=23, cutoff=0))


def test_checkin_endpoint_and_today_flag(env):
    db = env["db"]

    def override():
        yield db

    _app.dependency_overrides[get_db] = override
    try:
        c = TestClient(_app)
        c.post("/api/auth/login", json={"username": "admin", "password": "pw"})
        assert c.get("/api/today").json()["checked_in_today"] is False
        r = c.post("/api/checkin")
        assert r.status_code == 200 and r.json()["checked_in_today"] is True
        assert c.get("/api/today").json()["checked_in_today"] is True
    finally:
        _app.dependency_overrides.clear()
