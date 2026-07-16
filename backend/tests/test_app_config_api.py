import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool
from app.config import get_settings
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
    get_settings.cache_clear()


def _login(c):
    c.post("/api/auth/login", json={"username": "admin", "password": "pw"})


def test_config_requires_auth(env):
    assert env.get("/api/config").status_code == 401


def test_config_reports_disabled_features_when_unconfigured(env, monkeypatch):
    monkeypatch.setenv("LLM_ROUTER_URL", "")
    monkeypatch.setenv("VAPID_PUBLIC_KEY", "")
    monkeypatch.setenv("VAPID_PRIVATE_KEY", "")
    get_settings.cache_clear()
    _login(env)
    body = env.get("/api/config").json()
    assert body == {
        "voice_enabled": False,
        "scan_enabled": False,
        "push_enabled": False,
        "vapid_public_key": "",
        "weather_enabled": False,
    }


def test_config_reports_enabled_features(env, monkeypatch):
    monkeypatch.setenv("LLM_ROUTER_URL", "http://router.local/v1")
    monkeypatch.setenv("VAPID_PUBLIC_KEY", "pubkey")
    monkeypatch.setenv("VAPID_PRIVATE_KEY", "privkey")
    get_settings.cache_clear()
    _login(env)
    body = env.get("/api/config").json()
    assert body["voice_enabled"] is True
    assert body["scan_enabled"] is True
    assert body["push_enabled"] is True
    assert body["vapid_public_key"] == "pubkey"
