from functools import lru_cache
from pydantic_settings import BaseSettings, SettingsConfigDict

class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    app_display_name: str = "Family Hub"
    app_timezone: str = "America/Toronto"
    database_url: str = "postgresql+psycopg://familyhub:familyhub@db:5432/familyhub"
    session_secret: str = "dev-insecure-secret-change-me"
    admin_username: str = "admin"
    admin_password: str = ""  # required for the first seed; never a default
    mcp_token: str = "dev-mcp-token"
    llm_router_url: str = ""
    llm_router_token: str = ""
    llm_router_vision_model: str = "claude-opus-4-8"
    llm_router_model: str = "claude-opus-4-8"  # text model alias for voice intent parsing
    # care brain / proactive layer
    bp_stale_days: int = 3  # flag "no BP logged" after this many days (only when a target is set)
    care_tick_minutes: int = 15  # how often the scheduler runs the care brain (0 disables it)
    checkin_cutoff_hour: int = 12  # "no sign of life" alert after this local hour (0 disables)
    # weather chip (Open-Meteo, keyless). Both unset/0 = feature off.
    weather_lat: float = 0.0
    weather_lon: float = 0.0
    # Web Push (VAPID). Empty keys = push disabled; the on-screen CareFeed still works.
    vapid_public_key: str = ""
    vapid_private_key: str = ""
    vapid_subject: str = "mailto:admin@family-hub.local"  # contact per the Web Push spec

    @property
    def push_enabled(self) -> bool:
        return bool(self.vapid_public_key and self.vapid_private_key)

# Shipped placeholder values: a server running with one of these can be taken over.
_KNOWN_SECRETS = {"", "dev-insecure-secret-change-me", "change-me-64-char-random-string",
                  "admin", "change-me-strong"}


def require_secure_secrets(s: Settings) -> None:
    """Refuse to serve with a forgeable session secret (called at app startup)."""
    if s.session_secret in _KNOWN_SECRETS or len(s.session_secret) < 32:
        raise RuntimeError("SESSION_SECRET is unset, a shipped placeholder, or under 32 characters. "
                           "Set a random value in .env (e.g. `openssl rand -hex 32`).")


def require_admin_password(s: Settings) -> None:
    """Refuse to create the admin account with a known password."""
    if s.admin_password in _KNOWN_SECRETS:
        raise RuntimeError("ADMIN_PASSWORD is unset or a shipped placeholder. Set a strong one in .env.")


@lru_cache
def get_settings() -> Settings:
    return Settings()
