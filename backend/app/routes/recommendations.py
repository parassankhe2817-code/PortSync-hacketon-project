"""Recommendation routes: per-resource suggestions and the end-to-end workflow."""

from __future__ import annotations

from datetime import timedelta

from fastapi import APIRouter

from app.algorithms.crane_allocation import recommend_crane
from app.algorithms.dispatch_scheduling import recommend_dispatch
from app.algorithms.dock_allocation import recommend_dock
from app.algorithms.driver_allocation import recommend_driver
from app.algorithms.vehicle_allocation import recommend_vehicle
from app.algorithms.warehouse_allocation import recommend_warehouse
from app.algorithms.workflow_planner import build_workflow
from app.models import (
    BerthAssignment,
    Container,
    Dispatch,
    Dock,
    Driver,
    Equipment,
    PortOperation,
    Ship,
    Warehouse,
)
from app.schemas.simulation import WorkflowApproveRequest
from app.security.deps import DbSession, ManagerUser, OperatorUser
from app.services.assignments import create_assignment
from app.services.berths import validate_berth
from app.services.containers import assign_to_warehouse
from app.services.dispatch import add_containers, validate_dispatch_resources
from app.utils.errors import conflict, not_found
from app.utils.responses import ok
from app.utils.serialization import model_to_dict
from app.utils.timeutils import utcnow
from app.websocket.manager import broadcast_event

router = APIRouter(prefix="/api/recommendations", tags=["Recommendations"])


def _ship(db, ship_id: int) -> Ship:
    ship = db.get(Ship, ship_id)
    if ship is None:
        raise not_found("Ship", ship_id)
    return ship


def _operation(db, operation_id: int) -> PortOperation:
    operation = db.get(PortOperation, operation_id)
    if operation is None:
        raise not_found("Port operation", operation_id)
    return operation


@router.get("/dock/{ship_id}")
def dock_recommendation(ship_id: int, db: DbSession, _: OperatorUser):
    ship = _ship(db, ship_id)
    return ok(recommend_dock(db, ship), "Dock recommendation generated (read-only).")


@router.get("/crane/{operation_id}")
def crane_recommendation(operation_id: int, db: DbSession, _: OperatorUser):
    operation = _operation(db, operation_id)
    return ok(recommend_crane(db, operation), "Crane recommendation generated (read-only).")


@router.get("/vehicle/{operation_id}")
def vehicle_recommendation(operation_id: int, db: DbSession, _: OperatorUser):
    operation = _operation(db, operation_id)
    return ok(recommend_vehicle(db, operation), "Vehicle recommendation generated (read-only).")


@router.get("/driver/{operation_id}")
def driver_recommendation(operation_id: int, db: DbSession, _: OperatorUser):
    operation = _operation(db, operation_id)
    return ok(recommend_driver(db, operation), "Driver recommendation generated (read-only).")


@router.get("/warehouse/{ship_id}")
def warehouse_recommendation(ship_id: int, db: DbSession, _: OperatorUser):
    ship = _ship(db, ship_id)
    containers = db.query(Container).filter(Container.ship_id == ship_id).all()
    pending = [c for c in containers if c.warehouse_id is None] or list(containers)
    return ok(
        recommend_warehouse(db, pending),
        "Warehouse recommendation generated (read-only).",
    )


@router.get("/dispatch/{ship_id}")
def dispatch_recommendation(ship_id: int, db: DbSession, _: OperatorUser):
    ship = _ship(db, ship_id)
    return ok(recommend_dispatch(db, ship), "Dispatch recommendation generated (read-only).")


@router.get("/workflow/{ship_id}")
def workflow_recommendation(ship_id: int, db: DbSession, _: OperatorUser):
    ship = _ship(db, ship_id)
    return ok(build_workflow(db, ship), "End-to-end workflow recommendation generated (read-only).")


def _recommended(step: dict, key: str):
    """Only auto-apply a recommendation that the engine marked available."""
    if not step.get("availability"):
        return None
    return (step.get("recommended") or {}).get(key)


