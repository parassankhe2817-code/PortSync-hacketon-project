"""Dispatch scheduling with OR-Tools CP-SAT (road-only, no route coordinates)."""

from __future__ import annotations

from decimal import Decimal

from ortools.sat.python import cp_model
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.algorithms.common import clamp, priority_weight, recommendation
from app.config import settings
from app.models import Container, Dispatch, DispatchContainer, Driver, Equipment, Ship, Vehicle
from app.services.containers import container_on_any_dispatch
from app.utils.timeutils import utcnow, within_shift

ACTIVE_DISPATCH_STATUSES = ("PLANNED", "IN_TRANSIT", "DELAYED")


def _candidate_containers(db: Session, ship: Ship) -> list[Container]:
    containers = db.scalars(
        select(Container).where(
            Container.ship_id == ship.ship_id,
            Container.status != "DELIVERED",
        )
    ).all()
    return [c for c in containers if not container_on_any_dispatch(db, c.container_id)]


def _available_vehicles(db: Session, reserved: set[int]) -> list[tuple[Vehicle, Equipment]]:
    rows = db.execute(
        select(Vehicle, Equipment).join(Equipment, Equipment.equipment_id == Vehicle.equipment_id)
    ).all()
    result = []
    for vehicle, equipment in rows:
        if equipment.equipment_id in reserved:
            continue
        if equipment.status != "AVAILABLE":
            continue
        if float(equipment.health_score) < settings.low_health_threshold:
            continue
        if float(vehicle.fuel_level_percent) < settings.low_fuel_threshold:
            continue
        result.append((vehicle, equipment))
    return result


def _available_drivers(db: Session, reserved: set[int]) -> list[Driver]:
    now = utcnow()
    return [
        driver
        for driver in db.scalars(select(Driver).order_by(Driver.driver_id)).all()
        if driver.driver_id not in reserved
        and driver.duty_status == "AVAILABLE"
        and within_shift(driver.shift_start, driver.shift_end, now)
    ]


