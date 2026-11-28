"""Dispatch validation and status synchronisation (road-only)."""

from __future__ import annotations

from decimal import Decimal

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.models import (
    Container,
    Dispatch,
    DispatchContainer,
    Driver,
    Equipment,
    ResourceAssignment,
    Vehicle,
)
from app.services.assignments import ACTIVE_ASSIGNMENT_STATUSES, ACTIVE_DISPATCH_STATUSES
from app.services.containers import add_container_event
from app.utils.errors import conflict
from app.utils.timeutils import utcnow, within_shift

ALLOWED_TRANSITIONS = {
    "PLANNED": {"IN_TRANSIT", "DELAYED", "CANCELLED"},
    "DELAYED": {"IN_TRANSIT", "DELIVERED", "CANCELLED"},
    "IN_TRANSIT": {"DELIVERED", "DELAYED", "CANCELLED"},
    "DELIVERED": set(),
    "CANCELLED": set(),
}


def dispatch_container_ids(db: Session, dispatch_id: int) -> list[int]:
    return list(
        db.scalars(
            select(DispatchContainer.container_id).where(
                DispatchContainer.dispatch_id == dispatch_id
            )
        ).all()
    )


def total_dispatch_weight(db: Session, dispatch_id: int) -> Decimal:
    value = db.scalar(
        select(func.coalesce(func.sum(Container.weight_tonnes), 0))
        .join(DispatchContainer, DispatchContainer.container_id == Container.container_id)
        .where(DispatchContainer.dispatch_id == dispatch_id)
    )
    return Decimal(value or 0)


def validate_dispatch_load(db: Session, dispatch: Dispatch) -> Decimal:
    vehicle = db.get(Vehicle, dispatch.vehicle_id)
    if vehicle is None:
        raise conflict("The dispatch vehicle does not exist.", "INVALID_VEHICLE")
    total = total_dispatch_weight(db, dispatch.dispatch_id)
    if total > Decimal(vehicle.load_capacity_tonnes):
        raise conflict(
            "Total container weight exceeds the vehicle load capacity.",
            "DISPATCH_LOAD_EXCEEDED",
            {
                "total_weight_tonnes": float(total),
                "load_capacity_tonnes": float(vehicle.load_capacity_tonnes),
            },
        )
    return total


def validate_dispatch_resources(db: Session, vehicle_id: int, driver_id: int) -> None:
    vehicle = db.get(Vehicle, vehicle_id)
    if vehicle is None:
        raise conflict("The selected vehicle does not exist.", "INVALID_VEHICLE")
    equipment = db.get(Equipment, vehicle_id)
    if equipment is not None and equipment.status in {"MAINTENANCE", "OUT_OF_SERVICE"}:
        raise conflict(
            f"Vehicle {vehicle.vehicle_number} is not operational ({equipment.status}).",
            "VEHICLE_UNAVAILABLE",
        )
    driver = db.get(Driver, driver_id)
    if driver is None:
        raise conflict("The selected driver does not exist.", "INVALID_DRIVER")
    if driver.duty_status == "OFF_DUTY":
        raise conflict(f"Driver {driver.driver_name} is off duty.", "DRIVER_UNAVAILABLE")
    if not within_shift(driver.shift_start, driver.shift_end):
        raise conflict(
            f"Driver {driver.driver_name} is outside the current shift window.",
            "DRIVER_OUTSIDE_SHIFT",
        )


def _container_busy_elsewhere(db: Session, container_id: int, dispatch_id: int) -> bool:
    row = db.execute(
        select(DispatchContainer.container_id)
        .join(Dispatch, Dispatch.dispatch_id == DispatchContainer.dispatch_id)
        .where(
            DispatchContainer.container_id == container_id,
            Dispatch.dispatch_id != dispatch_id,
            Dispatch.status.in_(ACTIVE_DISPATCH_STATUSES),
        )
        .limit(1)
    ).first()
    return row is not None


def add_containers(db: Session, dispatch: Dispatch, container_ids: list[int]) -> None:
    existing = set(dispatch_container_ids(db, dispatch.dispatch_id))
    for container_id in container_ids:
        container = db.get(Container, container_id)
        if container is None:
            raise conflict(f"Container {container_id} does not exist.", "INVALID_CONTAINER")
        if container_id in existing:
            raise conflict(
                f"Container {container.container_number} is already on this dispatch.",
                "DUPLICATE_DISPATCH_CONTAINER",
            )
        if _container_busy_elsewhere(db, container_id, dispatch.dispatch_id):
            raise conflict(
                f"Container {container.container_number} is already on another active dispatch.",
                "CONTAINER_ON_ACTIVE_DISPATCH",
            )
        db.add(DispatchContainer(dispatch_id=dispatch.dispatch_id, container_id=container_id))
        existing.add(container_id)
    db.flush()
    validate_dispatch_load(db, dispatch)


