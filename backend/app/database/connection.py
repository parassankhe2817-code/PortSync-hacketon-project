"""SQLAlchemy engine and session management for PostgreSQL."""

from collections.abc import Generator

from sqlalchemy import create_engine, event
from sqlalchemy.orm import Session, sessionmaker

from app.config import settings

# Query parameters such as `sslmode=require` are part of the DATABASE_URL (the
# psycopg2 dialect forwards them to the driver), so they are not repeated here.
engine = create_engine(
    settings.database_url,
    pool_pre_ping=True,
    pool_size=settings.db_pool_size,
    max_overflow=settings.db_max_overflow,
    pool_recycle=settings.db_pool_recycle,
    pool_timeout=30,
    future=True,
    connect_args={"connect_timeout": settings.db_connect_timeout},
)


@event.listens_for(engine, "begin")
def _set_utc_timezone(conn) -> None:
    """Force UTC for every transaction.

    The application stores naive UTC. Setting the timezone per transaction
    (instead of through the connection `options` startup parameter) also works
    behind Supabase's connection pooler, which does not forward libpq options.
    """
    conn.exec_driver_sql("SET LOCAL TIME ZONE 'UTC'")


SessionLocal = sessionmaker(
    bind=engine,
    autoflush=False,
    autocommit=False,
    expire_on_commit=False,
    class_=Session,
)


def get_db() -> Generator[Session, None, None]:
    """FastAPI dependency that yields a session and always closes it."""
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()
