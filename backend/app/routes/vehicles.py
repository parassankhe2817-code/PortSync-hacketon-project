"""Vehicle routes: registration, fuel, availability and assignment."""

from fastapi import APIRouter, Query
from sqlalchemy import func, or_, select

from app.config import settings
from app.models import (
    Alert,
    Container,
    Driver,
    Equipment,
    Maintenance,
    PortOperation,
    ResourceAssignment,
    Vehicle,
)
from app.schemas.equipment import CraneAssign, VehicleCreate, VehicleUpdate
from app.security.deps import DbSession, ManagerUser, OperatorUser
from app.services.assignments import ACTIVE_ASSIGNMENT_STATUSES, create_assignment
from app.utils.errors import conflict, not_found
from app.utils.responses import created, no_content, ok, page_params, pagination_meta
from app.utils.serialization import model_to_dict
from app.websocket.manager import broadcast_event

router = APIRouter(prefix="/api/vehicles", tags=["Vehicles"])


def _vehicle_dict(vehicle: Vehicle, equipment: Equipment) -> dict:
    data = model_to_dict(equipment)
    data.update(
        {
            "vehicle_number": vehicle.vehicle_number,
            "vehicle_kind": vehicle.vehicle_kind,
            "load_capacity_tonnes": float(vehicle.load_capacity_tonnes),
            "fuel_level_percent": float(vehicle.fuel_level_percent),
        }
    )
    return data


@router.get("")
def list_vehicles(
    db: DbSession,
    _: OperatorUser,
    page: int = Query(1, ge=1),
    page_size: int | None = Query(None, ge=1, le=100),
    status: str | None = None,
    min_capacity: float | None = None,
    low_fuel: bool | None = None,
    search: str | None = None,
):
    page, page_size = page_params(page, page_size)
    stmt = select(Vehicle, Equipment).join(Equipment, Equipment.equipment_id == Vehicle.equipment_id)
    if status:
        stmt = stmt.where(Equipment.status == status)
    if min_capacity is not None:
        stmt = stmt.where(Vehicle.load_capacity_tonnes >= min_capacity)
    if low_fuel:
        stmt = stmt.where(Vehicle.fuel_level_percent < settings.low_fuel_threshold)
    if search:
        like = f"%{search}%"
        stmt = stmt.where(
            or_(
                Vehicle.vehicle_number.ilike(like),
                Equipment.equipment_code.ilike(like),
                Equipment.equipment_name.ilike(like),
            )
        )
    stmt = stmt.order_by(Vehicle.equipment_id)
    total = int(db.scalar(select(func.count()).select_from(stmt.order_by(None).subquery())) or 0)
    rows = db.execute(stmt.offset((page - 1) * page_size).limit(page_size)).all()
    return ok(
        [_vehicle_dict(v, e) for v, e in rows],
        "Vehicles retrieved.",
        pagination_meta(total, page, page_size),
    )


@router.get("/available")
def available_vehicles(
    db: DbSession,
    _: OperatorUser,
    min_capacity: float | None = None,
    container_id: int | None = None,
):
    stmt = (
        select(Vehicle, Equipment)
        .join(Equipment, Equipment.equipment_id == Vehicle.equipment_id)
        .where(
            Equipment.status == "AVAILABLE",
            Equipment.health_score >= settings.low_health_threshold,
            Vehicle.fuel_level_percent >= settings.low_fuel_threshold,
        )
    )
    if min_capacity is not None:
        stmt = stmt.where(Vehicle.load_capacity_tonnes >= min_capacity)
    if container_id is not None:
        container = db.get(Container, container_id)
        if container is None:
            raise not_found("Container", container_id)
        stmt = stmt.where(Vehicle.load_capacity_tonnes >= container.weight_tonnes)
    rows = db.execute(stmt.order_by(Vehicle.load_capacity_tonnes.desc())).all()
    return ok([_vehicle_dict(v, e) for v, e in rows], "Available vehicles retrieved.")


