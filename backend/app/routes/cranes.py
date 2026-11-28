"""Crane routes: CRUD, health, availability and assignment."""

from fastapi import APIRouter, Query
from sqlalchemy import func, or_, select

from app.config import settings
from app.models import (
    Alert,
    Crane,
    Dock,
    Driver,
    Equipment,
    Maintenance,
    PortOperation,
    ResourceAssignment,
)
from app.schemas.equipment import CraneAssign, CraneCreate, CraneUpdate
from app.security.deps import DbSession, ManagerUser, OperatorUser
from app.services.assignments import ACTIVE_ASSIGNMENT_STATUSES, create_assignment
from app.utils.errors import conflict, not_found
from app.utils.responses import created, no_content, ok, page_params, paginate
from app.utils.serialization import model_to_dict
from app.websocket.manager import broadcast_event

router = APIRouter(prefix="/api/cranes", tags=["Cranes"])


def _crane_dict(crane: Crane, equipment: Equipment) -> dict:
    data = model_to_dict(equipment)
    data.update(
        {
            "dock_id": crane.dock_id,
            "lifting_capacity_tonnes": float(crane.lifting_capacity_tonnes),
            "crane_kind": crane.crane_kind,
        }
    )
    return data


@router.get("")
def list_cranes(
    db: DbSession,
    _: OperatorUser,
    page: int = Query(1, ge=1),
    page_size: int | None = Query(None, ge=1, le=100),
    status: str | None = None,
    dock_id: int | None = None,
    min_capacity: float | None = None,
    search: str | None = None,
):
    page, page_size = page_params(page, page_size)
    stmt = select(Crane, Equipment).join(Equipment, Equipment.equipment_id == Crane.equipment_id)
    if status:
        stmt = stmt.where(Equipment.status == status)
    if dock_id:
        stmt = stmt.where(Crane.dock_id == dock_id)
    if min_capacity is not None:
        stmt = stmt.where(Crane.lifting_capacity_tonnes >= min_capacity)
    if search:
        like = f"%{search}%"
        stmt = stmt.where(
            or_(Equipment.equipment_code.ilike(like), Equipment.equipment_name.ilike(like))
        )
    stmt = stmt.order_by(Crane.equipment_id)
    total = int(
        db.scalar(select(func.count()).select_from(stmt.order_by(None).subquery())) or 0
    )
    rows = db.execute(stmt.offset((page - 1) * page_size).limit(page_size)).all()
    from app.utils.responses import pagination_meta

    return ok(
        [_crane_dict(crane, equipment) for crane, equipment in rows],
        "Cranes retrieved.",
        pagination_meta(total, page, page_size),
    )


@router.get("/available")
def available_cranes(
    db: DbSession,
    _: OperatorUser,
    min_capacity: float | None = None,
    container_id: int | None = None,
):
    stmt = (
        select(Crane, Equipment)
        .join(Equipment, Equipment.equipment_id == Crane.equipment_id)
        .where(
            Equipment.status == "AVAILABLE",
            Equipment.health_score >= settings.low_health_threshold,
        )
    )
    if min_capacity is not None:
        stmt = stmt.where(Crane.lifting_capacity_tonnes >= min_capacity)
    if container_id is not None:
        from app.models import Container

        container = db.get(Container, container_id)
        if container is None:
            raise not_found("Container", container_id)
        stmt = stmt.where(Crane.lifting_capacity_tonnes >= container.weight_tonnes)
    rows = db.execute(stmt.order_by(Crane.lifting_capacity_tonnes.desc())).all()
    return ok([_crane_dict(c, e) for c, e in rows], "Available cranes retrieved.")


@router.post("", status_code=201)
async def create_crane(payload: CraneCreate, db: DbSession, _: ManagerUser):
    if db.scalars(
        select(Equipment).where(Equipment.equipment_code == payload.equipment_code)
    ).first():
        raise conflict("An equipment with this code already exists.", "DUPLICATE_EQUIPMENT_CODE")
    if payload.dock_id is not None and db.get(Dock, payload.dock_id) is None:
        raise not_found("Dock", payload.dock_id)
    equipment = Equipment(
        equipment_code=payload.equipment_code,
        equipment_name=payload.equipment_name,
        equipment_type="CRANE",
        location_description=payload.location_description,
        health_score=payload.health_score,
        status="AVAILABLE",
    )
    db.add(equipment)
    db.flush()
    crane = Crane(
        equipment_id=equipment.equipment_id,
        dock_id=payload.dock_id,
        lifting_capacity_tonnes=payload.lifting_capacity_tonnes,
        crane_kind=payload.crane_kind,
    )
    db.add(crane)
    db.commit()
    db.refresh(equipment)
    db.refresh(crane)
    data = _crane_dict(crane, equipment)
    await broadcast_event("crane.created", "equipment", equipment.equipment_id, data)
    return created(data, "Crane created with its equipment record.")


@router.get("/{crane_id}")
def get_crane(crane_id: int, db: DbSession, _: OperatorUser):
    crane = db.get(Crane, crane_id)
    if crane is None:
        raise not_found("Crane", crane_id)
    equipment = db.get(Equipment, crane_id)
    data = _crane_dict(crane, equipment)
    assignments = db.scalars(
        select(ResourceAssignment)
        .where(ResourceAssignment.equipment_id == crane_id)
        .order_by(ResourceAssignment.assignment_id.desc())
    ).all()
    data["assignments"] = [model_to_dict(a) for a in assignments]
    return ok(data, "Crane retrieved.")


