from functools import lru_cache
from pydantic_settings import BaseSettings, SettingsConfigDict

class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    app_display_name: str = "Family Hub"
    app_timezone: str = "America/Toronto"
    database_url: str = "postgresql+psycopg://familyhub:familyhub@db:5432/familyhub"
    session_secret: str = "dev-insecure-secret-change-me"
    admin_username: str = "admin"
    admin_password: str = "admin"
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

@lru_cache
def get_settings() -> Settings:
    return Settings()
