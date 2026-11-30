"""Application configuration loaded from environment / .env."""

from functools import lru_cache
from pathlib import Path

from pydantic import field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

BACKEND_DIR = Path(__file__).resolve().parents[1]


class Settings(BaseSettings):
    app_name: str = "PortSync - Digital Twin of a Port"
    app_version: str = "1.0.0"
    environment: str = "development"
    debug: bool = False

    # PostgreSQL. Always supply the real value through DATABASE_URL
    # (backend/.env locally, Render environment variables in production) -
    # never commit credentials to source control. Supabase connection strings
    # (`postgresql://...?sslmode=require`) work as-is.
    database_url: str = (
        "postgresql+psycopg2://postgres:CHANGE_ME@localhost:5432/portsync"
    )

    # Connection pool. Managed PostgreSQL (Supabase, Render) caps the number of
    # clients, so keep the pool small and recycle connections regularly.
    db_pool_size: int = 5
    db_max_overflow: int = 10
    db_pool_recycle: int = 300
    db_connect_timeout: int = 10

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

    # CORS: comma-separated exact origins, plus an optional regex for dynamic
    # hostnames such as Vercel preview deployments (https://.*\.vercel\.app).
    cors_origins: str = "http://localhost:5173,http://localhost:3000"
    cors_origin_regex: str = ""

    model_config = SettingsConfigDict(
        env_file=str(BACKEND_DIR / ".env"),
        env_file_encoding="utf-8",
        case_sensitive=False,
        extra="ignore",
    )

    @field_validator("database_url")
    @classmethod
    def _normalise_database_url(cls, value: str) -> str:
        """Accept the URL formats handed out by hosting providers.

        Supabase and Render both emit `postgresql://...` (some add-ons still
        emit `postgres://...`). SQLAlchemy needs an explicit psycopg2 driver
        for the legacy scheme, so normalise it here.
        """
        value = value.strip()
        if value.startswith("postgres://"):
            return "postgresql+psycopg2://" + value[len("postgres://") :]
        if value.startswith("postgresql://"):
            return "postgresql+psycopg2://" + value[len("postgresql://") :]
        return value

    @property
    def cors_origin_list(self) -> list[str]:
        origins: list[str] = []
        for raw in self.cors_origins.split(","):
            origin = raw.strip().rstrip("/")
            if origin and origin not in origins:
                origins.append(origin)
        return origins


@lru_cache
def get_settings() -> Settings:
    return Settings()


settings = get_settings()