@router.post("", status_code=201)
async def create_vehicle(payload: VehicleCreate, db: DbSession, _: ManagerUser):
    if db.scalars(
        select(Equipment).where(Equipment.equipment_code == payload.equipment_code)
    ).first():
        raise conflict("An equipment with this code already exists.", "DUPLICATE_EQUIPMENT_CODE")
    if db.scalars(
        select(Vehicle).where(Vehicle.vehicle_number == payload.vehicle_number)
    ).first():
        raise conflict("A vehicle with this number already exists.", "DUPLICATE_VEHICLE_NUMBER")
    equipment = Equipment(
        equipment_code=payload.equipment_code,
        equipment_name=payload.equipment_name,
        equipment_type="VEHICLE",
        location_description=payload.location_description,
        health_score=payload.health_score,
        status="AVAILABLE",
    )
    db.add(equipment)
    db.flush()
    vehicle = Vehicle(
        equipment_id=equipment.equipment_id,
        vehicle_number=payload.vehicle_number,
        vehicle_kind=payload.vehicle_kind,
        load_capacity_tonnes=payload.load_capacity_tonnes,
        fuel_level_percent=payload.fuel_level_percent,
    )
    db.add(vehicle)
    db.commit()
    db.refresh(equipment)
    db.refresh(vehicle)
    data = _vehicle_dict(vehicle, equipment)
    await broadcast_event("vehicle.created", "equipment", equipment.equipment_id, data)
    return created(data, "Vehicle created with its equipment record.")


@router.get("/{vehicle_id}")
def get_vehicle(vehicle_id: int, db: DbSession, _: OperatorUser):
    vehicle = db.get(Vehicle, vehicle_id)
    equipment = db.get(Equipment, vehicle_id)
    if vehicle is None or equipment is None:
        raise not_found("Vehicle", vehicle_id)
    data = _vehicle_dict(vehicle, equipment)
    assignments = db.scalars(
        select(ResourceAssignment)
        .where(ResourceAssignment.equipment_id == vehicle_id)
        .order_by(ResourceAssignment.assignment_id.desc())
    ).all()
    data["assignments"] = [model_to_dict(a) for a in assignments]
    return ok(data, "Vehicle retrieved.")


@router.patch("/{vehicle_id}")
async def update_vehicle(vehicle_id: int, payload: VehicleUpdate, db: DbSession, _: ManagerUser):
    vehicle = db.get(Vehicle, vehicle_id)
    equipment = db.get(Equipment, vehicle_id)
    if vehicle is None or equipment is None:
        raise not_found("Vehicle", vehicle_id)
    values = payload.model_dump(exclude_unset=True)
    if "equipment_code" in values and values["equipment_code"] != equipment.equipment_code:
        if db.scalars(
            select(Equipment).where(
                Equipment.equipment_code == values["equipment_code"],
                Equipment.equipment_id != vehicle_id,
            )
        ).first():
            raise conflict("An equipment with this code already exists.", "DUPLICATE_EQUIPMENT_CODE")
    if "vehicle_number" in values and values["vehicle_number"] != vehicle.vehicle_number:
        if db.scalars(
            select(Vehicle).where(
                Vehicle.vehicle_number == values["vehicle_number"],
                Vehicle.equipment_id != vehicle_id,
            )
        ).first():
            raise conflict("A vehicle with this number already exists.", "DUPLICATE_VEHICLE_NUMBER")
    for field in ("equipment_code", "equipment_name", "location_description", "health_score"):
        if field in values:
            setattr(equipment, field, values[field])
    for field in (
        "vehicle_number",
        "vehicle_kind",
        "load_capacity_tonnes",
        "fuel_level_percent",
    ):
        if field in values:
            setattr(vehicle, field, values[field])
    db.commit()
    db.refresh(vehicle)
    db.refresh(equipment)
    data = _vehicle_dict(vehicle, equipment)
    await broadcast_event("vehicle.updated", "equipment", vehicle_id, data)
    return ok(data, "Vehicle updated.")


