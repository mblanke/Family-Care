import io
import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool
from app.db import Base, get_db
from app.main import app as _app
from app.routers import photos as photos_router
from app.services import auth
import app.models  # noqa: F401

PNG = b"\x89PNG\r\n\x1a\n" + b"0" * 64  # content-type is what's validated, not magic bytes


@pytest.fixture()
def env(tmp_path, monkeypatch):
    monkeypatch.setattr(photos_router, "PHOTO_DIR", str(tmp_path))
    engine = create_engine(
        "sqlite+pysqlite:///:memory:",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
    )
    Base.metadata.create_all(engine)
    TS = sessionmaker(bind=engine)
    db = TS()
    auth.create_user(db, username="admin", password="pw", display_name="Alex", role="admin")
    auth.create_user(db, username="mom", password="pw", display_name="Mom", role="parent")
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


def _upload(c, caption="Grandkids at the lake"):
    return c.post("/api/photos", data={"caption": caption},
                  files={"file": ("pic.png", io.BytesIO(PNG), "image/png")})


def test_upload_list_serve_delete_roundtrip(env):
    _login(env, "admin")
    up = _upload(env)
    assert up.status_code == 200
    pid = up.json()["id"]

    lst = env.get("/api/photos").json()
    assert [p["id"] for p in lst] == [pid]
    assert lst[0]["caption"] == "Grandkids at the lake"

    f = env.get(f"/api/photos/{pid}/file")
    assert f.status_code == 200 and f.content == PNG

    assert env.delete(f"/api/photos/{pid}").status_code == 204
    assert env.get("/api/photos").json() == []
    assert env.get(f"/api/photos/{pid}/file").status_code == 404


def test_parent_can_view_but_not_upload(env):
    _login(env, "admin")
    _upload(env)
    _login(env, "mom")
    assert env.get("/api/photos").status_code == 200
    assert _upload(env).status_code == 403


def test_rejects_non_image(env):
    _login(env, "admin")
    r = env.post("/api/photos", files={"file": ("x.txt", io.BytesIO(b"hi"), "text/plain")})
    assert r.status_code == 422
