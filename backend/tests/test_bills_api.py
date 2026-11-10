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


def _login(c, u):
    c.post("/api/auth/login", json={"username": u, "password": "pw"})


def test_admin_crud_and_parent_readonly(env):
    _login(env, "admin")
    r = env.post("/api/bills", json={"name": "Hydro", "cadence": "monthly", "due_day_start": 20, "due_day_end": 23})
    assert r.status_code == 200
    bid = r.json()["id"]
    assert env.get("/api/bills").status_code == 200
    assert env.put(f"/api/bills/{bid}", json={"name": "Hydro", "cadence": "monthly", "due_day_start": 21}).status_code == 200
    env.post("/api/auth/logout"); _login(env, "mom")
    assert env.get("/api/bills").status_code == 200            # parent can read
    assert env.post("/api/bills", json={"name": "X", "cadence": "monthly", "due_day_start": 1}).status_code == 403


def test_mark_paid_toggle_admin_only(env):
    _login(env, "admin")
    r = env.post("/api/bills", json={"name": "Hydro", "cadence": "monthly", "due_day_start": 20})
    assert r.status_code == 200
    body = r.json()
    bid = body["id"]
    assert body["paid"] is False
    assert "next_due" in body
    pr = env.post(f"/api/bills/{bid}/paid", json={"paid": True})
    assert pr.status_code == 200
    assert pr.json()["paid"] is True
    got = [b for b in env.get("/api/bills").json() if b["id"] == bid][0]
    assert got["paid"] is True
    # parent role cannot mark paid
    env.post("/api/auth/logout"); _login(env, "mom")
    assert env.post(f"/api/bills/{bid}/paid", json={"paid": False}).status_code == 403


def test_mark_paid_404(env):
    _login(env, "admin")
    assert env.post("/api/bills/9999/paid", json={"paid": True}).status_code == 404


def test_bad_cadence_422(env):
    _login(env, "admin")
    assert env.post("/api/bills", json={"name": "X", "cadence": "weekly", "due_day_start": 1}).status_code == 422


def test_annual_without_month_422(env):
    _login(env, "admin")
    assert env.post("/api/bills", json={"name": "Tax", "cadence": "annual", "due_day_start": 15}).status_code == 422


def test_annual_with_month_ok(env):
    _login(env, "admin")
    r = env.post("/api/bills", json={"name": "Tax", "cadence": "annual", "due_day_start": 15, "month": 4})
    assert r.status_code == 200
    assert r.json()["cadence"] == "annual"


def test_delete_bill(env):
    _login(env, "admin")
    r = env.post("/api/bills", json={"name": "Internet", "cadence": "monthly", "due_day_start": 5})
    assert r.status_code == 200
    bid = r.json()["id"]
    assert env.delete(f"/api/bills/{bid}").status_code == 200
    assert env.delete(f"/api/bills/{bid}").status_code == 404


def test_put_404(env):
    _login(env, "admin")
    r = env.put("/api/bills/9999", json={"name": "X", "cadence": "monthly", "due_day_start": 1})
    assert r.status_code == 404
