"""PortSync end-to-end simulator.

Drives a live PortSync API through a realistic ship-to-dispatch flow:

    ship arrival -> dock recommendation -> workflow approval -> operation
    -> crane assignment -> containers -> warehouse -> dispatch -> delivery
    -> alerts -> digital twin -> what-if crane failure simulation

The simulator talks to the running backend over HTTP, so start the API first:

    cd backend
    .\\.venv\\Scripts\\python.exe -m uvicorn app.main:app --port 8000

Then run:

    .\\.venv\\Scripts\\python.exe ..\\simulation\\port_simulator.py

Use --scenario flow to skip the what-if simulation, or --scenario simulation
to run only the failure scenario. The script writes real rows to the database;
use a development database, not production.
"""

from __future__ import annotations

import argparse
import json
import sys
from datetime import datetime, timedelta, timezone

import httpx

DEFAULT_BASE_URL = "http://127.0.0.1:8000"


class ApiError(RuntimeError):
    """Raised when the API returns success=false."""

    def __init__(self, status_code: int, code: str, message: str) -> None:
        self.status_code = status_code
        self.code = code
        self.message = message
        super().__init__(f"HTTP {status_code} [{code}] {message}")


def utcnow() -> datetime:
    """Naive UTC, matching how the backend stores timestamps."""
    return datetime.now(timezone.utc).replace(tzinfo=None)


def iso(value: datetime) -> str:
    return value.replace(microsecond=0).isoformat()


class Api:
    def __init__(self, base_url: str) -> None:
        self.client = httpx.Client(base_url=base_url.rstrip("/"), timeout=30.0)
        self.token: str | None = None

    def close(self) -> None:
        self.client.close()

    def _headers(self) -> dict:
        return {"Authorization": f"Bearer {self.token}"} if self.token else {}

    def call(self, method: str, path: str, **kwargs):
        response = self.client.request(method, path, headers=self._headers(), **kwargs)
        try:
            payload = response.json()
        except ValueError as exc:  # pragma: no cover - non-JSON error page
            raise ApiError(response.status_code, "NON_JSON", response.text[:200]) from exc
        if response.status_code >= 400 or payload.get("success") is False:
            error = payload.get("error") or {}
            raise ApiError(
                response.status_code,
                error.get("code", "UNKNOWN"),
                error.get("message", "Request failed."),
            )
        return payload.get("data")

    def get(self, path: str):
        return self.call("GET", path)

    def post(self, path: str, body=None):
        return self.call("POST", path, json=body)

    def patch(self, path: str, body=None):
        return self.call("PATCH", path, json=body)

    def login(self, email: str, password: str) -> dict:
        data = self.post("/api/auth/login", {"email": email, "password": password})
        self.token = data["access_token"]
        return data


def section(title: str) -> None:
    print()
    print(f"== {title} " + "=" * max(0, 68 - len(title)))


def step(message: str) -> None:
    print(f"  - {message}")


def brief(value, keys: list[str]) -> dict:
    if not isinstance(value, dict):
        return {"value": value}
    return {key: value.get(key) for key in keys if key in value}


def login(api: Api, email: str, password: str) -> None:
    section("Authentication")
    profile = api.login(email, password)
    step(f"logged in as {profile['user']['full_name']} ({profile['user']['role']})")


def show_dashboard(api: Api, label: str) -> dict:
    section(label)
    data = api.get("/api/dashboard")
    step(
        "ships={total} docks={docks} cranes={cranes} vehicles={vehicles} "
        "containers={containers} warehouse_capacity={capacity} TEU".format(
            total=data["ships"]["total"],
            docks=data["docks"]["total"],
            cranes=data["cranes"]["total"],
            vehicles=data["vehicles"]["total"],
            containers=data["containers"]["total"],
            capacity=data["warehouses"]["total_capacity_teu"],
        )
    )
    return data


def create_ship(api: Api) -> dict:
    section("Ship arrival")
    stamp = utcnow().strftime("%Y%m%d%H%M%S")
    ship = api.post(
        "/api/ships",
        {
            "ship_name": f"SIM VESSEL {stamp}",
            "imo_number": f"SIM{stamp}",
            "ship_type": "CONTAINER",
            "length_m": 185.0,
            "draft_m": 9.5,
            "cargo_capacity_teu": 1400,
            "priority": "HIGH",
            "status": "EXPECTED",
        },
    )
    step(f"created ship {ship['ship_id']} ({ship['ship_name']}, IMO {ship['imo_number']})")
    ship = api.post(f"/api/ships/{ship['ship_id']}/arrival")
    step(f"registered arrival; status={ship['status']}")
    return ship


