"""What-if simulation engine. Simulating is read-only; apply is explicit."""

from __future__ import annotations

from decimal import Decimal

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.config import settings
from app.models import (
    BerthAssignment,
    Crane,
    Dispatch,
    Dock,
    Equipment,
    PortOperation,
    ResourceAssignment,
    Ship,
    SimulationLog,
    Vehicle,
)
from app.services.assignments import (
    ACTIVE_ASSIGNMENT_STATUSES,
    compute_allocation_score,
    validate_equipment_for_operation,
)
from app.services.berths import cancel_berth, validate_berth
from app.utils.errors import conflict, not_found
from app.utils.serialization import jsonable
from app.utils.timeutils import minutes_between, utcnow

ACTIVE_DISPATCH_STATUSES = ("PLANNED", "IN_TRANSIT", "DELAYED")


def _active_assignments_for_equipment(db: Session, equipment_id: int):
    return db.scalars(
        select(ResourceAssignment).where(
            ResourceAssignment.equipment_id == equipment_id,
            ResourceAssignment.status.in_(ACTIVE_ASSIGNMENT_STATUSES),
        )
    ).all()


def _equipment_alternatives(db: Session, equipment: Equipment) -> list[dict]:
    alternatives: list[dict] = []
    if equipment.equipment_type == "CRANE":
        rows = db.execute(
            select(Crane, Equipment)
            .join(Equipment, Equipment.equipment_id == Crane.equipment_id)
            .where(Equipment.equipment_id != equipment.equipment_id)
        ).all()
        for crane, candidate in rows:
            if candidate.status != "AVAILABLE":
                continue
            if float(candidate.health_score) < settings.low_health_threshold:
                continue
            alternatives.append(
                {
                    "equipment_id": candidate.equipment_id,
                    "equipment_code": candidate.equipment_code,
                    "equipment_name": candidate.equipment_name,
                    "health_score": float(candidate.health_score),
                    "lifting_capacity_tonnes": float(crane.lifting_capacity_tonnes),
                }
            )
    else:
        rows = db.execute(
            select(Vehicle, Equipment)
            .join(Equipment, Equipment.equipment_id == Vehicle.equipment_id)
            .where(Equipment.equipment_id != equipment.equipment_id)
        ).all()
        for vehicle, candidate in rows:
            if candidate.status != "AVAILABLE":
                continue
            if float(candidate.health_score) < settings.low_health_threshold:
                continue
            if float(vehicle.fuel_level_percent) < settings.low_fuel_threshold:
                continue
            alternatives.append(
                {
                    "equipment_id": candidate.equipment_id,
                    "equipment_code": candidate.equipment_code,
                    "equipment_name": candidate.equipment_name,
                    "health_score": float(candidate.health_score),
                    "load_capacity_tonnes": float(vehicle.load_capacity_tonnes),
                    "fuel_level_percent": float(vehicle.fuel_level_percent),
                }
            )
    return sorted(alternatives, key=lambda item: item["health_score"], reverse=True)