def recommend_dispatch(
    db: Session,
    ship: Ship,
    reserved_vehicle_ids: set[int] | None = None,
    reserved_driver_ids: set[int] | None = None,
) -> dict:
    reserved_vehicles = reserved_vehicle_ids or set()
    reserved_drivers = reserved_driver_ids or set()
    containers = _candidate_containers(db, ship)
    vehicles = _available_vehicles(db, reserved_vehicles)
    drivers = _available_drivers(db, reserved_drivers)

    if not vehicles or not drivers:
        candidates = []
        for vehicle, equipment in vehicles:
            candidates.append(
                {
                    "resource": {
                        "equipment_id": equipment.equipment_id,
                        "vehicle_number": vehicle.vehicle_number,
                        "load_capacity_tonnes": float(vehicle.load_capacity_tonnes),
                        "fuel_level_percent": float(vehicle.fuel_level_percent),
                    },
                    "score": 0.0,
                    "available": False,
                    "reason": "No available driver is on shift.",
                }
            )
        result = recommendation(
            "DISPATCH",
            candidates,
            reason="No available vehicle/driver pair exists for dispatch.",
            impact="Dispatch cannot start until a vehicle and on-shift driver are free.",
            conflicts=["Road-only dispatch requires a vehicle and driver."],
        )
        result["dispatch_plan"] = []
        return result

    # CP-SAT: assign containers to vehicles under load capacity, using at most
    # one driver per vehicle, maximizing priority-weighted loaded weight.
    model = cp_model.CpModel()
    x: dict[tuple[int, int], object] = {}
    used: dict[int, object] = {}
    for v_index, (vehicle, _equipment) in enumerate(vehicles):
        used[v_index] = model.new_bool_var(f"vehicle_{v_index}")
    for c_index, container in enumerate(containers):
        weight = int(round(float(container.weight_tonnes) * 100))
        for v_index, (vehicle, _equipment) in enumerate(vehicles):
            capacity = int(round(float(vehicle.load_capacity_tonnes) * 100))
            if weight <= capacity:
                x[c_index, v_index] = model.new_bool_var(f"x_{c_index}_{v_index}")
                model.add(x[c_index, v_index] <= used[v_index])
    for c_index in range(len(containers)):
        model.add(
            sum(x[c_index, v_index] for v_index in range(len(vehicles)) if (c_index, v_index) in x)
            <= 1
        )
    for v_index, (vehicle, _equipment) in enumerate(vehicles):
        capacity = int(round(float(vehicle.load_capacity_tonnes) * 100))
        terms = []
        for c_index, container in enumerate(containers):
            if (c_index, v_index) in x:
                weight = int(round(float(container.weight_tonnes) * 100))
                terms.append(weight * x[c_index, v_index])
        model.add(sum(terms) <= capacity * used[v_index])
    model.add(sum(used.values()) <= len(drivers))

    objective = []
    for (c_index, v_index), var in x.items():
        container = containers[c_index]
        objective.append(
            priority_weight(container.priority) * 1000 * var
            + int(round(float(container.weight_tonnes) * 10)) * var
        )
    for v_index, var in used.items():
        vehicle, _equipment = vehicles[v_index]
        objective.append(int(round(float(vehicle.load_capacity_tonnes))) * var)
    model.maximize(sum(objective))

    solver = cp_model.CpSolver()
    solver.parameters.max_time_in_seconds = 3.0
    solver.parameters.num_search_workers = 1
    status = solver.solve(model)

    assignments: list[dict] = []
    driver_pool = list(drivers)
    if status in (cp_model.OPTIMAL, cp_model.FEASIBLE):
        for v_index, (vehicle, equipment) in enumerate(vehicles):
            if solver.value(used[v_index]) != 1:
                continue
            loaded = [
                containers[c_index]
                for c_index in range(len(containers))
                if (c_index, v_index) in x and solver.value(x[c_index, v_index]) == 1
            ]
            if not loaded:
                continue
            driver = driver_pool.pop(0) if driver_pool else None
            if driver is None:
                continue
            total_weight = sum(float(c.weight_tonnes) for c in loaded)
            assignments.append(
                {
                    "vehicle": {
                        "equipment_id": equipment.equipment_id,
                        "vehicle_number": vehicle.vehicle_number,
                        "load_capacity_tonnes": float(vehicle.load_capacity_tonnes),
                        "fuel_level_percent": float(vehicle.fuel_level_percent),
                    },
                    "driver": {
                        "driver_id": driver.driver_id,
                        "driver_name": driver.driver_name,
                        "phone": driver.phone,
                    },
                    "containers": [
                        {
                            "container_id": c.container_id,
                            "container_number": c.container_number,
                            "weight_tonnes": float(c.weight_tonnes),
                            "priority": c.priority,
                        }
                        for c in loaded
                    ],
                    "total_weight_tonnes": round(total_weight, 2),
                    "destination": "Distribution Centre",
                }
            )

    if not assignments:
        vehicle, equipment = vehicles[0]
        driver = drivers[0]
        assignments.append(
            {
                "vehicle": {
                    "equipment_id": equipment.equipment_id,
                    "vehicle_number": vehicle.vehicle_number,
                    "load_capacity_tonnes": float(vehicle.load_capacity_tonnes),
                    "fuel_level_percent": float(vehicle.fuel_level_percent),
                },
                "driver": {
                    "driver_id": driver.driver_id,
                    "driver_name": driver.driver_name,
                    "phone": driver.phone,
                },
                "containers": [],
                "total_weight_tonnes": 0.0,
                "destination": "Distribution Centre",
            }
        )

    candidates = []
    for assignment in assignments:
        vehicle = assignment["vehicle"]
        capacity = float(vehicle["load_capacity_tonnes"]) or 1.0
        utilization = (assignment["total_weight_tonnes"] / capacity) * 100.0
        score = 70.0 + min(20.0, utilization * 0.2) + (
            5.0 if assignment["containers"] else 0.0
        )
        candidates.append(
            {
                "resource": {
                    **vehicle,
                    "driver_id": assignment["driver"]["driver_id"],
                    "driver_name": assignment["driver"]["driver_name"],
                    "containers": assignment["containers"],
                    "total_weight_tonnes": assignment["total_weight_tonnes"],
                    "destination": assignment["destination"],
                },
                "score": clamp(score),
                "available": True,
                "reason": (
                    f"{vehicle['vehicle_number']} with {assignment['driver']['driver_name']} "
                    f"carries {len(assignment['containers'])} container(s) at "
                    f"{utilization:.1f}% load utilization."
                ),
            }
        )

    result = recommendation(
        "DISPATCH",
        candidates,
        reason="No dispatch assignment could be built.",
        impact="Dispatching the highest-priority containers first reduces dwell time.",
        conflicts=[
            "Dispatch is road-only; rail is not modelled. Route coordinates are unavailable."
        ],
    )
    result["dispatch_plan"] = assignments
    return result
