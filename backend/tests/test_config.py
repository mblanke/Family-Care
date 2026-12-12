from app.config import get_settings

def test_settings_read_from_env(monkeypatch):
    monkeypatch.setenv("DATABASE_URL", "postgresql+psycopg://u:p@db:5432/x")
    monkeypatch.setenv("SESSION_SECRET", "s" * 64)
    monkeypatch.setenv("APP_DISPLAY_NAME", "Hearth")
    get_settings.cache_clear()
    s = get_settings()
    assert s.app_display_name == "Hearth"
    assert s.app_timezone == "America/Toronto"   # default
    assert str(s.database_url).startswith("postgresql+psycopg://")


import pytest
from app.config import Settings, require_admin_password, require_secure_secrets


@pytest.mark.parametrize("secret", ["", "dev-insecure-secret-change-me",
                                    "change-me-64-char-random-string", "short"])
def test_refuses_known_or_short_session_secret(secret):
    with pytest.raises(RuntimeError):
        require_secure_secrets(Settings(session_secret=secret))


def test_accepts_random_session_secret():
    require_secure_secrets(Settings(session_secret="x" * 64))


@pytest.mark.parametrize("pw", ["", "admin", "change-me-strong"])
def test_refuses_known_admin_password(pw):
    with pytest.raises(RuntimeError):
        require_admin_password(Settings(admin_password=pw))
