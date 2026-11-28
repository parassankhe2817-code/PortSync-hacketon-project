"""Consolidated digital-twin state assembled from the database."""

from __future__ import annotations

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models import (
    Alert,
    BerthAssignment,
    Container,
    Crane,
    Dispatch,
    DispatchContainer,
    Dock,
    Equipment,
    PortOperation,
    ResourceAssignment,
    Ship,
    Vehicle,
    Warehouse,
)
from app.services.operations import refresh_all_delays
from app.utils.serialization import model_to_dict
from app.utils.timeutils import utcnow


def build_twin_state(db: Session) -> dict:
    refresh_all_delays(db)
    now = utcnow()

    ships = db.scalars(select(Ship).order_by(Ship.ship_id)).all()
    active_berths = db.scalars(
        select(BerthAssignment).where(BerthAssignment.status == "ACTIVE")
    ).all()
    berth_by_dock = {b.dock_id: b for b in active_berths}
    ship_by_id = {s.ship_id: s for s in ships}

    docks = []
    for dock in db.scalars(select(Dock).order_by(Dock.dock_id)).all():
        item = model_to_dict(dock)
        berth = berth_by_dock.get(dock.dock_id)
        ship = ship_by_id.get(berth.ship_id) if berth else None
        item["current_ship"] = (
            {"ship_id": ship.ship_id, "ship_name": ship.ship_name, "imo_number": ship.imo_number}
            if ship
            else None
        )
        item["active_berth_id"] = berth.berth_assignment_id if berth else None
        docks.append(item)

    crane_rows = db.execute(
        select(Crane, Equipment).join(Equipment, Equipment.equipment_id == Crane.equipment_id)
    ).all()
    cranes = []
    for crane, equipment in crane_rows:
        item = model_to_dict(equipment)
        item.update(
            {
                "dock_id": crane.dock_id,
                "lifting_capacity_tonnes": float(crane.lifting_capacity_tonnes),
                "crane_kind": crane.crane_kind,
            }
        )
        cranes.append(item)

    vehicle_rows = db.execute(
        select(Vehicle, Equipment).join(Equipment, Equipment.equipment_id == Vehicle.equipment_id)
    ).all()
    vehicles = []
    for vehicle, equipment in vehicle_rows:
        item = model_to_dict(equipment)
        item.update(
            {
                "vehicle_number": vehicle.vehicle_number,
                "vehicle_kind": vehicle.vehicle_kind,
                "load_capacity_tonnes": float(vehicle.load_capacity_tonnes),
                "fuel_level_percent": float(vehicle.fuel_level_percent),
            }
        )
        vehicles.append(item)

    containers = [model_to_dict(c) for c in db.scalars(select(Container).order_by(Container.container_id)).all()]

    warehouses = []
    for warehouse in db.scalars(select(Warehouse).order_by(Warehouse.warehouse_id)).all():
        item = model_to_dict(warehouse)
        item["available_capacity_teu"] = (
            warehouse.total_capacity_teu - warehouse.occupied_capacity_teu
        )
        item["utilization_percent"] = (
            round(
                (warehouse.occupied_capacity_teu / warehouse.total_capacity_teu) * 100.0,
                2,
            )
            if warehouse.total_capacity_teu
            else 100.0
        )
        warehouses.append(item)

    active_operations = db.scalars(
        select(PortOperation)
        .where(PortOperation.status.in_(["PENDING", "IN_PROGRESS", "DELAYED"]))
        .order_by(PortOperation.operation_id)
    ).all()
    assignments = db.scalars(
        select(ResourceAssignment)
        .where(ResourceAssignment.status.in_(["ASSIGNED", "ACTIVE"]))
        .order_by(ResourceAssignment.assignment_id)
    ).all()
    dispatches = db.scalars(
        select(Dispatch)
        .where(Dispatch.status.in_(["PLANNED", "IN_TRANSIT", "DELAYED"]))
        .order_by(Dispatch.dispatch_id)
    ).all()
    alerts = db.scalars(
        select(Alert)
        .where(Alert.status.in_(["OPEN", "ACKNOWLEDGED"]))
        .order_by(Alert.alert_id)
    ).all()

    return {
        "generated_at": now,
        "ships": [model_to_dict(s) for s in ships],
        "docks": docks,
        "cranes": cranes,
        "vehicles": vehicles,
        "containers": containers,
        "warehouses": warehouses,
        "active_operations": [model_to_dict(o) for o in active_operations],
        "active_assignments": [model_to_dict(a) for a in assignments],
        "active_dispatches": [model_to_dict(d) for d in dispatches],
        "alerts": [model_to_dict(a) for a in alerts],
        "counts": {
            "ships": len(ships),
            "docks": len(docks),
            "cranes": len(cranes),
            "vehicles": len(vehicles),
            "containers": len(containers),
            "warehouses": len(warehouses),
            "active_operations": len(active_operations),
            "active_assignments": len(assignments),
            "active_dispatches": len(dispatches),
            "open_alerts": len(alerts),
        },
    }
