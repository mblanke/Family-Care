import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, select
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool
from app.db import Base, get_db
from app.main import app as _app
from app.services import auth, people, voice_intent
from app.models.bp_reading import BpReading
import app.models  # noqa: F401


class Fake:
    def __init__(self, payload):
        self.payload = payload

    def classify(self, transcript):
        return self.payload


@pytest.fixture()
def env(monkeypatch):
    engine = create_engine("sqlite+pysqlite:///:memory:",
                           connect_args={"check_same_thread": False}, poolclass=StaticPool)
    Base.metadata.create_all(engine)
    TS = sessionmaker(bind=engine)
    db = TS()
    p = people.create_person(db, name="Dad", slug="dad", color="#1f6feb")
    # the parent account is tied to Dad, so "I took my pills" resolves to him
    auth.create_user(db, username="dad", password="pw", display_name="Dad", role="parent",
                     person_id=p.id)
    db.commit(); db.close()
    _app.dependency_overrides[get_db] = lambda: TS()
    c = TestClient(_app); c.TS = TS; c.monkeypatch = monkeypatch
    yield c
    _app.dependency_overrides.clear()


def _login(c): c.post("/api/auth/login", json={"username": "dad", "password": "pw"})


def test_interpret_then_execute_log_bp(env):
    _login(env)
    env.monkeypatch.setattr(voice_intent, "get_interpreter",
                            lambda: Fake({"action": "log_bp", "person": "dad",
                                          "systolic": 128, "diastolic": 82}))
    intent = env.post("/api/voice/interpret", json={"transcript": "log 128 over 82"}).json()
    assert intent["action"] == "log_bp" and intent["needs_confirmation"] is True

    res = env.post("/api/voice/execute",
                   json={"action": intent["action"], "params": intent["params"]}).json()
    assert res["ok"] and "128 over 82" in res["speak"]
    db = env.TS()
    assert db.scalar(select(BpReading)).systolic == 128


def test_interpret_defaults_to_own_person(env):
    _login(env)
    env.monkeypatch.setattr(voice_intent, "get_interpreter",
                            lambda: Fake({"action": "mark_meds_taken", "person": None,
                                          "slot": "morning"}))
    intent = env.post("/api/voice/interpret", json={"transcript": "I took my pills"}).json()
    assert intent["params"]["person_id"] == 1  # resolved to Dad via the account


def test_voice_requires_auth(env):
    assert env.post("/api/voice/interpret", json={"transcript": "hi"}).status_code == 401


def test_execute_rejects_other_person_and_bad_values(env):
    db = env.TS()
    mom = people.create_person(db, name="Mom", slug="mom", color="#aa0000")
    db.commit(); mom_id = mom.id
    db.close()
    _login(env)
    r = env.post("/api/voice/execute", json={"action": "log_bp",
                 "params": {"person_id": mom_id, "systolic": 120, "diastolic": 80}})
    assert r.status_code == 403
    r = env.post("/api/voice/execute", json={"action": "add_note",
                 "params": {"person_id": mom_id, "body": "x"}})
    assert r.status_code == 403
    r = env.post("/api/voice/execute", json={"action": "log_bp",
                 "params": {"person_id": 9999, "systolic": 120, "diastolic": 80}})
    assert r.json()["ok"] is False
    me = env.get("/api/auth/me").json()["user"]["person_id"]
    r = env.post("/api/voice/execute", json={"action": "log_bp",
                 "params": {"person_id": me, "systolic": 999, "diastolic": 80}})
    assert r.json()["ok"] is False
    db = env.TS(); assert db.scalars(select(BpReading)).all() == []; db.close()