@router.post("/workflow/{ship_id}/approve")
async def approve_workflow(
    ship_id: int,
    payload: WorkflowApproveRequest,
    db: DbSession,
    user: ManagerUser,
):
    """Apply a reviewed workflow plan atomically after re-validating everything."""
    ship = _ship(db, ship_id)
    plan = build_workflow(db, ship)
    steps = plan["steps"]
    applied: list[dict] = []

    dock_id = payload.dock_id or _recommended(steps["dock"], "dock_id")
    crane_id = payload.crane_equipment_id or _recommended(steps["crane"], "equipment_id")
    vehicle_id = payload.vehicle_equipment_id or _recommended(steps["vehicle"], "equipment_id")
    driver_id = payload.driver_id or _recommended(steps["driver"], "driver_id")
    warehouse_id = payload.warehouse_id or _recommended(steps["warehouse"], "warehouse_id")

    operation = None
    if payload.operation_id:
        operation = _operation(db, payload.operation_id)
    elif plan.get("operation"):
        operation = db.get(PortOperation, plan["operation"]["operation_id"])
    if operation is None:
        operation = db.query(PortOperation).filter(
            PortOperation.ship_id == ship_id,
            PortOperation.status.in_(["PENDING", "IN_PROGRESS", "DELAYED"]),
        ).first()

    now = utcnow()
    planned_start = now
    planned_end = now + timedelta(hours=24)

    if payload.create_berth:
        existing = db.query(BerthAssignment).filter(
            BerthAssignment.ship_id == ship_id,
            BerthAssignment.status.in_(["PLANNED", "ACTIVE"]),
        ).first()
        if existing is not None:
            applied.append(
                {
                    "action": "BERTH_EXISTS",
                    "berth_assignment_id": existing.berth_assignment_id,
                }
            )
        else:
            if not dock_id:
                raise conflict(
                    "No suitable dock was found; supply dock_id to approve this plan.",
                    "NO_DOCK_AVAILABLE",
                )
            dock = db.get(Dock, dock_id)
            if dock is None:
                raise not_found("Dock", dock_id)
            validate_berth(db, ship, dock, planned_start, planned_end)
            berth = BerthAssignment(
                ship_id=ship_id,
                dock_id=dock_id,
                planned_start=planned_start,
                planned_end=planned_end,
                status="PLANNED",
            )
            db.add(berth)
            db.flush()
            applied.append(
                {
                    "action": "BERTH_CREATED",
                    "berth_assignment_id": berth.berth_assignment_id,
                    "dock_id": dock_id,
                }
            )
            await broadcast_event(
                "berth.created", "berth_assignment", berth.berth_assignment_id, model_to_dict(berth)
            )

    if payload.create_assignments and operation is not None:
        for role, equipment_id in (("CRANE", crane_id), ("VEHICLE", vehicle_id)):
            if not equipment_id:
                continue
            equipment = db.get(Equipment, equipment_id)
            if equipment is None:
                raise not_found("Equipment", equipment_id)
            if equipment.equipment_type != role:
                raise conflict(
                    f"Equipment {equipment.equipment_code} is not a {role}.",
                    "EQUIPMENT_TYPE_MISMATCH",
                )
            driver = None
            if role == "VEHICLE" and driver_id:
                driver = db.get(Driver, driver_id)
                if driver is None:
                    raise not_found("Driver", driver_id)
            assignment = create_assignment(db, operation, equipment, driver)
            applied.append(
                {
                    "action": "ASSIGNMENT_CREATED",
                    "assignment_id": assignment.assignment_id,
                    "equipment_id": equipment_id,
                    "driver_id": driver.driver_id if driver else None,
                }
            )
            await broadcast_event(
                "assignment.created",
                "resource_assignment",
                assignment.assignment_id,
                model_to_dict(assignment),
            )

    if payload.assign_warehouse and warehouse_id:
        warehouse = db.get(Warehouse, warehouse_id)
        if warehouse is None:
            raise not_found("Warehouse", warehouse_id)
        containers = db.query(Container).filter(
            Container.ship_id == ship_id,
            Container.warehouse_id.is_(None),
        ).all()
        for container in containers:
            assign_to_warehouse(db, container, warehouse, payload.remarks)
            applied.append(
                {
                    "action": "CONTAINER_STORED",
                    "container_id": container.container_id,
                    "warehouse_id": warehouse_id,
                }
            )

    if payload.create_dispatch:
        dispatch_plan = steps["dispatch"].get("dispatch_plan") or []
        for item in dispatch_plan:
            item_vehicle_id = item["vehicle"]["equipment_id"]
            item_driver_id = item["driver"]["driver_id"]
            if not item["containers"]:
                continue
            validate_dispatch_resources(db, item_vehicle_id, item_driver_id)
            dispatch = Dispatch(
                vehicle_id=item_vehicle_id,
                driver_id=item_driver_id,
                destination=item.get("destination") or "Distribution Centre",
                dispatch_time=now,
                expected_delivery=now + timedelta(hours=6),
                status="PLANNED",
            )
            db.add(dispatch)
            db.flush()
            add_containers(
                db,
                dispatch,
                [c["container_id"] for c in item["containers"]],
            )
            applied.append(
                {
                    "action": "DISPATCH_CREATED",
                    "dispatch_id": dispatch.dispatch_id,
                    "vehicle_id": item_vehicle_id,
                    "container_ids": [c["container_id"] for c in item["containers"]],
                }
            )
            await broadcast_event(
                "dispatch.created", "dispatch", dispatch.dispatch_id, model_to_dict(dispatch)
            )

    db.commit()
    return ok(
        {
            "ship_id": ship_id,
            "approved_by": user.user_id,
            "applied": applied,
            "remarks": payload.remarks,
        },
        "Workflow approved and applied in a single transaction.",
    )
