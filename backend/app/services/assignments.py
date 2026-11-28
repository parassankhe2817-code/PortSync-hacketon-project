"""Resource assignment validation, scoring and status synchronisation."""

from __future__ import annotations

from decimal import Decimal

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.config import settings
from app.models import (
    Container,
    Crane,
    Dispatch,
    Driver,
    Equipment,
    PortOperation,
    ResourceAssignment,
    Vehicle,
)
from app.utils.errors import conflict
from app.utils.timeutils import utcnow, within_shift

ACTIVE_ASSIGNMENT_STATUSES = ("ASSIGNED", "ACTIVE")
ACTIVE_DISPATCH_STATUSES = ("PLANNED", "IN_TRANSIT", "DELAYED")


def _window(operation: PortOperation):
    return operation.scheduled_start, operation.scheduled_end


def windows_conflict(first: PortOperation, second: PortOperation) -> bool:
    a_start, a_end = _window(first)
    b_start, b_end = _window(second)
    if None in (a_start, a_end, b_start, b_end):
        # Without a schedule the safest interpretation is a conflict.
        return True
    return a_start < b_end and b_start < a_end


def equipment_conflict(
    db: Session,
    equipment_id: int,
    operation: PortOperation,
    exclude_assignment_id: int | None = None,
) -> ResourceAssignment | None:
    query = (
        select(ResourceAssignment, PortOperation)
        .join(PortOperation, PortOperation.operation_id == ResourceAssignment.operation_id)
        .where(
            ResourceAssignment.equipment_id == equipment_id,
            ResourceAssignment.status.in_(ACTIVE_ASSIGNMENT_STATUSES),
        )
    )
    if exclude_assignment_id is not None:
        query = query.where(ResourceAssignment.assignment_id != exclude_assignment_id)
    for other, other_operation in db.execute(query).all():
        if windows_conflict(operation, other_operation):
            return other
    return None


def driver_conflict(
    db: Session,
    driver_id: int,
    operation: PortOperation,
    exclude_assignment_id: int | None = None,
) -> ResourceAssignment | None:
    query = (
        select(ResourceAssignment, PortOperation)
        .join(PortOperation, PortOperation.operation_id == ResourceAssignment.operation_id)
        .where(
            ResourceAssignment.driver_id == driver_id,
            ResourceAssignment.status.in_(ACTIVE_ASSIGNMENT_STATUSES),
        )
    )
    if exclude_assignment_id is not None:
        query = query.where(ResourceAssignment.assignment_id != exclude_assignment_id)
    for other, other_operation in db.execute(query).all():
        if windows_conflict(operation, other_operation):
            return other
    return None


def equipment_is_operational(equipment: Equipment) -> bool:
    return equipment.status not in {"MAINTENANCE", "OUT_OF_SERVICE"}


def validate_equipment_for_operation(
    db: Session,
    equipment: Equipment,
    operation: PortOperation,
    exclude_assignment_id: int | None = None,
) -> None:
    if not equipment_is_operational(equipment):
        raise conflict(
            f"Equipment {equipment.equipment_code} is not operational ({equipment.status}).",
            "EQUIPMENT_UNAVAILABLE",
        )
    if equipment.equipment_type == "CRANE":
        crane = db.get(Crane, equipment.equipment_id)
        if crane is None:
            raise conflict("Crane details are missing for this equipment.", "INVALID_EQUIPMENT")
        if operation.container_id:
            container = db.get(Container, operation.container_id)
            if container and Decimal(crane.lifting_capacity_tonnes) < Decimal(container.weight_tonnes):
                raise conflict(
                    f"Crane {equipment.equipment_code} cannot lift this container.",
                    "CRANE_CAPACITY_EXCEEDED",
                    {
                        "lifting_capacity_tonnes": float(crane.lifting_capacity_tonnes),
                        "container_weight_tonnes": float(container.weight_tonnes),
                    },
                )
    elif equipment.equipment_type == "VEHICLE":
        vehicle = db.get(Vehicle, equipment.equipment_id)
        if vehicle is None:
            raise conflict("Vehicle details are missing for this equipment.", "INVALID_EQUIPMENT")
        if operation.container_id:
            container = db.get(Container, operation.container_id)
            if container and Decimal(vehicle.load_capacity_tonnes) < Decimal(container.weight_tonnes):
                raise conflict(
                    f"Vehicle {vehicle.vehicle_number} cannot carry this container.",
                    "VEHICLE_CAPACITY_EXCEEDED",
                    {
                        "load_capacity_tonnes": float(vehicle.load_capacity_tonnes),
                        "container_weight_tonnes": float(container.weight_tonnes),
                    },
                )
    else:
        raise conflict("Unknown equipment type.", "INVALID_EQUIPMENT")

    if equipment_conflict(db, equipment.equipment_id, operation, exclude_assignment_id):
        raise conflict(
            f"Equipment {equipment.equipment_code} already has an overlapping active assignment.",
            "EQUIPMENT_ASSIGNMENT_CONFLICT",
        )


