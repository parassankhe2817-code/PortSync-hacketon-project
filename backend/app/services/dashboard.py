"""Dashboard statistics computed from database queries (never hardcoded)."""

from __future__ import annotations

from datetime import timedelta

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.models import (
    Alert,
    BerthAssignment,
    Container,
    Crane,
    Dispatch,
    DispatchContainer,
    Dock,
    Driver,
    Equipment,
    PortOperation,
    ResourceAssignment,
    Ship,
    Vehicle,
    Warehouse,
)
from app.services.assignments import ACTIVE_ASSIGNMENT_STATUSES, driver_vehicle_pairings
from app.services.operations import refresh_all_delays
from app.utils.timeutils import utcnow

ACTIVE_DISPATCH = ("PLANNED", "IN_TRANSIT", "DELAYED")


def _group_counts(db: Session, model, column) -> dict[str, int]:
    rows = db.execute(select(column, func.count()).group_by(column)).all()
    return {str(key): int(count) for key, count in rows}


def _scalar(db: Session, stmt) -> int:
    return int(db.scalar(stmt) or 0)


def crane_utilization(db: Session, days: int = 7) -> list[dict]:
    period_end = utcnow()
    period_start = period_end - timedelta(days=max(1, days))
    period_minutes = max(1.0, (period_end - period_start).total_seconds() / 60.0)
    cranes = db.execute(
        select(Crane, Equipment).join(Equipment, Equipment.equipment_id == Crane.equipment_id)
    ).all()
    result: list[dict] = []
    for crane, equipment in cranes:
        assignments = db.scalars(
            select(ResourceAssignment).where(
                ResourceAssignment.equipment_id == crane.equipment_id,
                ResourceAssignment.status.in_(["ACTIVE", "COMPLETED"]),
            )
        ).all()
        busy_minutes = 0.0
        for assignment in assignments:
            start = max(assignment.assigned_at, period_start)
            end = min(assignment.released_at or period_end, period_end)
            if end > start:
                busy_minutes += (end - start).total_seconds() / 60.0
        utilization = round(min(100.0, (busy_minutes / period_minutes) * 100.0), 2)
        result.append(
            {
                "equipment_id": crane.equipment_id,
                "equipment_code": equipment.equipment_code,
                "equipment_name": equipment.equipment_name,
                "busy_minutes": round(busy_minutes, 2),
                "period_days": days,
                "utilization_percent": utilization,
            }
        )
    return sorted(result, key=lambda item: item["utilization_percent"], reverse=True)


