"""Database schema and core CRUD/lifecycle tests."""

from __future__ import annotations

from datetime import datetime, timedelta, timezone

import psycopg2

from app.database.initialization import _connection_kwargs, verify_schema

ISO = "%Y-%m-%dT%H:%M:%SZ"


def _iso(moment: datetime) -> str:
    return moment.strftime(ISO)


def _future(hours: int) -> datetime:
    return datetime.now(timezone.utc) + timedelta(hours=hours)


def test_schema_has_18_tables_2_views_14_indexes():
    conn = psycopg2.connect(**_connection_kwargs())
    try:
        report = verify_schema(conn)
    finally:
        conn.close()
    assert report["tables_found"] == 18
    assert report["views_found"] == 2
    assert report["indexes_found"] == 14
    assert report["missing_tables"] == []
    assert report["missing_views"] == []
    assert report["missing_indexes"] == []


def test_list_and_paginate_ships(client, admin_headers):
    response = client.get("/api/ships?page=1&page_size=1", headers=admin_headers)
    assert response.status_code == 200
    body = response.json()
    assert len(body["data"]) == 1
    assert body["meta"]["pagination"]["total"] == 2
    assert body["meta"]["pagination"]["has_next"] is True


def test_ship_create_duplicate_imo_and_detail(client, admin_headers):
    payload = {
        "ship_name": "MV Test Runner",
        "imo_number": "IMO9009999",
        "ship_type": "CARGO",
        "length_m": 150.5,
        "draft_m": 8.0,
        "cargo_capacity_teu": 1200,
        "priority": "NORMAL",
    }
    created = client.post("/api/ships", headers=admin_headers, json=payload)
    assert created.status_code == 201, created.text
    ship_id = created.json()["data"]["ship_id"]

    duplicate = client.post("/api/ships", headers=admin_headers, json=payload)
    assert duplicate.status_code == 409
    assert duplicate.json()["error"]["code"] == "DUPLICATE_IMO"

    detail = client.get(f"/api/ships/{ship_id}", headers=admin_headers)
    assert detail.status_code == 200
    assert detail.json()["data"]["containers"] == []


def test_ship_arrival_and_invalid_transition(client, admin_headers):
    arrival = client.post("/api/ships/2/arrival", headers=admin_headers)
    assert arrival.status_code == 200
    assert arrival.json()["data"]["status"] == "WAITING"

    invalid = client.patch(
        "/api/ships/2/status", headers=admin_headers, json={"status": "DOCKED"}
    )
    assert invalid.status_code == 200
    assert invalid.json()["data"]["status"] == "DOCKED"

    back = client.patch(
        "/api/ships/2/status", headers=admin_headers, json={"status": "EXPECTED"}
    )
    assert back.status_code == 409
    assert back.json()["error"]["code"] == "INVALID_SHIP_TRANSITION"


def test_dock_availability_and_occupancy(client, admin_headers):
    availability = client.get("/api/docks/1/availability", headers=admin_headers)
    assert availability.status_code == 200
    assert availability.json()["data"]["available"] is True

    occupancy = client.get("/api/docks/1/occupancy", headers=admin_headers)
    assert occupancy.status_code == 200
    assert occupancy.json()["data"]["berth_counts"]["PLANNED"] == 1


def test_berth_overlap_is_rejected(client, admin_headers):
    response = client.post(
        "/api/berths",
        headers=admin_headers,
        json={
            "ship_id": 2,
            "dock_id": 1,
            "planned_start": _iso(_future(1)),
            "planned_end": _iso(_future(2)),
        },
    )
    assert response.status_code == 409
    assert response.json()["error"]["code"] == "BERTH_OVERLAP"


