"""End-to-end recommendation chain for one ship (read-only)."""

from __future__ import annotations

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.algorithms.crane_allocation import recommend_crane
from app.algorithms.dispatch_scheduling import recommend_dispatch
from app.algorithms.dock_allocation import recommend_dock
from app.algorithms.driver_allocation import recommend_driver
from app.algorithms.vehicle_allocation import recommend_vehicle
from app.algorithms.warehouse_allocation import recommend_warehouse
from app.models import Container, PortOperation, Ship
from app.utils.serialization import jsonable, model_to_dict


def _recommended_id(step: dict, key: str):
    resource = step.get("recommended") or {}
    return resource.get(key)


def build_workflow(db: Session, ship: Ship) -> dict:
    reserved_docks: set[int] = set()
    reserved_equipment: set[int] = set()
    reserved_drivers: set[int] = set()
    reserved_warehouses: set[int] = set()

    dock_step = recommend_dock(db, ship, reserved_docks)
    if dock_id := _recommended_id(dock_step, "dock_id"):
        reserved_docks.add(dock_id)

    operation = db.scalars(
        select(PortOperation)
        .where(
            PortOperation.ship_id == ship.ship_id,
            PortOperation.status.in_(["PENDING", "IN_PROGRESS", "DELAYED"]),
        )
        .order_by(PortOperation.operation_id)
    ).first()

    crane_step = recommend_crane(db, operation, reserved_equipment)
    if equipment_id := _recommended_id(crane_step, "equipment_id"):
        reserved_equipment.add(equipment_id)

    vehicle_step = recommend_vehicle(db, operation, reserved_equipment)
    if equipment_id := _recommended_id(vehicle_step, "equipment_id"):
        reserved_equipment.add(equipment_id)

    driver_step = recommend_driver(db, operation, reserved_drivers)
    if driver_id := _recommended_id(driver_step, "driver_id"):
        reserved_drivers.add(driver_id)

    containers = db.scalars(
        select(Container).where(
            Container.ship_id == ship.ship_id,
            Container.status != "DELIVERED",
        )
    ).all()
    warehouse_targets = [c for c in containers if c.warehouse_id is None] or list(containers)
    warehouse_step = recommend_warehouse(db, warehouse_targets, reserved_warehouses)
    if warehouse_id := _recommended_id(warehouse_step, "warehouse_id"):
        reserved_warehouses.add(warehouse_id)

    dispatch_step = recommend_dispatch(
        db,
        ship,
        reserved_vehicle_ids=reserved_equipment,
        reserved_driver_ids=reserved_drivers,
    )
    for assignment in dispatch_step.get("dispatch_plan", []):
        vehicle_id = assignment["vehicle"]["equipment_id"]
        driver_id = assignment["driver"]["driver_id"]
        reserved_equipment.add(vehicle_id)
        reserved_drivers.add(driver_id)

    steps = {
        "dock": dock_step,
        "crane": crane_step,
        "vehicle": vehicle_step,
        "driver": driver_step,
        "warehouse": warehouse_step,
        "dispatch": dispatch_step,
    }
    recommended_steps = sum(1 for step in steps.values() if step.get("recommended"))

    return {
        "ship_id": ship.ship_id,
        "ship": model_to_dict(ship),
        "operation": model_to_dict(operation) if operation else None,
        "steps": steps,
        "summary": {
            "recommended_steps": recommended_steps,
            "total_steps": len(steps),
            "consistent_plan": True,
            "reserved_dock_ids": sorted(reserved_docks),
            "reserved_equipment_ids": sorted(reserved_equipment),
            "reserved_driver_ids": sorted(reserved_drivers),
            "reserved_warehouse_ids": sorted(reserved_warehouses),
        },
        "note": (
            "Recommendation only. Resources selected in earlier steps are reserved "
            "in memory and are not offered to later steps. No operational data was changed."
        ),
    }