def validate_driver_for_operation(
    db: Session,
    driver: Driver,
    operation: PortOperation,
    exclude_assignment_id: int | None = None,
) -> None:
    if driver.duty_status != "AVAILABLE":
        raise conflict(
            f"Driver {driver.driver_name} is not available ({driver.duty_status}).",
            "DRIVER_UNAVAILABLE",
        )
    if not within_shift(driver.shift_start, driver.shift_end):
        raise conflict(
            f"Driver {driver.driver_name} is outside the current shift window.",
            "DRIVER_OUTSIDE_SHIFT",
        )
    if driver_conflict(db, driver.driver_id, operation, exclude_assignment_id):
        raise conflict(
            f"Driver {driver.driver_name} already has an overlapping active assignment.",
            "DRIVER_ASSIGNMENT_CONFLICT",
        )


def compute_allocation_score(
    db: Session,
    equipment: Equipment,
    operation: PortOperation,
    driver: Driver | None = None,
) -> float:
    score = 50.0 + float(equipment.health_score) * 0.3
    container = db.get(Container, operation.container_id) if operation.container_id else None
    if container is not None:
        priority_bonus = {"LOW": 0, "NORMAL": 4, "HIGH": 8, "URGENT": 12}.get(
            container.priority, 0
        )
        score += priority_bonus
    if equipment.equipment_type == "CRANE":
        crane = db.get(Crane, equipment.equipment_id)
        if crane is not None and container is not None:
            headroom = float(crane.lifting_capacity_tonnes) - float(container.weight_tonnes)
            score += min(10.0, max(0.0, headroom / 10.0))
    if equipment.equipment_type == "VEHICLE":
        vehicle = db.get(Vehicle, equipment.equipment_id)
        if vehicle is not None:
            score += min(5.0, float(vehicle.fuel_level_percent) / 20.0)
            if container is not None:
                headroom = float(vehicle.load_capacity_tonnes) - float(container.weight_tonnes)
                score += min(8.0, max(0.0, headroom / 5.0))
    if driver is not None:
        score += 4.0
    return round(min(100.0, max(0.0, score)), 2)


def create_assignment(
    db: Session,
    operation: PortOperation,
    equipment: Equipment,
    driver: Driver | None = None,
    allocation_score: float | None = None,
) -> ResourceAssignment:
    validate_equipment_for_operation(db, equipment, operation)
    if driver is not None:
        validate_driver_for_operation(db, driver, operation)
    assignment = ResourceAssignment(
        operation_id=operation.operation_id,
        equipment_id=equipment.equipment_id,
        driver_id=driver.driver_id if driver else None,
        allocation_score=(
            Decimal(str(allocation_score))
            if allocation_score is not None
            else Decimal(str(compute_allocation_score(db, equipment, operation, driver)))
        ),
        status="ASSIGNED",
    )
    db.add(assignment)
    return assignment


def equipment_has_other_active_assignment(
    db: Session, equipment_id: int, exclude_assignment_id: int
) -> bool:
    return (
        db.scalars(
            select(ResourceAssignment).where(
                ResourceAssignment.equipment_id == equipment_id,
                ResourceAssignment.assignment_id != exclude_assignment_id,
                ResourceAssignment.status.in_(ACTIVE_ASSIGNMENT_STATUSES),
            )
        ).first()
        is not None
    )


def driver_has_other_commitment(db: Session, driver_id: int, exclude_assignment_id: int) -> bool:
    assignment = db.scalars(
        select(ResourceAssignment).where(
            ResourceAssignment.driver_id == driver_id,
            ResourceAssignment.assignment_id != exclude_assignment_id,
            ResourceAssignment.status.in_(ACTIVE_ASSIGNMENT_STATUSES),
        )
    ).first()
    if assignment is not None:
        return True
    dispatch = db.scalars(
        select(Dispatch).where(
            Dispatch.driver_id == driver_id,
            Dispatch.status.in_(ACTIVE_DISPATCH_STATUSES),
        )
    ).first()
    return dispatch is not None


