"""Authentication, health and authorization tests."""

from __future__ import annotations

from app.config import settings


def test_health_and_root(client):
    health = client.get("/api/health")
    assert health.status_code == 200
    assert health.json()["data"]["database"] == "up"

    root = client.get("/")
    assert root.status_code == 200
    assert root.json()["data"]["websocket"] == "/ws/portsync"


def test_login_success_and_profile(client):
    response = client.post(
        "/api/auth/login",
        json={"email": "admin@portsync.local", "password": settings.dev_admin_password},
    )
    assert response.status_code == 200, response.text
    payload = response.json()["data"]
    assert payload["token_type"] == "bearer"
    assert payload["user"]["role"] == "ADMIN"

    headers = {"Authorization": f"Bearer {payload['access_token']}"}
    profile = client.get("/api/auth/profile", headers=headers)
    assert profile.status_code == 200
    assert profile.json()["data"]["email"] == "admin@portsync.local"


def test_login_wrong_password_is_rejected(client):
    response = client.post(
        "/api/auth/login",
        json={"email": "admin@portsync.local", "password": "definitely-wrong"},
    )
    assert response.status_code == 401
    assert response.json()["error"]["code"] == "INVALID_CREDENTIALS"


def test_protected_route_requires_token(client):
    response = client.get("/api/ships")
    assert response.status_code == 401
    assert response.json()["success"] is False


def test_register_and_duplicate_email(client):
    body = {
        "full_name": "New Operator",
        "email": "new.operator@test.local",
        "password": "Operator@12345",
    }
    first = client.post("/api/auth/register", json=body)
    assert first.status_code == 201, first.text
    assert first.json()["data"]["user"]["role"] == "OPERATOR"

    second = client.post("/api/auth/register", json=body)
    assert second.status_code == 409
    assert second.json()["error"]["code"] == "EMAIL_ALREADY_REGISTERED"


def test_operator_cannot_manage_docks(client, operator_headers):
    response = client.post(
        "/api/docks",
        headers=operator_headers,
        json={
            "dock_name": "Dock X",
            "location_description": "Test terminal",
            "max_ship_length_m": 200,
            "max_depth_m": 10,
        },
    )
    assert response.status_code == 403
    assert response.json()["error"]["code"] == "FORBIDDEN"
