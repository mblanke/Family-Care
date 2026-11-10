import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool
from app.db import Base, get_db
from app.main import app as _app
from app.services import auth, people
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
    people.create_person(db, name="Dad", slug="dad", color="#1f6feb")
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


def test_set_list_and_mark_done(env):
    _login(env, "admin")
    assert env.put("/api/people/1/med-pickup", json={"cadence": "biweekly", "next_pickup": "2026-06-24"}).status_code == 200
    assert env.get("/api/med-pickups").json()[0]["cadence"] == "biweekly"
    done = env.post("/api/people/1/med-pickup/done")
    assert done.status_code == 200 and done.json()["next_pickup"] == "2026-07-08"


def test_bad_cadence_422_and_parent_forbidden(env):
    _login(env, "admin")
    assert env.put("/api/people/1/med-pickup", json={"cadence": "daily", "next_pickup": "2026-06-24"}).status_code == 422
    env.post("/api/auth/logout"); _login(env, "mom")
    assert env.put("/api/people/1/med-pickup", json={"cadence": "weekly", "next_pickup": "2026-06-24"}).status_code == 403


def test_put_med_pickup_nonexistent_person_returns_404(env):
    _login(env, "admin")
    r = env.put("/api/people/999/med-pickup", json={"cadence": "weekly", "next_pickup": "2026-06-24"})
    assert r.status_code == 404
