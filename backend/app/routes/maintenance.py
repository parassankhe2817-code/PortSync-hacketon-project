"""Maintenance routes: report, start, complete and cancel."""

from fastapi import APIRouter, Query
from sqlalchemy import func, select

from app.models import Equipment, Maintenance
from app.schemas.maintenance import MaintenanceComplete, MaintenanceCreate, MaintenanceUpdate
from app.security.deps import DbSession, OperatorUser
from app.services.maintenance import (
    cancel_maintenance,
    complete_maintenance,
    create_maintenance,
    start_maintenance,
)
from app.utils.errors import conflict, not_found
from app.utils.responses import created, ok, page_params, pagination_meta
from app.utils.serialization import model_to_dict
from app.websocket.manager import broadcast_event

router = APIRouter(prefix="/api/maintenance", tags=["Maintenance"])


def _maintenance_dict(db, record: Maintenance) -> dict:
    data = model_to_dict(record)
    equipment = db.get(Equipment, record.equipment_id)
    data["equipment"] = model_to_dict(equipment) if equipment else None
    return data


@router.get("")
def list_maintenance(
    db: DbSession,
    _: OperatorUser,
    page: int = Query(1, ge=1),
    page_size: int | None = Query(None, ge=1, le=100),
    status: str | None = None,
    equipment_id: int | None = None,
):
    page, page_size = page_params(page, page_size)
    stmt = select(Maintenance).order_by(Maintenance.maintenance_id)
    if status:
        stmt = stmt.where(Maintenance.status == status)
    if equipment_id:
        stmt = stmt.where(Maintenance.equipment_id == equipment_id)
    total = int(db.scalar(select(func.count()).select_from(stmt.order_by(None).subquery())) or 0)
    records = db.scalars(stmt.offset((page - 1) * page_size).limit(page_size)).all()
    return ok(
        [_maintenance_dict(db, r) for r in records],
        "Maintenance records retrieved.",
        pagination_meta(total, page, page_size),
    )


@router.post("", status_code=201)
async def report_problem(payload: MaintenanceCreate, db: DbSession, _: OperatorUser):
    equipment = db.get(Equipment, payload.equipment_id)
    if equipment is None:
        raise not_found("Equipment", payload.equipment_id)
    record = create_maintenance(db, equipment, payload.issue_description)
    db.commit()
    db.refresh(record)
    data = _maintenance_dict(db, record)
    await broadcast_event("maintenance.reported", "maintenance", record.maintenance_id, data)
    return created(data, "Maintenance problem reported.")


@router.get("/{maintenance_id}")
def get_maintenance(maintenance_id: int, db: DbSession, _: OperatorUser):
    record = db.get(Maintenance, maintenance_id)
    if record is None:
        raise not_found("Maintenance record", maintenance_id)
    return ok(_maintenance_dict(db, record), "Maintenance record retrieved.")


@router.patch("/{maintenance_id}")
async def update_maintenance(
    maintenance_id: int, payload: MaintenanceUpdate, db: DbSession, _: OperatorUser
):
    record = db.get(Maintenance, maintenance_id)
    if record is None:
        raise not_found("Maintenance record", maintenance_id)
    values = payload.model_dump(exclude_unset=True)
    if "issue_description" in values:
        record.issue_description = values["issue_description"]
    if "status" in values and values["status"] != record.status:
        status = values["status"]
        if status == "IN_PROGRESS":
            start_maintenance(db, record)
        elif status == "COMPLETED":
            complete_maintenance(db, record)
        elif status == "CANCELLED":
            cancel_maintenance(db, record)
        elif status == "REPORTED":
            raise conflict(
                "A maintenance record cannot be moved back to REPORTED.",
                "INVALID_MAINTENANCE_STATUS",
            )
    db.commit()
    db.refresh(record)
    data = _maintenance_dict(db, record)
    await broadcast_event("maintenance.updated", "maintenance", record.maintenance_id, data)
    return ok(data, "Maintenance record updated.")


@router.post("/{maintenance_id}/start")
async def start(maintenance_id: int, db: DbSession, _: OperatorUser):
    record = db.get(Maintenance, maintenance_id)
    if record is None:
        raise not_found("Maintenance record", maintenance_id)
    start_maintenance(db, record)
    db.commit()
    db.refresh(record)
    data = _maintenance_dict(db, record)
    equipment = db.get(Equipment, record.equipment_id)
    await broadcast_event("maintenance.started", "maintenance", record.maintenance_id, data)
    if equipment:
        await broadcast_event("equipment.status_changed", "equipment", equipment.equipment_id, model_to_dict(equipment))
    return ok(data, "Maintenance started; equipment marked MAINTENANCE.")


@router.post("/{maintenance_id}/complete")
async def complete(
    maintenance_id: int, db: DbSession, _: OperatorUser, payload: MaintenanceComplete | None = None
):
    record = db.get(Maintenance, maintenance_id)
    if record is None:
        raise not_found("Maintenance record", maintenance_id)
    complete_maintenance(
        db, record, payload.restored_health_score if payload else None
    )
    db.commit()
    db.refresh(record)
    data = _maintenance_dict(db, record)
    equipment = db.get(Equipment, record.equipment_id)
    await broadcast_event("maintenance.completed", "maintenance", record.maintenance_id, data)
    if equipment:
        await broadcast_event("equipment.status_changed", "equipment", equipment.equipment_id, model_to_dict(equipment))
    return ok(data, "Maintenance completed; availability restored.")


@router.post("/{maintenance_id}/cancel")
async def cancel(maintenance_id: int, db: DbSession, _: OperatorUser):
    record = db.get(Maintenance, maintenance_id)
    if record is None:
        raise not_found("Maintenance record", maintenance_id)
    cancel_maintenance(db, record)
    db.commit()
    db.refresh(record)
    data = _maintenance_dict(db, record)
    equipment = db.get(Equipment, record.equipment_id)
    await broadcast_event("maintenance.cancelled", "maintenance", record.maintenance_id, data)
    if equipment:
        await broadcast_event("equipment.status_changed", "equipment", equipment.equipment_id, model_to_dict(equipment))
    return ok(data, "Maintenance cancelled.")