def remove_container(db: Session, dispatch: Dispatch, container_id: int) -> None:
    link = db.get(DispatchContainer, {"dispatch_id": dispatch.dispatch_id, "container_id": container_id})
    if link is None:
        raise conflict("That container is not on this dispatch.", "DISPATCH_CONTAINER_NOT_FOUND")
    db.delete(link)
    db.flush()


def _restore_vehicle(db: Session, equipment_id: int) -> None:
    equipment = db.get(Equipment, equipment_id)
    if equipment is None or equipment.status in {"MAINTENANCE", "OUT_OF_SERVICE"}:
        return
    other = db.scalars(
        select(ResourceAssignment).where(
            ResourceAssignment.equipment_id == equipment_id,
            ResourceAssignment.status.in_(ACTIVE_ASSIGNMENT_STATUSES),
        )
    ).first()
    equipment.status = "BUSY" if other is not None else "AVAILABLE"


def _restore_driver(db: Session, driver_id: int, dispatch_id: int) -> None:
    driver = db.get(Driver, driver_id)
    if driver is None or driver.duty_status == "OFF_DUTY":
        return
    assignment = db.scalars(
        select(ResourceAssignment).where(
            ResourceAssignment.driver_id == driver_id,
            ResourceAssignment.status.in_(ACTIVE_ASSIGNMENT_STATUSES),
        )
    ).first()
    other_dispatch = db.scalars(
        select(Dispatch).where(
            Dispatch.driver_id == driver_id,
            Dispatch.dispatch_id != dispatch_id,
            Dispatch.status.in_(ACTIVE_DISPATCH_STATUSES),
        )
    ).first()
    driver.duty_status = "ASSIGNED" if (assignment or other_dispatch) else "AVAILABLE"


def apply_dispatch_status(db: Session, dispatch: Dispatch, new_status: str) -> Dispatch:
    if new_status == dispatch.status:
        return dispatch
    allowed = ALLOWED_TRANSITIONS.get(dispatch.status, set())
    if new_status not in allowed:
        raise conflict(
            f"Cannot change dispatch status from {dispatch.status} to {new_status}.",
            "INVALID_DISPATCH_TRANSITION",
        )

    now = utcnow()
    containers = db.scalars(
        select(Container)
        .join(DispatchContainer, DispatchContainer.container_id == Container.container_id)
        .where(DispatchContainer.dispatch_id == dispatch.dispatch_id)
    ).all()

    if new_status == "IN_TRANSIT":
        dispatch.dispatch_time = dispatch.dispatch_time or now
        for container in containers:
            previous = container.current_location
            container.status = "IN_TRANSIT"
            container.current_location = f"In transit to {dispatch.destination}"
            add_container_event(
                db,
                container,
                "DISPATCHED",
                previous,
                container.current_location,
                f"Dispatched to {dispatch.destination}",
            )
        equipment = db.get(Equipment, dispatch.vehicle_id)
        if equipment is not None and equipment.status not in {"MAINTENANCE", "OUT_OF_SERVICE"}:
            equipment.status = "BUSY"
        driver = db.get(Driver, dispatch.driver_id)
        if driver is not None and driver.duty_status != "OFF_DUTY":
            driver.duty_status = "ASSIGNED"
    elif new_status == "DELIVERED":
        dispatch.actual_delivery = dispatch.actual_delivery or now
        for container in containers:
            previous = container.current_location
            container.status = "DELIVERED"
            container.current_location = dispatch.destination
            add_container_event(
                db,
                container,
                "DELIVERED",
                previous,
                dispatch.destination,
                f"Delivered to {dispatch.destination}",
            )
        _restore_vehicle(db, dispatch.vehicle_id)
        _restore_driver(db, dispatch.driver_id, dispatch.dispatch_id)
    elif new_status == "CANCELLED":
        for container in containers:
            previous = container.current_location
            container.status = "IN_YARD"
            container.current_location = "Returned to yard"
            add_container_event(
                db,
                container,
                "STATUS_CHANGED",
                previous,
                container.current_location,
                "Dispatch cancelled; container returned to yard",
            )
        _restore_vehicle(db, dispatch.vehicle_id)
        _restore_driver(db, dispatch.driver_id, dispatch.dispatch_id)

    dispatch.status = new_status
    return dispatch
