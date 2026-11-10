from datetime import datetime
import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool
from app.db import Base, get_db
from app.main import app as _app
from app.services import auth, appointments as svc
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
    admin = auth.create_user(db, username="admin", password="pw", display_name="Alex", role="admin")
    auth.create_user(db, username="ann", password="pw", display_name="Ann", role="family")
    auth.create_user(db, username="mom", password="pw", display_name="Mom", role="parent")
    a = svc.create(db, title="Cardiology", start=datetime(2026, 7, 20, 14, 0),
                   needs_ride=True, created_by=admin.id)
    db.commit()
    appt_id = a.id
    db.close()

    def override():
        s = TS()
        try:
            yield s
        finally:
            s.close()

    _app.dependency_overrides[get_db] = override
    yield {"client": TestClient(_app), "appt_id": appt_id}
    _app.dependency_overrides.clear()


def _login(c, u):
    c.post("/api/auth/login", json={"username": u, "password": "pw"})


def test_family_claims_and_releases_ride(env):
    c, aid = env["client"], env["appt_id"]
    _login(c, "ann")
    r = c.post(f"/api/appointments/{aid}/ride-claim", json={"claim": True})
    assert r.status_code == 200 and r.json()["driver_user_id"] is not None

    occ = c.get("/api/appointments?start=2026-07-20T00:00:00&end=2026-07-20T23:59:59").json()
    assert occ[0]["driver_name"] == "Ann"

    r = c.post(f"/api/appointments/{aid}/ride-claim", json={"claim": False})
    assert r.json()["driver_user_id"] is None


def test_parent_cannot_claim(env):
    c, aid = env["client"], env["appt_id"]
    _login(c, "mom")
    assert c.post(f"/api/appointments/{aid}/ride-claim", json={"claim": True}).status_code == 403


def test_claim_unknown_appointment_404(env):
    c = env["client"]
    _login(c, "ann")
    assert c.post("/api/appointments/9999/ride-claim", json={"claim": True}).status_code == 404