def _equipment_failure(db: Session, simulation_type: str, equipment_id: int) -> dict:
    equipment = db.get(Equipment, equipment_id)
    if equipment is None:
        raise not_found("Equipment", equipment_id)
    expected_type = "CRANE" if simulation_type == "CRANE_FAILURE" else "VEHICLE"
    if equipment.equipment_type != expected_type:
        raise conflict(
            f"Equipment {equipment.equipment_code} is a {equipment.equipment_type}, "
            f"not a {expected_type}.",
            "EQUIPMENT_TYPE_MISMATCH",
        )

    assignments = _active_assignments_for_equipment(db, equipment_id)
    operations: list[dict] = []
    operation_rows: list[PortOperation] = []
    for assignment in assignments:
        operation = db.get(PortOperation, assignment.operation_id)
        if operation is not None:
            operation_rows.append(operation)
            operations.append(
                {
                    **jsonable(
                        {
                            "operation_id": operation.operation_id,
                            "ship_id": operation.ship_id,
                            "operation_type": operation.operation_type,
                            "status": operation.status,
                            "scheduled_start": operation.scheduled_start,
                            "scheduled_end": operation.scheduled_end,
                        }
                    ),
                    "assignment_id": assignment.assignment_id,
                    "container_id": operation.container_id,
                }
            )

    dispatch_rows: list[Dispatch] = []
    if equipment.equipment_type == "VEHICLE":
        dispatch_rows = list(
            db.scalars(
                select(Dispatch).where(
                    Dispatch.vehicle_id == equipment_id,
                    Dispatch.status.in_(ACTIVE_DISPATCH_STATUSES),
                )
            ).all()
        )

    alternatives = _equipment_alternatives(db, equipment)
    now = utcnow()
    delay = 0
    for operation in operation_rows:
        if operation.scheduled_end and operation.scheduled_end > now:
            delay += minutes_between(
                max(operation.scheduled_start or now, now), operation.scheduled_end
            )
    for dispatch in dispatch_rows:
        if dispatch.expected_delivery and dispatch.expected_delivery > now:
            delay += minutes_between(now, dispatch.expected_delivery)
    if delay == 0:
        delay = 25

    apply_plan = []
    if alternatives:
        apply_plan.append(
            {
                "action": "REASSIGN_EQUIPMENT",
                "from_equipment_id": equipment_id,
                "to_equipment_id": alternatives[0]["equipment_id"],
                "operation_ids": sorted({op["operation_id"] for op in operations}),
            }
        )
    recommended = (
        f"Reassign affected work from {equipment.equipment_code} to "
        f"{alternatives[0]['equipment_code']} after re-validating capacity and conflicts."
        if alternatives
        else f"No alternative {expected_type.lower()} is available; hold affected work and repair the resource."
    )
    return {
        "affected_operations": operations,
        "affected_berths": [],
        "affected_assignments": [a.assignment_id for a in assignments],
        "affected_dispatches": [
            jsonable(
                {
                    "dispatch_id": d.dispatch_id,
                    "destination": d.destination,
                    "status": d.status,
                    "expected_delivery": d.expected_delivery,
                }
            )
            for d in dispatch_rows
        ],
        "alternative_resources": alternatives,
        "estimated_delay_minutes": delay,
        "recommended_action": recommended,
        "apply_plan": apply_plan,
    }


def _dock_closure(db: Session, dock_id: int) -> dict:
    dock = db.get(Dock, dock_id)
    if dock is None:
        raise not_found("Dock", dock_id)
    berths = db.scalars(
        select(BerthAssignment).where(
            BerthAssignment.dock_id == dock_id,
            BerthAssignment.status.in_(["PLANNED", "ACTIVE"]),
        )
    ).all()
    ships = {b.ship_id: db.get(Ship, b.ship_id) for b in berths}
    operations: list[dict] = []
    for ship_id in ships:
        for operation in db.scalars(
            select(PortOperation).where(
                PortOperation.ship_id == ship_id,
                PortOperation.status.in_(["PENDING", "IN_PROGRESS", "DELAYED"]),
            )
        ).all():
            operations.append(
                jsonable(
                    {
                        "operation_id": operation.operation_id,
                        "ship_id": operation.ship_id,
                        "operation_type": operation.operation_type,
                        "status": operation.status,
                        "scheduled_end": operation.scheduled_end,
                    }
                )
            )

    alternatives = []
    for candidate in db.scalars(select(Dock)).all():
        if candidate.dock_id == dock_id or candidate.status in {"MAINTENANCE", "INACTIVE"}:
            continue
        fits = all(
            ship is not None
            and ship.length_m <= candidate.max_ship_length_m
            and ship.draft_m <= candidate.max_depth_m
            for ship in ships.values()
        )
        if fits:
            alternatives.append(
                {
                    "dock_id": candidate.dock_id,
                    "dock_name": candidate.dock_name,
                    "max_ship_length_m": float(candidate.max_ship_length_m),
                    "max_depth_m": float(candidate.max_depth_m),
                }
            )
    now = utcnow()
    delay = 0
    for berth in berths:
        if berth.planned_end > now:
            delay += minutes_between(max(berth.planned_start, now), berth.planned_end)
    apply_plan = [
        {
            "action": "CLOSE_DOCK",
            "dock_id": dock_id,
            "alternative_dock_id": alternatives[0]["dock_id"] if alternatives else None,
            "planned_berth_ids": [
                b.berth_assignment_id for b in berths if b.status == "PLANNED"
            ],
        }
    ]
    return {
        "affected_operations": operations,
        "affected_berths": [b.berth_assignment_id for b in berths],
        "affected_ships": sorted(ships),
        "affected_assignments": [],
        "affected_dispatches": [],
        "alternative_resources": alternatives,
        "estimated_delay_minutes": delay,
        "recommended_action": (
            f"Close {dock.dock_name}, move planned berths to "
            f"{alternatives[0]['dock_name']} and hold active work."
            if alternatives
            else f"Close {dock.dock_name}; no alternative dock can take the affected ships."
        ),
        "apply_plan": apply_plan,
    }


