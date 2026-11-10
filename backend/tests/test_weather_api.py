import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool
from app.config import get_settings
from app.db import Base, get_db
from app.main import app as _app
from app.routers import weather as weather_router
from app.services import auth
import app.models  # noqa: F401

UPSTREAM = {
    "current": {"temperature_2m": 21.6, "weather_code": 61},
    "daily": {"temperature_2m_max": [24.2], "temperature_2m_min": [15.1]},
}


class _Resp:
    def raise_for_status(self):
        pass

    def json(self):
        return UPSTREAM


@pytest.fixture()
def env(monkeypatch):
    engine = create_engine(
        "sqlite+pysqlite:///:memory:",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
    )
    Base.metadata.create_all(engine)
    TS = sessionmaker(bind=engine)
    db = TS()
    auth.create_user(db, username="admin", password="pw", display_name="Alex", role="admin")
    db.commit()
    db.close()

    def override():
        s = TS()
        try:
            yield s
        finally:
            s.close()

    _app.dependency_overrides[get_db] = override
    weather_router._cache.update({"at": 0.0, "data": None})  # reset module cache between tests
    yield TestClient(_app)
    _app.dependency_overrides.clear()
    get_settings.cache_clear()


def _login(c):
    c.post("/api/auth/login", json={"username": "admin", "password": "pw"})


def test_404_when_unconfigured(env, monkeypatch):
    monkeypatch.setenv("WEATHER_LAT", "0")
    monkeypatch.setenv("WEATHER_LON", "0")
    get_settings.cache_clear()
    _login(env)
    assert env.get("/api/weather").status_code == 404


def test_returns_rounded_weather_and_caches(env, monkeypatch):
    monkeypatch.setenv("WEATHER_LAT", "45.4")
    monkeypatch.setenv("WEATHER_LON", "-75.7")
    get_settings.cache_clear()
    calls = {"n": 0}

    def fake_get(*a, **k):
        calls["n"] += 1
        return _Resp()

    monkeypatch.setattr(weather_router.httpx, "get", fake_get)
    _login(env)
    body = env.get("/api/weather").json()
    assert body == {"temp": 22, "condition": "Rain", "high": 24, "low": 15}
    env.get("/api/weather")
    assert calls["n"] == 1  # second hit served from cache
