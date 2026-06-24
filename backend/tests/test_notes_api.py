import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool
from app.db import Base, get_db
from app.main import app as _app
from app.services import auth
from app.models.person import Person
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
    auth.create_user(db, username="dad", password="pw", display_name="Dad", role="parent")
    person = Person(name="Mom", slug="mom", color="#1f6feb")
    db.add(person)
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


def test_parent_can_post_and_list(env):
    _login(env, "mom")
    r = env.post("/api/people/1/notes", json={"body": "Picked up groceries"})
    assert r.status_code == 200 and r.json()["author_name"] == "Mom"
    assert env.get("/api/people/1/notes").json()[0]["body"] == "Picked up groceries"


def test_empty_body_rejected(env):
    _login(env, "mom")
    assert env.post("/api/people/1/notes", json={"body": "   "}).status_code == 422


def test_other_parent_cannot_delete(env):
    _login(env, "mom")
    nid = env.post("/api/people/1/notes", json={"body": "mine"}).json()["id"]
    env.post("/api/auth/logout"); _login(env, "dad")
    assert env.delete(f"/api/notes/{nid}").status_code == 403


def test_admin_can_delete_any(env):
    _login(env, "mom")
    nid = env.post("/api/people/1/notes", json={"body": "mine"}).json()["id"]
    env.post("/api/auth/logout"); _login(env, "admin")
    assert env.delete(f"/api/notes/{nid}").status_code == 200
    assert env.delete(f"/api/notes/{nid}").status_code == 404


def test_post_note_nonexistent_person_returns_404(env):
    _login(env, "mom")
    r = env.post("/api/people/999/notes", json={"body": "Should 404"})
    assert r.status_code == 404
