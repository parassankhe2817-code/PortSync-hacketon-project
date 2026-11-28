"""Pytest fixtures: isolated PostgreSQL test database + seeded application."""

from __future__ import annotations

import os
from pathlib import Path

TEST_DATABASE_URL = (
    "postgresql+psycopg2://postgres:Parassankhe%402817@localhost:5432/portsync_test"
)
os.environ["DATABASE_URL"] = TEST_DATABASE_URL
os.environ["JWT_SECRET_KEY"] = "portsync-test-secret"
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