@router.delete("/{vehicle_id}", status_code=204)
async def delete_vehicle(vehicle_id: int, db: DbSession, _: ManagerUser):
    vehicle = db.get(Vehicle, vehicle_id)
    equipment = db.get(Equipment, vehicle_id)
    if vehicle is None or equipment is None:
        raise not_found("Vehicle", vehicle_id)
    references = (
        db.scalar(
            select(func.count())
            .select_from(ResourceAssignment)
            .where(ResourceAssignment.equipment_id == vehicle_id)
        )
        or 0
    ) + (
        db.scalar(
            select(func.count()).select_from(Maintenance).where(Maintenance.equipment_id == vehicle_id)
        )
        or 0
    ) + (
        db.scalar(select(func.count()).select_from(Alert).where(Alert.equipment_id == vehicle_id))
        or 0
    )
    if references:
        raise conflict(
            "This vehicle has assignments, maintenance or alerts and cannot be deleted.",
            "VEHICLE_REFERENCED",
        )
    db.delete(vehicle)
    db.flush()
    db.delete(equipment)
    db.commit()
    await broadcast_event("vehicle.deleted", "equipment", vehicle_id, {"equipment_id": vehicle_id})
    return no_content()


@router.get("/{vehicle_id}/fuel")
def vehicle_fuel(vehicle_id: int, db: DbSession, _: OperatorUser):
    vehicle = db.get(Vehicle, vehicle_id)
    equipment = db.get(Equipment, vehicle_id)
    if vehicle is None or equipment is None:
        raise not_found("Vehicle", vehicle_id)
    return ok(
        {
            "equipment_id": vehicle_id,
            "vehicle_number": vehicle.vehicle_number,
            "fuel_level_percent": float(vehicle.fuel_level_percent),
            "low_fuel": float(vehicle.fuel_level_percent) < settings.low_fuel_threshold,
            "threshold": settings.low_fuel_threshold,
        },
        "Vehicle fuel level retrieved.",
    )


@router.get("/{vehicle_id}/availability")
def vehicle_availability(vehicle_id: int, db: DbSession, _: OperatorUser):
    vehicle = db.get(Vehicle, vehicle_id)
    equipment = db.get(Equipment, vehicle_id)
    if vehicle is None or equipment is None:
        raise not_found("Vehicle", vehicle_id)
    active = db.scalars(
        select(ResourceAssignment).where(
            ResourceAssignment.equipment_id == vehicle_id,
            ResourceAssignment.status.in_(ACTIVE_ASSIGNMENT_STATUSES),
        )
    ).first()
    recommendable = (
        equipment.status == "AVAILABLE"
        and float(equipment.health_score) >= settings.low_health_threshold
        and float(vehicle.fuel_level_percent) >= settings.low_fuel_threshold
        and active is None
    )
    return ok(
        {
            "equipment_id": vehicle_id,
            "status": equipment.status,
            "health_score": float(equipment.health_score),
            "fuel_level_percent": float(vehicle.fuel_level_percent),
            "available": equipment.status == "AVAILABLE" and active is None,
            "recommendable": recommendable,
            "active_assignment": model_to_dict(active) if active else None,
        },
        "Vehicle availability retrieved.",
    )


@router.post("/{vehicle_id}/assign", status_code=201)
async def assign_vehicle(
    vehicle_id: int, payload: CraneAssign, db: DbSession, _: OperatorUser
):
    vehicle = db.get(Vehicle, vehicle_id)
    equipment = db.get(Equipment, vehicle_id)
    if vehicle is None or equipment is None:
        raise not_found("Vehicle", vehicle_id)
    operation = db.get(PortOperation, payload.operation_id)
    if operation is None:
        raise not_found("Port operation", payload.operation_id)
    driver = db.get(Driver, payload.driver_id) if payload.driver_id else None
    if payload.driver_id and driver is None:
        raise not_found("Driver", payload.driver_id)
    assignment = create_assignment(db, operation, equipment, driver, payload.allocation_score)
    db.commit()
    db.refresh(assignment)
    data = model_to_dict(assignment)
    await broadcast_event("assignment.created", "resource_assignment", assignment.assignment_id, data)
    return created(data, "Vehicle assigned to operation.")
