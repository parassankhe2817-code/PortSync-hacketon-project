"""Pytest fixtures: isolated PostgreSQL test database + seeded application."""

from __future__ import annotations

import os
from pathlib import Path
from urllib.parse import urlsplit, urlunsplit

BACKEND_DIR = Path(__file__).resolve().parents[1]


def _read_dotenv(path: Path) -> dict[str, str]:
    """Minimal KEY=VALUE reader so tests work before app.config is imported."""
    values: dict[str, str] = {}
    if not path.is_file():
        return values
    for raw_line in path.read_text(encoding="utf-8").splitlines():
        line = raw_line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, value = line.split("=", 1)
        values[key.strip()] = value.strip().strip('"').strip("'")
    return values


def _test_database_url() -> str:
    """Resolve the test database without hard-coding any credentials.

    Order of precedence:
    1. `TEST_DATABASE_URL` (explicit override).
    2. `DATABASE_URL` from the environment or `backend/.env`, with the
       database name swapped for `portsync_test`.
    3. A local placeholder, which only works if PostgreSQL accepts it.
    """
    explicit = os.getenv("TEST_DATABASE_URL")
    if explicit:
        return explicit

    dotenv = _read_dotenv(BACKEND_DIR / ".env")
    base = os.getenv("DATABASE_URL") or dotenv.get("DATABASE_URL")
    if base:
        parts = urlsplit(base)
        if not parts.path.strip("/"):
            raise RuntimeError(
                "DATABASE_URL must include a database name, e.g. /portsync."
            )
        return urlunsplit(parts._replace(path="/portsync_test"))

    return "postgresql+psycopg2://postgres:postgres@localhost:5432/portsync_test"


TEST_DATABASE_URL = _test_database_url()
os.environ["DATABASE_URL"] = TEST_DATABASE_URL
os.environ["JWT_SECRET_KEY"] = "portsync-test-secret-key-at-least-32-bytes-long"
os.environ["WS_REQUIRE_TOKEN"] = "true"

import psycopg2
import pytest
from fastapi.testclient import TestClient
from psycopg2.extensions import ISOLATION_LEVEL_AUTOCOMMIT
from sqlalchemy.engine import make_url

from app.config import settings
from app.database.initialization import (
    TABLE_NAMES,
    _build_seed_sql,
    _connection_kwargs,
    _read_schema,
    initialize_database,
)
from app.main import app


def _ensure_test_database() -> None:
    url = make_url(settings.database_url)
    target = url.database
    conn = psycopg2.connect(**_connection_kwargs("postgres"))
    conn.set_isolation_level(ISOLATION_LEVEL_AUTOCOMMIT)
    try:
        with conn.cursor() as cur:
            cur.execute("SELECT 1 FROM pg_database WHERE datname = %s", (target,))
            if cur.fetchone() is None:
                cur.execute(f'CREATE DATABASE "{target}"')
    finally:
        conn.close()


@pytest.fixture(scope="session", autouse=True)
def prepared_database():
    _ensure_test_database()
    report = initialize_database(verbose=False)
    assert not report["missing_tables"], report["missing_tables"]
    assert not report["missing_views"], report["missing_views"]
    assert not report["missing_indexes"], report["missing_indexes"]
    yield report


@pytest.fixture(scope="session")
def seed_sql(prepared_database) -> str:
    _, seed = _read_schema()
    return _build_seed_sql(seed)


@pytest.fixture(scope="session")
def client(prepared_database):
    with TestClient(app) as test_client:
        yield test_client


@pytest.fixture(autouse=True)
def reset_database(seed_sql, prepared_database):
    conn = psycopg2.connect(**_connection_kwargs())
    try:
        with conn.cursor() as cur:
            cur.execute(
                "TRUNCATE TABLE "
                + ", ".join(f'"{table}"' for table in TABLE_NAMES)
                + " RESTART IDENTITY CASCADE"
            )
            cur.execute(seed_sql)
        conn.commit()
    finally:
        conn.close()
    yield


def _login(client: TestClient, email: str, password: str) -> dict:
    response = client.post("/api/auth/login", json={"email": email, "password": password})
    assert response.status_code == 200, response.text
    return {"Authorization": f"Bearer {response.json()['data']['access_token']}"}


@pytest.fixture
def admin_headers(client) -> dict:
    return _login(client, "admin@portsync.local", settings.dev_admin_password)


@pytest.fixture
def manager_headers(client) -> dict:
    return _login(client, "manager@portsync.local", settings.dev_manager_password)


@pytest.fixture
def operator_headers(client) -> dict:
    response = client.post(
        "/api/auth/register",
        json={
            "full_name": "Test Operator",
            "email": "operator@test.local",
            "password": "Operator@12345",
        },
    )
    assert response.status_code == 201, response.text
    return {"Authorization": f"Bearer {response.json()['data']['access_token']}"}