def restore_equipment(db: Session, equipment: Equipment, exclude_assignment_id: int) -> None:
    if equipment.status in {"MAINTENANCE", "OUT_OF_SERVICE"}:
        return
    if equipment_has_other_active_assignment(db, equipment.equipment_id, exclude_assignment_id):
        equipment.status = "BUSY"
    else:
        equipment.status = "AVAILABLE"


def restore_driver(db: Session, driver: Driver, exclude_assignment_id: int) -> None:
    if driver.duty_status == "OFF_DUTY":
        return
    if driver_has_other_commitment(db, driver.driver_id, exclude_assignment_id):
        driver.duty_status = "ASSIGNED"
    else:
        driver.duty_status = "AVAILABLE"


def activate_assignment(db: Session, assignment: ResourceAssignment) -> ResourceAssignment:
    if assignment.status != "ASSIGNED":
        raise conflict("Only an ASSIGNED resource assignment can be activated.", "INVALID_ASSIGNMENT_STATUS")
    equipment = db.get(Equipment, assignment.equipment_id)
    if equipment is None or not equipment_is_operational(equipment):
        raise conflict("The assigned equipment is no longer operational.", "EQUIPMENT_UNAVAILABLE")
    assignment.status = "ACTIVE"
    equipment.status = "BUSY"
    if assignment.driver_id:
        driver = db.get(Driver, assignment.driver_id)
        if driver is not None:
            if driver.duty_status == "OFF_DUTY":
                raise conflict("The assigned driver is off duty.", "DRIVER_UNAVAILABLE")
            driver.duty_status = "ASSIGNED"
    return assignment


def release_assignment(
    db: Session, assignment: ResourceAssignment, new_status: str
) -> ResourceAssignment:
    if assignment.status not in ACTIVE_ASSIGNMENT_STATUSES:
        raise conflict(
            "Only an ASSIGNED or ACTIVE resource assignment can be released.",
            "INVALID_ASSIGNMENT_STATUS",
        )
    assignment.status = new_status
    assignment.released_at = utcnow()
    equipment = db.get(Equipment, assignment.equipment_id)
    if equipment is not None:
        restore_equipment(db, equipment, assignment.assignment_id)
    if assignment.driver_id:
        driver = db.get(Driver, assignment.driver_id)
        if driver is not None:
            restore_driver(db, driver, assignment.assignment_id)
    return assignment


def driver_vehicle_pairings(db: Session) -> list[dict]:
    pairings: list[dict] = []
    assignment_rows = db.execute(
        select(ResourceAssignment, Equipment, Vehicle, Driver, PortOperation)
        .join(Equipment, Equipment.equipment_id == ResourceAssignment.equipment_id)
        .join(Vehicle, Vehicle.equipment_id == Equipment.equipment_id)
        .join(Driver, Driver.driver_id == ResourceAssignment.driver_id)
        .join(PortOperation, PortOperation.operation_id == ResourceAssignment.operation_id)
        .where(ResourceAssignment.status.in_(ACTIVE_ASSIGNMENT_STATUSES))
    ).all()
    for assignment, equipment, vehicle, driver, operation in assignment_rows:
        pairings.append(
            {
                "source": "RESOURCE_ASSIGNMENT",
                "driver_id": driver.driver_id,
                "driver_name": driver.driver_name,
                "vehicle_id": vehicle.equipment_id,
                "vehicle_number": vehicle.vehicle_number,
                "equipment_code": equipment.equipment_code,
                "operation_id": operation.operation_id,
                "dispatch_id": None,
                "status": assignment.status,
            }
        )
    dispatch_rows = db.execute(
        select(Dispatch, Vehicle, Driver, Equipment)
        .join(Vehicle, Vehicle.equipment_id == Dispatch.vehicle_id)
        .join(Driver, Driver.driver_id == Dispatch.driver_id)
        .join(Equipment, Equipment.equipment_id == Vehicle.equipment_id)
        .where(Dispatch.status.in_(ACTIVE_DISPATCH_STATUSES))
    ).all()
    for dispatch, vehicle, driver, equipment in dispatch_rows:
        pairings.append(
            {
                "source": "DISPATCH",
                "driver_id": driver.driver_id,
                "driver_name": driver.driver_name,
                "vehicle_id": vehicle.equipment_id,
                "vehicle_number": vehicle.vehicle_number,
                "equipment_code": equipment.equipment_code,
                "operation_id": None,
                "dispatch_id": dispatch.dispatch_id,
                "status": dispatch.status,
            }
        )
    return pairings