def _delay_scenario(db: Session) -> dict:
    now = utcnow()
    operations = db.scalars(
        select(PortOperation).where(
            PortOperation.status.in_(["PENDING", "IN_PROGRESS", "DELAYED"]),
            PortOperation.scheduled_end.is_not(None),
        )
    ).all()
    affected = []
    delay = 0
    for operation in operations:
        if operation.scheduled_end < now:
            affected.append(
                jsonable(
                    {
                        "operation_id": operation.operation_id,
                        "ship_id": operation.ship_id,
                        "status": operation.status,
                        "scheduled_end": operation.scheduled_end,
                    }
                )
            )
            delay += minutes_between(operation.scheduled_end, now)
    return {
        "affected_operations": affected,
        "affected_berths": [],
        "affected_assignments": [],
        "affected_dispatches": [],
        "alternative_resources": [],
        "estimated_delay_minutes": delay,
        "recommended_action": (
            "Re-sequence delayed operations by priority and re-check equipment and driver availability."
            if affected
            else "No delayed operation is currently recorded."
        ),
        "apply_plan": [],
    }


def build_simulation(
    db: Session,
    simulation_type: str,
    scenario_description: str,
    affected_equipment_id: int | None = None,
    affected_dock_id: int | None = None,
) -> dict:
    if simulation_type in {"CRANE_FAILURE", "VEHICLE_FAILURE"}:
        if affected_equipment_id is None:
            raise conflict("affected_equipment_id is required.", "MISSING_EQUIPMENT")
        result = _equipment_failure(db, simulation_type, affected_equipment_id)
    elif simulation_type == "DOCK_CLOSURE":
        if affected_dock_id is None:
            raise conflict("affected_dock_id is required.", "MISSING_DOCK")
        result = _dock_closure(db, affected_dock_id)
    elif simulation_type == "DELAY_SCENARIO":
        result = _delay_scenario(db)
    else:
        result = {
            "affected_operations": [],
            "affected_berths": [],
            "affected_assignments": [],
            "affected_dispatches": [],
            "alternative_resources": [],
            "estimated_delay_minutes": 0,
            "recommended_action": "Review the scenario manually; no automated corrective action is available.",
            "apply_plan": [],
        }
    result["scenario"] = {
        "simulation_type": simulation_type,
        "description": scenario_description,
        "affected_equipment_id": affected_equipment_id,
        "affected_dock_id": affected_dock_id,
    }
    result["conditions_snapshot"] = {
        "ships": int(db.scalar(select(func.count()).select_from(Ship)) or 0),
        "operations": int(db.scalar(select(func.count()).select_from(PortOperation)) or 0),
        "assignments": int(
            db.scalar(select(func.count()).select_from(ResourceAssignment)) or 0
        ),
        "generated_at": jsonable(utcnow()),
        "note": "Snapshot only; simulation does not modify operational records.",
    }
    return result


