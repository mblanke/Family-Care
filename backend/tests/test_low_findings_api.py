"""Regression tests for the 2026-12-12 audit's low findings (auth, uploads, ranges, scan ids)."""
import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool
from app.db import Base, get_db
from app.main import app as _app
from app.security import SESSION_COOKIE, _serializer
from app.services import auth, scan_store
import app.models  # noqa: F401


@pytest.fixture()
def c():
    engine = create_engine("sqlite+pysqlite:///:memory:",
                           connect_args={"check_same_thread": False}, poolclass=StaticPool)
    Base.metadata.create_all(engine)
    TS = sessionmaker(bind=engine)
    db = TS()
    auth.create_user(db, username="admin", password="pw", display_name="Admin", role="admin")
    db.close()
    _app.dependency_overrides[get_db] = lambda: TS()
    yield TestClient(_app)
    _app.dependency_overrides.clear()


def _login(c, pw="pw"):
    return c.post("/api/auth/login", json={"username": "admin", "password": pw})


def test_logout_revokes_a_copied_cookie(c):
    assert _login(c).status_code == 200
    stolen = c.cookies.get(SESSION_COOKIE)
    assert c.post("/api/auth/logout").status_code == 200
    c.cookies.set(SESSION_COOKIE, stolen)
    assert c.get("/api/auth/me").status_code == 401
    assert _login(c).status_code == 200 and c.get("/api/auth/me").status_code == 200


def test_logout_without_cookie_is_ok(c):
    assert c.post("/api/auth/logout").status_code == 200


def test_pre_upgrade_token_still_works(c):
    c.cookies.set(SESSION_COOKIE, _serializer().dumps({"uid": 1}))   # no "v" claim
    assert c.get("/api/auth/me").status_code == 200


def test_repeated_wrong_passwords_back_off(c):
    for _ in range(5):
        assert _login(c, "wrong").status_code == 401
    r = _login(c, "wrong")
    assert r.status_code == 429 and int(r.headers["Retry-After"]) >= 1
    assert _login(c).status_code == 429   # even the right password waits


def test_unknown_user_runs_bcrypt(monkeypatch, c):
    calls = []
    import app.services.auth as svc
    monkeypatch.setattr(svc, "verify_password", lambda p, h: calls.append(h) or False)
    assert c.post("/api/auth/login", json={"username": "ghost", "password": "x"}).status_code == 401
    assert calls == [svc._DUMMY_HASH]


def test_oversized_body_rejected_before_parse(c):
    r = c.post("/api/auth/login", content=b"x", headers={"Content-Length": str(30 * 1024 * 1024)})
    assert r.status_code == 413


def test_appointment_window_is_bounded(c):
    _login(c)
    r = c.get("/api/appointments", params={"start": "2026-01-01T00:00:00", "end": "2030-01-01T00:00:00"})
    assert r.status_code == 422
    r = c.get("/api/appointments", params={"start": "2026-02-01T00:00:00", "end": "2026-01-01T00:00:00"})
    assert r.status_code == 422


def test_voice_transcript_is_capped(c):
    _login(c)
    assert c.post("/api/voice/interpret", json={"transcript": "x" * 501}).status_code == 422


def test_scan_id_cannot_escape_scan_dir(c):
    for bad in ("../../app/main.py", "/etc/passwd", "abc"):
        with pytest.raises(ValueError):
            scan_store.discard(bad)
    _login(c)
    r = c.post("/api/people/1/medications", json={"name": "x", "dose": "1", "slot": "morning",
                                                  "scan_id": "../../data/x", "keep_photo": False})
    assert r.status_code == 422


def test_backoff_table_stays_bounded(c, monkeypatch):
    from app.routers import auth as auth_router
    monkeypatch.setattr(auth_router, "_MAX_TRACKED", 3)
    for i in range(5):
        c.post("/api/auth/login", json={"username": f"ghost{i}", "password": "x"})
    assert len(auth_router._FAILS) == 3 and ("ghost4", "testclient") in auth_router._FAILS


def test_login_fields_are_capped(c):
    assert c.post("/api/auth/login", json={"username": "a" * 101, "password": "x"}).status_code == 422


def test_backoff_is_per_client_ip(c):
    for _ in range(6):
        c.post("/api/auth/login", json={"username": "admin", "password": "x"},
               headers={"CF-Connecting-IP": "203.0.113.9"})
    r = c.post("/api/auth/login", json={"username": "admin", "password": "pw"},
               headers={"CF-Connecting-IP": "198.51.100.1"})
    assert r.status_code == 200   # the family's own address is not locked out by a stranger


def test_cookie_secure_over_https(c):
    r = c.post("/api/auth/login", json={"username": "admin", "password": "pw"},
               headers={"X-Forwarded-Proto": "https"})
    assert "secure" in r.headers["set-cookie"].lower()


def test_mixed_timezone_window_is_not_a_500(c):
    _login(c)
    r = c.get("/api/appointments", params={"start": "2026-01-01T00:00:00Z", "end": "2026-02-01T00:00:00"})
    assert r.status_code == 200