def recommend_and_approve(api: Api, ship: dict) -> None:
    section("Dock recommendation and workflow approval")
    dock = api.get(f"/api/recommendations/dock/{ship['ship_id']}")
    recommended = dock.get("recommended") or {}
    step(
        f"dock step: availability={dock.get('availability')} "
        f"recommended={recommended.get('dock_name')} (id={recommended.get('dock_id')}) "
        f"score={dock.get('allocation_score')}"
    )

    plan = api.get(f"/api/recommendations/workflow/{ship['ship_id']}")
    step(f"workflow summary: {json.dumps(plan.get('summary', {}), default=str)}")
    for name, value in plan.get("steps", {}).items():
        rec = value.get("recommended") or {}
        step(
            f"  {name:<10} availability={str(value.get('availability')):<5} "
            f"recommended={json.dumps(rec, default=str)[:110]}"
        )

    approval = {
        "create_berth": True,
        "create_assignments": False,
        "assign_warehouse": False,
        "create_dispatch": False,
        "remarks": "PortSync simulator approval",
    }
    try:
        applied = api.post(f"/api/recommendations/workflow/{ship['ship_id']}/approve", approval)
    except ApiError as exc:
        if exc.code not in {"NO_DOCK_AVAILABLE", "BERTH_OVERLAP", "DOCK_UNAVAILABLE"}:
            raise
        step(f"berth not created ({exc.code}); continuing without a berth")
        approval["create_berth"] = False
        applied = api.post(f"/api/recommendations/workflow/{ship['ship_id']}/approve", approval)
    for action in applied.get("applied", []):
        step(f"applied: {action['action']} {json.dumps(action, default=str)}")


def create_operation(api: Api, ship: dict) -> dict:
    section("Port operation")
    start = utcnow() + timedelta(days=30)
    operation = api.post(
        "/api/operations",
        {
            "ship_id": ship["ship_id"],
            "operation_type": "UNLOADING",
            "description": "Simulated container discharge",
            "scheduled_start": iso(start),
            "scheduled_end": iso(start + timedelta(hours=2)),
            "status": "PENDING",
        },
    )
    step(
        f"created operation {operation['operation_id']} "
        f"({operation['operation_type']}, {operation['status']})"
    )
    return operation


def recommend_resources(api: Api, operation: dict) -> None:
    section("Resource recommendations")
    for resource, path in (
        ("crane", f"/api/recommendations/crane/{operation['operation_id']}"),
        ("vehicle", f"/api/recommendations/vehicle/{operation['operation_id']}"),
        ("driver", f"/api/recommendations/driver/{operation['operation_id']}"),
    ):
        data = api.get(path)
        step(
            f"{resource:<8} availability={data.get('availability')} "
            f"recommended={json.dumps(data.get('recommended') or {}, default=str)[:120]}"
        )


def create_assignment(api: Api, operation: dict) -> dict:
    section("Crane assignment")
    # Deliberately use crane 1 so crane 2 stays AVAILABLE for the what-if
    # crane-failure scenario later in the run.
    assignment = api.post(
        "/api/assignments",
        {"operation_id": operation["operation_id"], "equipment_id": 1},
    )
    step(
        f"assigned crane equipment 1 to operation {operation['operation_id']} "
        f"(assignment {assignment['assignment_id']}, score={assignment['allocation_score']})"
    )
    return assignment


def create_containers(api: Api, ship: dict) -> list[dict]:
    section("Containers and warehouse")
    created = []
    for index, weight in ((1, 12.0), (2, 16.0)):
        container = api.post(
            "/api/containers",
            {
                "container_number": f"SIMU{ship['ship_id']:04d}{index}",
                "ship_id": ship["ship_id"],
                "container_size": "20FT",
                "container_type": "GENERAL",
                "weight_tonnes": weight,
                "priority": "HIGH",
                "current_location": f"{ship['ship_name']} deck",
                "status": "ON_SHIP",
            },
        )
        moved = api.post(
            f"/api/containers/{container['container_id']}/move",
            {
                "status": "IN_YARD",
                "current_location": "Yard 1",
                "event_type": "UNLOADED",
                "remarks": "Discharged by the PortSync simulator",
            },
        )
        stored = api.post(
            f"/api/containers/{container['container_id']}/warehouse",
            {"warehouse_id": 1, "remarks": "Simulator storage"},
        )
        step(
            f"container {stored['container_id']} {stored['container_number']} "
            f"{weight}t -> {moved['status']} -> {stored['status']} "
            f"(warehouse {stored.get('warehouse_id')})"
        )
        created.append(stored)
    return created


def prepare_driver(api: Api) -> dict:
    section("Driver shift")
    drivers = api.get("/api/drivers")
    if not drivers:
        raise RuntimeError("No drivers are available in the database.")
    driver = next((d for d in drivers if d["duty_status"] != "OFF_DUTY"), drivers[0])
    driver = api.patch(
        f"/api/drivers/{driver['driver_id']}",
        {"shift_start": "00:00:00", "shift_end": "23:59:59"},
    )
    step(
        f"driver {driver['driver_id']} {driver['driver_name']} shift widened to "
        f"{driver['shift_start']}-{driver['shift_end']} for the demo"
    )
    return driver


