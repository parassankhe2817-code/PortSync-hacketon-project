"""Idempotent PostgreSQL initialisation and seeding for PortSync."""

from __future__ import annotations

import sys
from pathlib import Path

import psycopg2
from psycopg2.extensions import ISOLATION_LEVEL_AUTOCOMMIT
from sqlalchemy.engine import make_url

from app.config import settings
from app.security.passwords import hash_password

SCHEMA_PATH = Path(__file__).resolve().parent / "schema.sql"

TABLE_NAMES = [
    "app_user",
    "ship",
    "dock",
    "berth_assignment",
    "equipment",
    "crane",
    "vehicle",
    "driver",
    "warehouse",
    "container",
    "port_operation",
    "resource_assignment",
    "dispatch",
    "dispatch_container",
    "container_event",
    "maintenance",
    "alert",
    "simulation_log",
]

VIEW_NAMES = ["v_container_status", "v_resource_availability"]

INDEX_NAMES = [
    "idx_berth_dock_time",
    "idx_berth_ship",
    "idx_container_status",
    "idx_container_ship",
    "idx_container_warehouse",
    "idx_operation_status",
    "idx_operation_ship",
    "idx_assignment_equipment_status",
    "idx_assignment_operation",
    "idx_dispatch_status",
    "idx_event_container_time",
    "idx_maintenance_equipment_status",
    "idx_alert_status_severity",
    "idx_simulation_created",
]

EXPECTED_SEED_COUNTS = {
    "app_user": 2,
    "ship": 2,
    "dock": 3,
    "berth_assignment": 1,
    "equipment": 4,
    "crane": 2,
    "vehicle": 2,
    "driver": 2,
    "warehouse": 2,
    "container": 3,
    "port_operation": 2,
    "resource_assignment": 2,
    "dispatch": 1,
    "dispatch_container": 1,
    "container_event": 2,
    "maintenance": 1,
    "alert": 1,
    "simulation_log": 1,
}


def _connection_kwargs(database: str | None = None) -> dict:
    url = make_url(settings.database_url)
    return {
        "host": url.host or "localhost",
        "port": url.port or 5432,
        "user": url.username or "postgres",
        "password": url.password or "",
        "dbname": database or url.database or "portsync",
        "options": "-c timezone=UTC",
    }


def ensure_database_exists(verbose: bool = True) -> bool:
    """Create the target database when it does not exist. Returns True if created."""
    url = make_url(settings.database_url)
    target = url.database or "portsync"
    conn = psycopg2.connect(**_connection_kwargs("postgres"))
    conn.set_isolation_level(ISOLATION_LEVEL_AUTOCOMMIT)
    created = False
    try:
        with conn.cursor() as cur:
            cur.execute("SELECT 1 FROM pg_database WHERE datname = %s", (target,))
            if cur.fetchone() is None:
                cur.execute(f'CREATE DATABASE "{target}"')
                created = True
                if verbose:
                    print(f"[init] created database '{target}'")
    finally:
        conn.close()
    return created


def _read_schema() -> tuple[str, str]:
    sql = SCHEMA_PATH.read_text(encoding="utf-8")
    marker = "-- SAMPLE DATA"
    if marker not in sql:
        raise RuntimeError("schema.sql is missing the SAMPLE DATA marker")
    ddl, seed = sql.split(marker, 1)
    return ddl, seed


def _table_counts(conn) -> dict[str, int]:
    counts: dict[str, int] = {}
    with conn.cursor() as cur:
        for table in TABLE_NAMES:
            cur.execute(f'SELECT COUNT(*) FROM "{table}"')
            counts[table] = int(cur.fetchone()[0])
    return counts


def _build_seed_sql(seed_sql: str) -> str:
    admin_hash = hash_password(settings.dev_admin_password)
    manager_hash = hash_password(settings.dev_manager_password)
    if seed_sql.count("REPLACE_WITH_HASH") != 2:
        raise RuntimeError("expected exactly two password placeholders in seed data")
    seed_sql = seed_sql.replace("REPLACE_WITH_HASH", admin_hash, 1)
    seed_sql = seed_sql.replace("REPLACE_WITH_HASH", manager_hash, 1)
    return seed_sql


def seed_if_empty(conn, verbose: bool = True) -> bool:
    """Seed sample rows only when every one of the 18 tables is empty."""
    counts = _table_counts(conn)
    if any(counts.values()):
        if verbose:
            print("[init] existing data found - seeding skipped (database preserved)")
        return False

    _, seed_sql = _read_schema()
    with conn.cursor() as cur:
        cur.execute(_build_seed_sql(seed_sql))
    conn.commit()
    if verbose:
        print("[init] sample data inserted")
    return True


def verify_schema(conn) -> dict:
    with conn.cursor() as cur:
        cur.execute(
            """
            SELECT table_name FROM information_schema.tables
            WHERE table_schema = 'public' AND table_type = 'BASE TABLE'
            """
        )
        tables = {row[0] for row in cur.fetchall()}
        cur.execute(
            """
            SELECT table_name FROM information_schema.views
            WHERE table_schema = 'public'
            """
        )
        views = {row[0] for row in cur.fetchall()}
        cur.execute(
            """
            SELECT indexname FROM pg_indexes
            WHERE schemaname = 'public'
            """
        )
        indexes = {row[0] for row in cur.fetchall()}
        cur.execute("SHOW server_version")
        version = cur.fetchone()[0]

    missing_tables = [t for t in TABLE_NAMES if t not in tables]
    missing_views = [v for v in VIEW_NAMES if v not in views]
    missing_indexes = [i for i in INDEX_NAMES if i not in indexes]
    return {
        "tables_found": len([t for t in TABLE_NAMES if t in tables]),
        "views_found": len([v for v in VIEW_NAMES if v in views]),
        "indexes_found": len([i for i in INDEX_NAMES if i in indexes]),
        "missing_tables": missing_tables,
        "missing_views": missing_views,
        "missing_indexes": missing_indexes,
        "server_version": version,
        "counts": _table_counts(conn),
    }


def initialize_database(verbose: bool = True) -> dict:
    """Create database if needed, apply DDL, seed once, and verify."""
    ensure_database_exists(verbose=verbose)
    ddl, _ = _read_schema()
    conn = psycopg2.connect(**_connection_kwargs())
    try:
        with conn.cursor() as cur:
            cur.execute(ddl)
        conn.commit()
        seeded = seed_if_empty(conn, verbose=verbose)
        report = verify_schema(conn)
        report["seeded"] = seeded
        if verbose:
            print(
                "[init] verified: "
                f"{report['tables_found']}/18 tables, "
                f"{report['views_found']}/2 views, "
                f"{report['indexes_found']}/14 indexes"
            )
            if report["missing_tables"] or report["missing_views"] or report["missing_indexes"]:
                print(
                    "[init] MISSING ->",
                    report["missing_tables"],
                    report["missing_views"],
                    report["missing_indexes"],
                )
            print("[init] row counts:", report["counts"])
        return report
    finally:
        conn.close()


def main() -> int:
    report = initialize_database(verbose=True)
    ok = (
        not report["missing_tables"]
        and not report["missing_views"]
        and not report["missing_indexes"]
    )
    if ok:
        print("[init] database ready")
        print(f"[init] development admin    : admin@portsync.local / {settings.dev_admin_password}")
        print(f"[init] development manager  : manager@portsync.local / {settings.dev_manager_password}")
        return 0
    print("[init] database verification failed", file=sys.stderr)
    return 1


if __name__ == "__main__":
    raise SystemExit(main())