def save_simulation(
    db: Session,
    simulation_type: str,
    scenario_description: str,
    result: dict,
    created_by: int | None,
    affected_equipment_id: int | None = None,
    affected_dock_id: int | None = None,
) -> SimulationLog:
    log = SimulationLog(
        simulation_type=simulation_type,
        affected_equipment_id=affected_equipment_id,
        affected_dock_id=affected_dock_id,
        scenario_description=scenario_description,
        recommended_action=result["recommended_action"],
        estimated_delay_minutes=result["estimated_delay_minutes"],
        simulation_result=jsonable(result),
        status="CREATED",
        created_by=created_by,
    )
    db.add(log)
    db.flush()
    return log


def apply_simulation(db: Session, simulation: SimulationLog) -> list[dict]:
    if simulation.status != "APPROVED":
        raise conflict(
            "Only an APPROVED simulation can be applied.", "SIMULATION_NOT_APPROVED"
        )
    result = simulation.simulation_result or {}
    plan = result.get("apply_plan") or []
    if not plan:
        raise conflict(
            "This simulation has no applicable corrective action.", "NO_APPLY_PLAN"
        )

    applied: list[dict] = []
    for step in plan:
        action = step.get("action")
        if action == "REASSIGN_EQUIPMENT":
            target = db.get(Equipment, step["to_equipment_id"])
            if target is None:
                raise not_found("Equipment", step["to_equipment_id"])
            for operation_id in step.get("operation_ids", []):
                operation = db.get(PortOperation, operation_id)
                if operation is None:
                    continue
                assignment = db.scalars(
                    select(ResourceAssignment).where(
                        ResourceAssignment.operation_id == operation_id,
                        ResourceAssignment.equipment_id == step["from_equipment_id"],
                        ResourceAssignment.status.in_(ACTIVE_ASSIGNMENT_STATUSES),
                    )
                ).first()
                if assignment is None:
                    continue
                validate_equipment_for_operation(
                    db, target, operation, exclude_assignment_id=assignment.assignment_id
                )
                assignment.equipment_id = target.equipment_id
                assignment.allocation_score = Decimal(
                    str(compute_allocation_score(db, target, operation))
                )
                applied.append(
                    {
                        "action": action,
                        "operation_id": operation_id,
                        "from_equipment_id": step["from_equipment_id"],
                        "to_equipment_id": target.equipment_id,
                    }
                )
        elif action == "CLOSE_DOCK":
            dock = db.get(Dock, step["dock_id"])
            if dock is None:
                raise not_found("Dock", step["dock_id"])
            dock.status = "MAINTENANCE"
            alternative = (
                db.get(Dock, step["alternative_dock_id"])
                if step.get("alternative_dock_id")
                else None
            )
            for berth_id in step.get("planned_berth_ids", []):
                berth = db.get(BerthAssignment, berth_id)
                if berth is None or berth.status != "PLANNED":
                    continue
                ship = db.get(Ship, berth.ship_id)
                if alternative is not None and ship is not None:
                    validate_berth(
                        db, ship, alternative, berth.planned_start, berth.planned_end
                    )
                    new_berth = BerthAssignment(
                        ship_id=ship.ship_id,
                        dock_id=alternative.dock_id,
                        planned_start=berth.planned_start,
                        planned_end=berth.planned_end,
                        status="PLANNED",
                    )
                    db.add(new_berth)
                cancel_berth(db, berth)
            applied.append({"action": action, "dock_id": dock.dock_id})
        elif action == "SET_EQUIPMENT_OUT_OF_SERVICE":
            equipment = db.get(Equipment, step["equipment_id"])
            if equipment is None:
                raise not_found("Equipment", step["equipment_id"])
            equipment.status = "OUT_OF_SERVICE"
            applied.append({"action": action, "equipment_id": equipment.equipment_id})
        else:
            raise conflict(f"Unsupported apply action: {action}", "UNSUPPORTED_APPLY_ACTION")
    return applied