def create_dispatch(api: Api, containers: list[dict], driver: dict) -> dict:
    section("Dispatch")
    now = utcnow()
    dispatch = api.post(
        "/api/dispatch",
        {
            "vehicle_id": 3,
            "driver_id": driver["driver_id"],
            "destination": "Simulated Distribution Centre",
            "dispatch_time": iso(now),
            "expected_delivery": iso(now + timedelta(hours=4)),
            "status": "PLANNED",
            "container_ids": [c["container_id"] for c in containers],
        },
    )
    step(
        f"created dispatch {dispatch['dispatch_id']} with vehicle 3 and driver "
        f"{driver['driver_id']} carrying {len(containers)} containers"
    )
    dispatch = api.post(
        f"/api/dispatch/{dispatch['dispatch_id']}/status", {"status": "IN_TRANSIT"}
    )
    step(f"dispatch {dispatch['dispatch_id']} -> {dispatch['status']}")
    dispatch = api.post(
        f"/api/dispatch/{dispatch['dispatch_id']}/status", {"status": "DELIVERED"}
    )
    step(f"dispatch {dispatch['dispatch_id']} -> {dispatch['status']}")
    return dispatch


def run_alerts_and_twin(api: Api) -> None:
    section("Alerts and digital twin")
    generated = api.post("/api/alerts/generate")
    step(f"alert generation created {generated.get('created_count', 0)} new alert(s)")
    open_alerts = api.get("/api/alerts?status=OPEN")
    step(f"{len(open_alerts)} open alert(s) currently recorded")

    twin = api.get("/api/digital-twin/summary")
    step(f"digital twin summary: {json.dumps(twin, default=str)[:400]}")


def run_simulation(api: Api) -> None:
    section("What-if simulation: crane 1 failure")
    simulation = api.post(
        "/api/simulations",
        {
            "simulation_type": "CRANE_FAILURE",
            "scenario_description": "Simulator: gantry crane 1 fails during discharge.",
            "affected_equipment_id": 1,
        },
    )
    step(
        f"created simulation {simulation['simulation_id']} "
        f"(delay={simulation['estimated_delay_minutes']} min, "
        f"status={simulation['status']})"
    )
    step(f"recommended action: {simulation['recommended_action']}")

    api.patch(f"/api/simulations/{simulation['simulation_id']}/status", {"status": "APPROVED"})
    step("simulation approved")
    try:
        result = api.post(f"/api/simulations/{simulation['simulation_id']}/apply")
    except ApiError as exc:
        step(f"apply skipped ({exc.code}): {exc.message}")
        return
    for applied in result.get("applied_steps", []):
        step(f"applied: {json.dumps(applied, default=str)}")


def parse_args(argv: list[str]) -> argparse.Namespace:
    parser = argparse.ArgumentParser(description="PortSync end-to-end simulator")
    parser.add_argument("--base-url", default=DEFAULT_BASE_URL, help="API base URL")
    parser.add_argument("--email", default="admin@portsync.local")
    parser.add_argument("--password", default="Admin@12345")
    parser.add_argument(
        "--scenario",
        choices=["full", "flow", "simulation"],
        default="full",
        help="full = flow + simulation, flow = ship-to-delivery only, simulation = what-if only",
    )
    return parser.parse_args(argv)


def main(argv: list[str] | None = None) -> int:
    args = parse_args(argv or sys.argv[1:])
    api = Api(args.base_url)
    try:
        section("Health")
        health = api.get("/api/health")
        step(f"API {health['status']} (database={health['database']}, version={health['version']})")

        login(api, args.email, args.password)
        show_dashboard(api, "Dashboard before")

        if args.scenario in {"full", "flow"}:
            ship = create_ship(api)
            recommend_and_approve(api, ship)
            operation = create_operation(api, ship)
            recommend_resources(api, operation)
            create_assignment(api, operation)
            containers = create_containers(api, ship)
            driver = prepare_driver(api)
            create_dispatch(api, containers, driver)
            run_alerts_and_twin(api)

        if args.scenario in {"full", "simulation"}:
            run_simulation(api)

        show_dashboard(api, "Dashboard after")
        print()
        print("Simulation completed successfully.")
        return 0
    except ApiError as exc:
        print(f"\nAPI error: {exc}", file=sys.stderr)
        return 1
    except httpx.HTTPError as exc:
        print(f"\nCould not reach the API at {args.base_url}: {exc}", file=sys.stderr)
        print("Start it with: python -m uvicorn app.main:app --port 8000", file=sys.stderr)
        return 1
    finally:
        api.close()


if __name__ == "__main__":
    raise SystemExit(main())