def test_berth_lifecycle(client, admin_headers):
    created = client.post(
        "/api/berths",
        headers=admin_headers,
        json={
            "ship_id": 2,
            "dock_id": 2,
            "planned_start": _iso(_future(1)),
            "planned_end": _iso(_future(2)),
        },
    )
    assert created.status_code == 201, created.text
    berth_id = created.json()["data"]["berth_assignment_id"]

    activated = client.post(f"/api/berths/{berth_id}/activate", headers=admin_headers)
    assert activated.status_code == 200
    assert activated.json()["data"]["status"] == "ACTIVE"

    dock = client.get("/api/docks/2", headers=admin_headers)
    assert dock.json()["data"]["status"] == "OCCUPIED"

    completed = client.post(
        f"/api/berths/{berth_id}/complete",
        headers=admin_headers,
        json={"ship_status": "OPERATING"},
    )
    assert completed.status_code == 200
    assert completed.json()["data"]["status"] == "COMPLETED"

    dock = client.get("/api/docks/2", headers=admin_headers)
    assert dock.json()["data"]["status"] == "AVAILABLE"


def test_container_warehouse_assignment_updates_capacity(client, admin_headers):
    before = client.get("/api/warehouses/1/capacity", headers=admin_headers).json()["data"]
    created = client.post(
        "/api/containers",
        headers=admin_headers,
        json={
            "container_number": "TEST1234567",
            "ship_id": 1,
            "warehouse_id": 1,
            "container_size": "40FT",
            "container_type": "GENERAL",
            "weight_tonnes": 15.0,
            "priority": "HIGH",
        },
    )
    assert created.status_code == 201, created.text
    container_id = created.json()["data"]["container_id"]

    after = client.get("/api/warehouses/1/capacity", headers=admin_headers).json()["data"]
    assert after["occupied_capacity_teu"] == before["occupied_capacity_teu"] + 2

    tracking = client.get(f"/api/containers/{container_id}/track", headers=admin_headers)
    assert tracking.status_code == 200
    assert len(tracking.json()["data"]["events"]) >= 1

    removed = client.delete(f"/api/containers/{container_id}/warehouse", headers=admin_headers)
    assert removed.status_code == 200
    released = client.get("/api/warehouses/1/capacity", headers=admin_headers).json()["data"]
    assert released["occupied_capacity_teu"] == before["occupied_capacity_teu"]


def test_operation_lifecycle(client, admin_headers):
    created = client.post(
        "/api/operations",
        headers=admin_headers,
        json={
            "ship_id": 2,
            "operation_type": "LOADING",
            "description": "Load test cargo",
            "scheduled_start": _iso(_future(1)),
            "scheduled_end": _iso(_future(3)),
        },
    )
    assert created.status_code == 201, created.text
    operation_id = created.json()["data"]["operation_id"]

    started = client.post(f"/api/operations/{operation_id}/start", headers=admin_headers)
    assert started.status_code == 200
    assert started.json()["data"]["status"] == "IN_PROGRESS"

    progress = client.get(f"/api/operations/{operation_id}/progress", headers=admin_headers)
    assert progress.status_code == 200
    assert 0 <= progress.json()["data"]["progress_percent"] <= 100

    completed = client.post(f"/api/operations/{operation_id}/complete", headers=admin_headers)
    assert completed.status_code == 200
    assert completed.json()["data"]["status"] == "COMPLETED"


def test_assignment_lifecycle(client, admin_headers):
    created = client.post(
        "/api/assignments",
        headers=admin_headers,
        json={"operation_id": 2, "equipment_id": 2},
    )
    assert created.status_code == 201, created.text
    assignment_id = created.json()["data"]["assignment_id"]

    activated = client.post(f"/api/assignments/{assignment_id}/activate", headers=admin_headers)
    assert activated.status_code == 200
    assert activated.json()["data"]["status"] == "ACTIVE"

    crane = client.get("/api/cranes/2", headers=admin_headers)
    assert crane.json()["data"]["status"] == "BUSY"

    completed = client.post(f"/api/assignments/{assignment_id}/complete", headers=admin_headers)
    assert completed.status_code == 200
    crane = client.get("/api/cranes/2", headers=admin_headers)
    assert crane.json()["data"]["status"] == "AVAILABLE"


