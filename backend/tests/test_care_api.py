import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool
from app.db import Base, get_db
from app.main import app as _app
from app.services import auth, people, medications as meds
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
    u = auth.create_user(db, username="admin", password="pw", display_name="Admin", role="admin")
    auth.create_user(db, username="mom", password="pw", display_name="Mom", role="parent")
    p = people.create_person(db, name="Dad", slug="dad", color="#1f6feb")
    meds.add_med(db, person_id=p.id, name="Amlodipine", dose="10 mg", slot="morning",
                 recorded_by=u.id, times={"morning": 1.0})
    db.commit()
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


def _login(c, u):
    c.post("/api/auth/login", json={"username": u, "password": "pw"})


def test_med_admin_mark_and_status(env):
    _login(env, "mom")  # a parent can mark their own pills
    day = env.get("/api/people/1/med-admin?on=2026-06-26").json()
    assert day["slots"] == [{"slot": "morning", "due": True, "taken": False}]
    marked = env.post("/api/people/1/med-admin", json={"slot": "morning", "on": "2026-06-26"})
    assert marked.status_code == 200
    assert marked.json()["slots"][0]["taken"] is True


def test_med_admin_mark_is_idempotent_over_http(env):
    _login(env, "admin")
    for _ in range(2):
        env.post("/api/people/1/med-admin", json={"slot": "morning", "on": "2026-06-26"})
    taken = [s for s in env.get("/api/people/1/med-admin?on=2026-06-26").json()["slots"] if s["taken"]]
    assert len(taken) == 1


def test_med_admin_bad_slot_422(env):
    _login(env, "admin")
    r = env.post("/api/people/1/med-admin", json={"slot": "teatime", "on": "2026-06-26"})
    assert r.status_code == 422


def test_care_feed_requires_auth(env):
    assert env.get("/api/care/feed").status_code == 401


def test_care_feed_returns_nudges(env):
    _login(env, "admin")
    body = env.get("/api/care/feed").json()
    assert "nudges" in body and isinstance(body["nudges"], list)