def build_dashboard(db: Session, crane_days: int = 7) -> dict:
    refresh_all_delays(db)
    now = utcnow()

    ship_by_status = _group_counts(db, Ship, Ship.status)
    ships_total = sum(ship_by_status.values())
    ships_arrived = _scalar(
        db, select(func.count()).select_from(Ship).where(Ship.arrival_time.is_not(None), Ship.arrival_time <= now)
    )

    dock_by_status = _group_counts(db, Dock, Dock.status)

    crane_by_status = {
        str(status): int(count)
        for status, count in db.execute(
            select(Equipment.status, func.count())
            .join(Crane, Crane.equipment_id == Equipment.equipment_id)
            .group_by(Equipment.status)
        ).all()
    }

    vehicle_rows = db.execute(
        select(Vehicle, Equipment).join(Equipment, Equipment.equipment_id == Vehicle.equipment_id)
    ).all()
    vehicle_by_status: dict[str, int] = {}
    low_fuel = 0
    for vehicle, equipment in vehicle_rows:
        vehicle_by_status[equipment.status] = vehicle_by_status.get(equipment.status, 0) + 1
        if float(vehicle.fuel_level_percent) < 25:
            low_fuel += 1

    driver_by_status = _group_counts(db, Driver, Driver.duty_status)
    pairings = driver_vehicle_pairings(db)

    container_by_status = _group_counts(db, Container, Container.status)
    containers_total = sum(container_by_status.values())
    in_warehouses = _scalar(
        db,
        select(func.count())
        .select_from(Container)
        .where(Container.warehouse_id.is_not(None)),
    )
    active_dispatch_containers = select(DispatchContainer.container_id).join(
        Dispatch, Dispatch.dispatch_id == DispatchContainer.dispatch_id
    ).where(Dispatch.status.in_(ACTIVE_DISPATCH))
    pending_transport = _scalar(
        db,
        select(func.count())
        .select_from(Container)
        .where(
            Container.status.in_(["IN_WAREHOUSE", "IN_YARD"]),
            Container.container_id.not_in(active_dispatch_containers),
        ),
    )

    warehouses = db.scalars(select(Warehouse).order_by(Warehouse.warehouse_id)).all()
    total_capacity = sum(w.total_capacity_teu for w in warehouses)
    occupied_capacity = sum(w.occupied_capacity_teu for w in warehouses)
    utilization = round((occupied_capacity / total_capacity) * 100.0, 2) if total_capacity else 0.0
    warehouse_utilization = [
        {
            "warehouse_id": w.warehouse_id,
            "warehouse_name": w.warehouse_name,
            "total_capacity_teu": w.total_capacity_teu,
            "occupied_capacity_teu": w.occupied_capacity_teu,
            "available_capacity_teu": w.total_capacity_teu - w.occupied_capacity_teu,
            "utilization_percent": (
                round((w.occupied_capacity_teu / w.total_capacity_teu) * 100.0, 2)
                if w.total_capacity_teu
                else 100.0
            ),
            "status": w.status,
        }
        for w in warehouses
    ]

    operation_by_status = _group_counts(db, PortOperation, PortOperation.status)

    alert_by_severity = {
        str(severity): int(count)
        for severity, count in db.execute(
            select(Alert.severity, func.count())
            .where(Alert.status.in_(["OPEN", "ACKNOWLEDGED"]))
            .group_by(Alert.severity)
        ).all()
    }
    alerts_open = _scalar(
        db, select(func.count()).select_from(Alert).where(Alert.status == "OPEN")
    )
    alerts_critical_open = _scalar(
        db,
        select(func.count())
        .select_from(Alert)
        .where(Alert.status == "OPEN", Alert.severity == "CRITICAL"),
    )

    dispatch_by_status = _group_counts(db, Dispatch, Dispatch.status)

    equipment_by_type_status = {
        f"{eq_type}:{status}": int(count)
        for eq_type, status, count in db.execute(
            select(Equipment.equipment_type, Equipment.status, func.count()).group_by(
                Equipment.equipment_type, Equipment.status
            )
        ).all()
    }

    active_berths = db.execute(
        select(BerthAssignment, Ship, Dock)
        .join(Ship, Ship.ship_id == BerthAssignment.ship_id)
        .join(Dock, Dock.dock_id == BerthAssignment.dock_id)
        .where(BerthAssignment.status == "ACTIVE")
    ).all()

    return {
        "generated_at": now,
        "ships": {
            "total": ships_total,
            "expected": ship_by_status.get("EXPECTED", 0),
            "waiting": ship_by_status.get("WAITING", 0),
            "docked": ship_by_status.get("DOCKED", 0),
            "operating": ship_by_status.get("OPERATING", 0),
            "departed": ship_by_status.get("DEPARTED", 0),
            "arrived": ships_arrived,
            "by_status": ship_by_status,
        },
        "docks": {
            "total": len(dock_by_status) and sum(dock_by_status.values()),
            "available": dock_by_status.get("AVAILABLE", 0),
            "occupied": dock_by_status.get("OCCUPIED", 0),
            "maintenance_or_inactive": dock_by_status.get("MAINTENANCE", 0)
            + dock_by_status.get("INACTIVE", 0),
            "by_status": dock_by_status,
            "active_berths": [
                {
                    "berth_assignment_id": berth.berth_assignment_id,
                    "ship_id": ship.ship_id,
                    "ship_name": ship.ship_name,
                    "dock_id": dock.dock_id,
                    "dock_name": dock.dock_name,
                    "actual_start": berth.actual_start,
                }
                for berth, ship, dock in active_berths
            ],
        },
        "cranes": {
            "total": sum(crane_by_status.values()),
            "available": crane_by_status.get("AVAILABLE", 0),
            "busy": crane_by_status.get("BUSY", 0),
            "under_maintenance": crane_by_status.get("MAINTENANCE", 0),
            "out_of_service": crane_by_status.get("OUT_OF_SERVICE", 0),
            "by_status": crane_by_status,
        },
        "vehicles": {
            "total": len(vehicle_rows),
            "available": vehicle_by_status.get("AVAILABLE", 0),
            "busy": vehicle_by_status.get("BUSY", 0),
            "under_maintenance": vehicle_by_status.get("MAINTENANCE", 0),
            "out_of_service": vehicle_by_status.get("OUT_OF_SERVICE", 0),
            "low_fuel": low_fuel,
            "by_status": vehicle_by_status,
        },
        "drivers": {
            "total": sum(driver_by_status.values()),
            "available": driver_by_status.get("AVAILABLE", 0),
            "assigned": len(pairings),
            "off_duty": driver_by_status.get("OFF_DUTY", 0),
            "by_status": driver_by_status,
            "pairings": pairings,
        },
        "containers": {
            "total": containers_total,
            "by_status": container_by_status,
            "in_warehouses": in_warehouses,
            "pending_transportation": pending_transport,
        },
        "warehouses": {
            "total_capacity_teu": total_capacity,
            "occupied_capacity_teu": occupied_capacity,
            "available_capacity_teu": total_capacity - occupied_capacity,
            "utilization_percent": utilization,
            "per_warehouse": warehouse_utilization,
        },
        "operations": {
            "active": operation_by_status.get("IN_PROGRESS", 0),
            "pending": operation_by_status.get("PENDING", 0),
            "delayed": operation_by_status.get("DELAYED", 0),
            "by_status": operation_by_status,
        },
        "alerts": {
            "open": alerts_open,
            "critical_open": alerts_critical_open,
            "by_severity": alert_by_severity,
        },
        "dispatches": {
            "active": dispatch_by_status.get("PLANNED", 0)
            + dispatch_by_status.get("IN_TRANSIT", 0)
            + dispatch_by_status.get("DELAYED", 0),
            "delayed": dispatch_by_status.get("DELAYED", 0),
            "by_status": dispatch_by_status,
        },
        "charts": {
            "ships_by_status": ship_by_status,
            "containers_by_status": container_by_status,
            "operations_by_status": operation_by_status,
            "equipment_by_type_status": equipment_by_type_status,
            "warehouse_utilization": warehouse_utilization,
            "crane_utilization": crane_utilization(db, days=crane_days),
            "alerts_by_severity": alert_by_severity,
        },
    }
