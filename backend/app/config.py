"""Application configuration loaded from environment / .env."""

from functools import lru_cache
from pathlib import Path

from pydantic_settings import BaseSettings, SettingsConfigDict

BACKEND_DIR = Path(__file__).resolve().parents[1]


class Settings(BaseSettings):
    app_name: str = "PortSync - Digital Twin of a Port"
    app_version: str = "1.0.0"
    environment: str = "development"
    debug: bool = False

    # PostgreSQL. Always supply the real value through DATABASE_URL
    # (backend/.env) - never commit credentials to source control.
    database_url: str = (
        "postgresql+psycopg2://postgres:CHANGE_ME@localhost:5432/portsync"
    )

    # Security
    jwt_secret_key: str = "change-me-in-env-portsync-development-secret"
    jwt_algorithm: str = "HS256"
    access_token_expire_minutes: int = 480
    ws_require_token: bool = True

    # Development seed passwords (only used when a brand-new database is seeded)
    dev_admin_password: str = "Admin@12345"
    dev_manager_password: str = "Manager@12345"

    # Business thresholds
    low_fuel_threshold: float = 25.0
    low_health_threshold: float = 60.0
    low_capacity_threshold: float = 90.0
    container_delay_hours: int = 48
    maintenance_restored_health: float = 80.0

    # Pagination
    default_page_size: int = 20
    max_page_size: int = 100

    # CORS (comma separated)
    cors_origins: str = "http://localhost:5173,http://localhost:3000"

    model_config = SettingsConfigDict(
        env_file=str(BACKEND_DIR / ".env"),
        env_file_encoding="utf-8",
        case_sensitive=False,
        extra="ignore",
    )

    @property
    def cors_origin_list(self) -> list[str]:
        return [o.strip() for o in self.cors_origins.split(",") if o.strip()]


@lru_cache
def get_settings() -> Settings:
    return Settings()


settings = get_settings()
