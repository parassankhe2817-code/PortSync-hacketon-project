"""Application configuration loaded from environment / .env."""

from functools import lru_cache
from pathlib import Path

from pydantic import field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict
from sqlalchemy.engine import make_url

BACKEND_DIR = Path(__file__).resolve().parents[1]

# libpq keywords that psycopg2 understands. Managed providers (Supabase,
# Render) append their own parameters such as `pgbouncer` or `connection_limit`
# to DATABASE_URL; psycopg2 rejects unknown keywords, so everything else is
# stripped before the URL reaches SQLAlchemy.
ALLOWED_DATABASE_QUERY_PARAMS = frozenset(
    {
        "host",
        "port",
        "sslmode",
        "sslrootcert",
        "sslcert",
        "sslkey",
        "application_name",
        "options",
        "target_session_attrs",
        "gssencmode",
        "channel_binding",
    }
)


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

    # CORS: comma-separated exact origins. When it is left empty a deployed
    # (production) API accepts any browser origin and local development falls
    # back to the Vite/Next dev servers.
    cors_origins: str = ""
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
            value = "postgresql+psycopg2://" + value[len("postgres://") :]
        elif value.startswith("postgresql://"):
            value = "postgresql+psycopg2://" + value[len("postgresql://") :]

        url = make_url(value)
        provider_only = {
            key: item
            for key, item in url.query.items()
            if key not in ALLOWED_DATABASE_QUERY_PARAMS
        }
        if provider_only:
            url = url.set(
                query={
                    key: item
                    for key, item in url.query.items()
                    if key in ALLOWED_DATABASE_QUERY_PARAMS
                }
            )
            value = url.render_as_string(hide_password=False)
        return value

    @property
    def is_production(self) -> bool:
        return self.environment.lower() in {"production", "prod"}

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
