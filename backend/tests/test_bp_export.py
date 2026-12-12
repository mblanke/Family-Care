import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool
from app.db import Base, get_db
from app.main import app as _app
from app.services import auth, people, bp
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
    p = people.create_person(db, name="Mom", slug="mom", color="#a371f7")
    bp.log_reading(db, person_id=p.id, systolic=130, diastolic=80, recorded_by=u.id)
    pid = p.id
    db.close()

    def override():
        s = TS()
        try:
            yield s
        finally:
            s.close()

    _app.dependency_overrides[get_db] = override
    c = TestClient(_app)
    c.pid = pid
    yield c
    _app.dependency_overrides.clear()


def test_export_renders_html_with_reading(env):
    env.post("/api/auth/login", json={"username": "admin", "password": "pw"})
    r = env.get(f"/api/people/{env.pid}/bp/export?days=90")
    assert r.status_code == 200 and "text/html" in r.headers["content-type"]
    assert "130/80" in r.text and "Mom" in r.text


def test_export_labels_all_readings_when_days_is_zero(env):
    env.post("/api/auth/login", json={"username": "admin", "password": "pw"})
    r = env.get(f"/api/people/{env.pid}/bp/export?days=0")
    assert r.status_code == 200
    assert "All readings" in r.text and "Last all days" not in r.text


def test_export_escapes_stored_text(env):
    env.post("/api/auth/login", json={"username": "admin", "password": "pw"})
    env.post(f"/api/people/{env.pid}/bp", json={"systolic": 120, "diastolic": 70,
             "note": "<script>alert(1)</script>"})
    r = env.get(f"/api/people/{env.pid}/bp/export?days=0")
    assert "<script>alert(1)</script>" not in r.text
    assert "&lt;script&gt;" in r.text