def _open_driver_shift(client, headers) -> None:
    response = client.patch(
        "/api/drivers/1",
        headers=headers,
        json={"shift_start": "00:00:00", "shift_end": "23:59:59"},
    )
    assert response.status_code == 200, response.text


def test_dispatch_flow_and_container_sync(client, admin_headers):
    _open_driver_shift(client, admin_headers)
    created = client.post(
        "/api/dispatch",
        headers=admin_headers,
        json={
            "vehicle_id": 3,
            "driver_id": 1,
            "destination": "Test Distribution Centre",
            "container_ids": [3],
        },
    )
    assert created.status_code == 201, created.text
    dispatch_id = created.json()["data"]["dispatch_id"]

    in_transit = client.post(
        f"/api/dispatch/{dispatch_id}/status",
        headers=admin_headers,
        json={"status": "IN_TRANSIT"},
    )
    assert in_transit.status_code == 200
    container = client.get("/api/containers/3", headers=admin_headers).json()["data"]
    assert container["status"] == "IN_TRANSIT"

    delivered = client.post(
        f"/api/dispatch/{dispatch_id}/status",
        headers=admin_headers,
        json={"status": "DELIVERED"},
    )
    assert delivered.status_code == 200
    container = client.get("/api/containers/3", headers=admin_headers).json()["data"]
    assert container["status"] == "DELIVERED"
    assert container["current_location"] == "Test Distribution Centre"


def test_dispatch_load_capacity_is_enforced(client, admin_headers):
    _open_driver_shift(client, admin_headers)
    response = client.post(
        "/api/dispatch",
        headers=admin_headers,
        json={
            "vehicle_id": 3,
            "driver_id": 1,
            "destination": "Overload attempt",
            "container_ids": [1, 3],
        },
    )
    assert response.status_code == 409
    assert response.json()["error"]["code"] == "DISPATCH_LOAD_EXCEEDED"


def test_maintenance_lifecycle(client, admin_headers):
    created = client.post(
        "/api/maintenance",
        headers=admin_headers,
        json={"equipment_id": 2, "issue_description": "Hydraulic pressure drop"},
    )
    assert created.status_code == 201, created.text
    maintenance_id = created.json()["data"]["maintenance_id"]
    assert created.json()["data"]["status"] == "REPORTED"

    started = client.post(f"/api/maintenance/{maintenance_id}/start", headers=admin_headers)
    assert started.status_code == 200
    crane = client.get("/api/cranes/2", headers=admin_headers).json()["data"]
    assert crane["status"] == "MAINTENANCE"

    completed = client.post(
        f"/api/maintenance/{maintenance_id}/complete",
        headers=admin_headers,
        json={"restored_health_score": 90},
    )
    assert completed.status_code == 200
    assert completed.json()["data"]["status"] == "COMPLETED"
    crane = client.get("/api/cranes/2", headers=admin_headers).json()["data"]
    assert crane["status"] == "AVAILABLE"
    assert crane["health_score"] == 90.0


def test_alert_generation_acknowledge_and_resolve(client, admin_headers, manager_headers):
    generated = client.post("/api/alerts/generate", headers=admin_headers)
    assert generated.status_code == 200
    assert generated.json()["data"]["created_count"] >= 1

    alerts = client.get("/api/alerts?status=OPEN", headers=admin_headers).json()["data"]
    assert alerts
    alert_id = alerts[0]["alert_id"]

    acknowledged = client.post(f"/api/alerts/{alert_id}/acknowledge", headers=admin_headers)
    assert acknowledged.status_code == 200
    assert acknowledged.json()["data"]["status"] == "ACKNOWLEDGED"

    resolved = client.post(f"/api/alerts/{alert_id}/resolve", headers=manager_headers)
    assert resolved.status_code == 200
    assert resolved.json()["data"]["status"] == "RESOLVED"


def test_not_found_error_envelope(client, admin_headers):
    response = client.get("/api/ships/999999", headers=admin_headers)
    assert response.status_code == 404
    body = response.json()
    assert body["success"] is False
    assert body["error"]["code"] == "NOT_FOUND"