@router.patch("/{crane_id}")
async def update_crane(crane_id: int, payload: CraneUpdate, db: DbSession, _: ManagerUser):
    crane = db.get(Crane, crane_id)
    equipment = db.get(Equipment, crane_id)
    if crane is None or equipment is None:
        raise not_found("Crane", crane_id)
    values = payload.model_dump(exclude_unset=True)
    if "equipment_code" in values and values["equipment_code"] != equipment.equipment_code:
        if db.scalars(
            select(Equipment).where(
                Equipment.equipment_code == values["equipment_code"],
                Equipment.equipment_id != crane_id,
            )
        ).first():
            raise conflict("An equipment with this code already exists.", "DUPLICATE_EQUIPMENT_CODE")
    if "dock_id" in values and values["dock_id"] is not None:
        if db.get(Dock, values["dock_id"]) is None:
            raise not_found("Dock", values["dock_id"])
    for field in ("equipment_code", "equipment_name", "location_description", "health_score"):
        if field in values:
            setattr(equipment, field, values.pop(field))
    for field in ("dock_id", "lifting_capacity_tonnes", "crane_kind"):
        if field in values:
            setattr(crane, field, values[field])
    db.commit()
    db.refresh(crane)
    db.refresh(equipment)
    data = _crane_dict(crane, equipment)
    await broadcast_event("crane.updated", "equipment", crane_id, data)
    return ok(data, "Crane updated.")


@router.delete("/{crane_id}", status_code=204)
async def delete_crane(crane_id: int, db: DbSession, _: ManagerUser):
    crane = db.get(Crane, crane_id)
    equipment = db.get(Equipment, crane_id)
    if crane is None or equipment is None:
        raise not_found("Crane", crane_id)
    references = (
        db.scalar(
            select(func.count())
            .select_from(ResourceAssignment)
            .where(ResourceAssignment.equipment_id == crane_id)
        )
        or 0
    ) + (
        db.scalar(
            select(func.count()).select_from(Maintenance).where(Maintenance.equipment_id == crane_id)
        )
        or 0
    ) + (
        db.scalar(select(func.count()).select_from(Alert).where(Alert.equipment_id == crane_id))
        or 0
    )
    if references:
        raise conflict(
            "This crane has assignments, maintenance or alerts and cannot be deleted.",
            "CRANE_REFERENCED",
        )
    db.delete(crane)
    db.flush()
    db.delete(equipment)
    db.commit()
    await broadcast_event("crane.deleted", "equipment", crane_id, {"equipment_id": crane_id})
    return no_content()


@router.get("/{crane_id}/health")
def crane_health(crane_id: int, db: DbSession, _: OperatorUser):
    crane = db.get(Crane, crane_id)
    equipment = db.get(Equipment, crane_id)
    if crane is None or equipment is None:
        raise not_found("Crane", crane_id)
    maintenance = db.scalars(
        select(Maintenance)
        .where(Maintenance.equipment_id == crane_id)
        .order_by(Maintenance.maintenance_id.desc())
    ).all()
    return ok(
        {
            "equipment_id": equipment.equipment_id,
            "equipment_code": equipment.equipment_code,
            "health_score": float(equipment.health_score),
            "status": equipment.status,
            "last_maintenance": equipment.last_maintenance,
            "recommendable": equipment.status == "AVAILABLE"
            and float(equipment.health_score) >= settings.low_health_threshold,
            "maintenance_history": [model_to_dict(m) for m in maintenance],
        },
        "Crane health retrieved.",
    )


@router.get("/{crane_id}/availability")
def crane_availability(crane_id: int, db: DbSession, _: OperatorUser):
    crane = db.get(Crane, crane_id)
    equipment = db.get(Equipment, crane_id)
    if crane is None or equipment is None:
        raise not_found("Crane", crane_id)
    active = db.scalars(
        select(ResourceAssignment).where(
            ResourceAssignment.equipment_id == crane_id,
            ResourceAssignment.status.in_(ACTIVE_ASSIGNMENT_STATUSES),
        )
    ).first()
    return ok(
        {
            "equipment_id": crane_id,
            "status": equipment.status,
            "health_score": float(equipment.health_score),
            "available": equipment.status == "AVAILABLE" and active is None,
            "recommendable": equipment.status == "AVAILABLE"
            and float(equipment.health_score) >= settings.low_health_threshold,
            "active_assignment": model_to_dict(active) if active else None,
        },
        "Crane availability retrieved.",
    )


@router.post("/{crane_id}/assign", status_code=201)
async def assign_crane(
    crane_id: int, payload: CraneAssign, db: DbSession, _: OperatorUser
):
    crane = db.get(Crane, crane_id)
    equipment = db.get(Equipment, crane_id)
    if crane is None or equipment is None:
        raise not_found("Crane", crane_id)
    operation = db.get(PortOperation, payload.operation_id)
    if operation is None:
        raise not_found("Port operation", payload.operation_id)
    driver = db.get(Driver, payload.driver_id) if payload.driver_id else None
    if payload.driver_id and driver is None:
        raise not_found("Driver", payload.driver_id)
    assignment = create_assignment(
        db, operation, equipment, driver, payload.allocation_score
    )
    db.commit()
    db.refresh(assignment)
    data = model_to_dict(assignment)
    await broadcast_event("assignment.created", "resource_assignment", assignment.assignment_id, data)
    return created(data, "Crane assigned to operation.")
