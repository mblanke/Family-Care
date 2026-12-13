from unittest.mock import patch
import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool
from app.db import Base, get_db
from app.main import app as _app
from app.services import auth, people
from tests.test_push_service import push_on
import app.models  # noqa: F401


@pytest.fixture()
def env():
    engine = create_engine("sqlite+pysqlite:///:memory:",
                           connect_args={"check_same_thread": False}, poolclass=StaticPool)
    Base.metadata.create_all(engine)
    TS = sessionmaker(bind=engine)
    db = TS()
    auth.create_user(db, username="admin", password="pw", display_name="Admin", role="admin")
    auth.create_user(db, username="mom", password="pw", display_name="Mom", role="parent")
    people.create_person(db, name="Dad", slug="dad", color="#1f6feb")
    db.commit(); db.close()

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


SUB = {"endpoint": "https://web.push.apple.com/abc", "keys": {"p256dh": "pk", "auth": "ak"}}


def test_vapid_key_served(env):
    _login(env, "mom")
    r = env.get("/api/push/vapid-public-key")
    assert r.status_code == 200 and "public_key" in r.json()


def test_subscribe_then_test_push(env):
    _login(env, "mom")
    assert env.post("/api/push/subscribe", json=SUB).status_code == 204
    with push_on(), patch("pywebpush.webpush") as wp:
        r = env.post("/api/push/test")
    assert r.status_code == 200 and r.json()["sent"] == 1 and wp.called


def test_unsubscribe(env):
    _login(env, "mom")
    env.post("/api/push/subscribe", json=SUB)
    assert env.post("/api/push/unsubscribe", json={"endpoint": SUB["endpoint"]}).status_code == 204
    with push_on(), patch("pywebpush.webpush") as wp:
        r = env.post("/api/push/test")
    assert r.json()["sent"] == 0 and not wp.called


def test_push_endpoints_check_owner(env):
    _login(env, "mom")
    env.post("/api/push/subscribe", json=SUB)
    env.post("/api/auth/logout"); _login(env, "admin")
    stolen = {"endpoint": SUB["endpoint"], "keys": {"p256dh": "x", "auth": "y"}}
    assert env.post("/api/push/subscribe", json=stolen).status_code == 409
    assert env.post("/api/push/unsubscribe", json={"endpoint": SUB["endpoint"]}).status_code == 204
    env.post("/api/auth/logout"); _login(env, "mom")
    with push_on(), patch("pywebpush.webpush") as wp:
        assert env.post("/api/push/test").json()["sent"] == 1 and wp.called


def test_subscribe_rejects_ssrf_endpoint(env):
    _login(env, "mom")
    bad = {"endpoint": "https://localhost:8000/internal", "keys": {"p256dh": "pk", "auth": "ak"}}
    assert env.post("/api/push/subscribe", json=bad).status_code == 422


def test_care_run_is_admin_only(env):
    _login(env, "mom")
    assert env.post("/api/care/run").status_code == 403
    env.post("/api/auth/logout"); _login(env, "admin")
    r = env.post("/api/care/run")
    assert r.status_code == 200 and "deliveries" in r.json()
