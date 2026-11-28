"""Recommendations, simulations, dashboard, twin and WebSocket tests."""

from __future__ import annotations

import pytest
from starlette.websockets import WebSocketDisconnect

from app.config import settings


def test_dock_recommendation_is_read_only(client, admin_headers):
    before = client.get("/api/berths?status=PLANNED", headers=admin_headers).json()["data"]
    response = client.get("/api/recommendations/dock/2", headers=admin_headers)
    assert response.status_code == 200, response.text
    data = response.json()["data"]
    assert data["step"] == "DOCK"
    assert data["recommended"]["dock_id"] == 2
    assert data["availability"] is True
    assert data["alternatives"]
    after = client.get("/api/berths?status=PLANNED", headers=admin_headers).json()["data"]
    assert len(after) == len(before)


def test_crane_and_vehicle_recommendations(client, admin_headers):
    crane = client.get("/api/recommendations/crane/2", headers=admin_headers)
    assert crane.status_code == 200
    assert crane.json()["data"]["recommended"]["equipment_id"] == 2

    vehicle = client.get("/api/recommendations/vehicle/2", headers=admin_headers)
    assert vehicle.status_code == 200
    assert vehicle.json()["data"]["step"] == "VEHICLE"

    driver = client.get("/api/recommendations/driver/2", headers=admin_headers)
    assert driver.status_code == 200
    assert driver.json()["data"]["step"] == "DRIVER"


def test_end_to_end_workflow_plan(client, admin_headers):
    response = client.get("/api/recommendations/workflow/1", headers=admin_headers)
    assert response.status_code == 200, response.text
    data = response.json()["data"]
    assert set(data["steps"]) == {
        "dock",
        "crane",
        "vehicle",
        "driver",
        "warehouse",
        "dispatch",
    }
    assert data["summary"]["total_steps"] == 6
    assert data["ship"]["ship_id"] == 1


def test_workflow_approval_creates_berth(client, manager_headers):
    response = client.post(
        "/api/recommendations/workflow/2/approve",
        headers=manager_headers,
        json={
            "create_assignments": False,
            "assign_warehouse": False,
            "create_dispatch": False,
        },
    )
    assert response.status_code == 200, response.text
    applied = response.json()["data"]["applied"]
    assert any(item["action"] == "BERTH_CREATED" for item in applied)

    berths = client.get("/api/berths?ship_id=2", headers=manager_headers).json()["data"]
    assert len(berths) == 1
    assert berths[0]["dock_id"] == 2


def test_simulation_requires_approval_then_applies(client, admin_headers, manager_headers):
    created = client.post(
        "/api/simulations",
        headers=admin_headers,
        json={
            "simulation_type": "CRANE_FAILURE",
            "scenario_description": "Crane 101 fails during unloading",
            "affected_equipment_id": 1,
        },
    )
    assert created.status_code == 201, created.text
    simulation = created.json()["data"]
    assert simulation["status"] == "CREATED"
    assert simulation["estimated_delay_minutes"] > 0
    simulation_id = simulation["simulation_id"]

    blocked = client.post(f"/api/simulations/{simulation_id}/apply", headers=manager_headers)
    assert blocked.status_code == 409
    assert blocked.json()["error"]["code"] == "SIMULATION_NOT_APPROVED"

    approved = client.patch(
        f"/api/simulations/{simulation_id}/status",
        headers=manager_headers,
        json={"status": "APPROVED"},
    )
    assert approved.status_code == 200

    applied = client.post(f"/api/simulations/{simulation_id}/apply", headers=manager_headers)
    assert applied.status_code == 200, applied.text
    steps = applied.json()["data"]["applied_steps"]
    assert any(step["action"] == "REASSIGN_EQUIPMENT" for step in steps)

    assignment = client.get("/api/assignments/1", headers=manager_headers).json()["data"]
    assert assignment["equipment_id"] == 2


def test_simulation_type_must_match_equipment(client, admin_headers):
    response = client.post(
        "/api/simulations",
        headers=admin_headers,
        json={
            "simulation_type": "VEHICLE_FAILURE",
            "scenario_description": "Wrong equipment type",
            "affected_equipment_id": 1,
        },
    )
    assert response.status_code == 409
    assert response.json()["error"]["code"] == "EQUIPMENT_TYPE_MISMATCH"


def test_dashboard_uses_live_database_counts(client, admin_headers):
    response = client.get("/api/dashboard", headers=admin_headers)
    assert response.status_code == 200, response.text
    data = response.json()["data"]
    assert data["ships"]["total"] == 2
    assert data["docks"]["total"] == 3
    assert data["cranes"]["total"] == 2
    assert data["containers"]["total"] == 3
    assert data["warehouses"]["total_capacity_teu"] == 8000
    assert "crane_utilization" in data["charts"]


def test_digital_twin_state(client, admin_headers):
    response = client.get("/api/digital-twin/state", headers=admin_headers)
    assert response.status_code == 200, response.text
    state = response.json()["data"]
    assert state["counts"]["ships"] == 2
    assert state["counts"]["docks"] == 3
    assert len(state["docks"]) == 3
    assert all("current_ship" in dock for dock in state["docks"])


def test_websocket_stream(client):
    login = client.post(
        "/api/auth/login",
        json={"email": "admin@portsync.local", "password": settings.dev_admin_password},
    ).json()
    token = login["data"]["access_token"]

    with client.websocket_connect(f"/ws/portsync?token={token}") as websocket:
        connected = websocket.receive_json()
        assert connected["event"] == "connected"
        assert connected["data"]["role"] == "ADMIN"
        websocket.send_text("ping")
        pong = websocket.receive_json()
        assert pong["event"] == "pong"


def test_websocket_requires_token(client):
    with pytest.raises(WebSocketDisconnect):
        with client.websocket_connect("/ws/portsync") as websocket:
            websocket.receive_json()
