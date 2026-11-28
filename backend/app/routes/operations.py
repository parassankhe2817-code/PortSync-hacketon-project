"""Port operation routes: scheduling, progress and lifecycle."""

from fastapi import APIRouter, Query
from sqlalchemy import func, select

from app.models import Container, PortOperation, ResourceAssignment, Ship
from app.schemas.operation import OperationCreate, OperationUpdate
from app.security.deps import DbSession, OperatorUser
from app.services.operations import (
    operation_progress,
    refresh_delayed_operations,
)
from app.utils.errors import conflict, not_found
from app.utils.responses import created, ok, page_params, pagination_meta
from app.utils.serialization import model_to_dict
from app.utils.timeutils import as_naive_utc, utcnow
from app.websocket.manager import broadcast_event

router = APIRouter(prefix="/api/operations", tags=["Port Operations"])


def _operation_dict(db, operation: PortOperation) -> dict:
    data = model_to_dict(operation)
    data["progress_percent"] = operation_progress(operation)
    data["is_delayed"] = (
        operation.status not in {"COMPLETED", "CANCELLED"}
        and operation.scheduled_end is not None
        and operation.scheduled_end < utcnow()
    )
    ship = db.get(Ship, operation.ship_id)
    data["ship"] = model_to_dict(ship) if ship else None
    if operation.container_id:
        container = db.get(Container, operation.container_id)
        data["container"] = model_to_dict(container) if container else None
    assignments = db.scalars(
        select(ResourceAssignment)
        .where(ResourceAssignment.operation_id == operation.operation_id)
        .order_by(ResourceAssignment.assignment_id)
    ).all()
    data["assignments"] = [model_to_dict(a) for a in assignments]
    return data


@router.get("")
def list_operations(
    db: DbSession,
    _: OperatorUser,
    page: int = Query(1, ge=1),
    page_size: int | None = Query(None, ge=1, le=100),
    status: str | None = None,
    ship_id: int | None = None,
    operation_type: str | None = None,
):
    refresh_delayed_operations(db)
    db.commit()
    page, page_size = page_params(page, page_size)
    stmt = select(PortOperation).order_by(PortOperation.operation_id)
    if status:
        stmt = stmt.where(PortOperation.status == status)
    if ship_id:
        stmt = stmt.where(PortOperation.ship_id == ship_id)
    if operation_type:
        stmt = stmt.where(PortOperation.operation_type == operation_type)
    total = int(db.scalar(select(func.count()).select_from(stmt.order_by(None).subquery())) or 0)
    operations = db.scalars(stmt.offset((page - 1) * page_size).limit(page_size)).all()
    return ok(
        [_operation_dict(db, o) for o in operations],
        "Port operations retrieved.",
        pagination_meta(total, page, page_size),
    )


@router.get("/delayed")
def delayed_operations(db: DbSession, _: OperatorUser):
    refresh_delayed_operations(db)
    db.commit()
    operations = db.scalars(
        select(PortOperation).where(PortOperation.status == "DELAYED").order_by(PortOperation.operation_id)
    ).all()
    return ok([_operation_dict(db, o) for o in operations], "Delayed operations retrieved.")


@router.post("", status_code=201)
async def create_operation(payload: OperationCreate, db: DbSession, _: OperatorUser):
    if db.get(Ship, payload.ship_id) is None:
        raise not_found("Ship", payload.ship_id)
    if payload.container_id and db.get(Container, payload.container_id) is None:
        raise not_found("Container", payload.container_id)
    start = as_naive_utc(payload.scheduled_start)
    end = as_naive_utc(payload.scheduled_end)
    operation = PortOperation(
        ship_id=payload.ship_id,
        container_id=payload.container_id,
        operation_type=payload.operation_type,
        description=payload.description,
        scheduled_start=start,
        scheduled_end=end,
        status=payload.status,
    )
    if payload.status == "IN_PROGRESS":
        operation.actual_start = utcnow()
    elif payload.status == "COMPLETED":
        operation.actual_start = start or utcnow()
        operation.actual_end = end or utcnow()
    db.add(operation)
    db.commit()
    db.refresh(operation)
    data = _operation_dict(db, operation)
    await broadcast_event("operation.created", "port_operation", operation.operation_id, data)
    return created(data, "Port operation scheduled.")


@router.get("/{operation_id}")
def get_operation(operation_id: int, db: DbSession, _: OperatorUser):
    operation = db.get(PortOperation, operation_id)
    if operation is None:
        raise not_found("Port operation", operation_id)
    return ok(_operation_dict(db, operation), "Port operation retrieved.")


@router.patch("/{operation_id}")
async def update_operation(
    operation_id: int, payload: OperationUpdate, db: DbSession, _: OperatorUser
):
    operation = db.get(PortOperation, operation_id)
    if operation is None:
        raise not_found("Port operation", operation_id)
    values = payload.model_dump(exclude_unset=True)
    if values.get("container_id") is not None and db.get(Container, values["container_id"]) is None:
        raise not_found("Container", values["container_id"])
    for key in ("scheduled_start", "scheduled_end"):
        if key in values:
            values[key] = as_naive_utc(values[key])
    new_start = values.get("scheduled_start", operation.scheduled_start)
    new_end = values.get("scheduled_end", operation.scheduled_end)
    if new_start and new_end and new_end <= new_start:
        raise conflict("scheduled_end must be after scheduled_start.", "INVALID_TIME_WINDOW")
    for key, value in values.items():
        setattr(operation, key, value)
    db.commit()
    db.refresh(operation)
    data = _operation_dict(db, operation)
    await broadcast_event("operation.updated", "port_operation", operation.operation_id, data)
    return ok(data, "Port operation updated.")


@router.get("/{operation_id}/progress")
def get_progress(operation_id: int, db: DbSession, _: OperatorUser):
    operation = db.get(PortOperation, operation_id)
    if operation is None:
        raise not_found("Port operation", operation_id)
    return ok(
        {
            "operation_id": operation.operation_id,
            "status": operation.status,
            "progress_percent": operation_progress(operation),
            "scheduled_start": operation.scheduled_start,
            "scheduled_end": operation.scheduled_end,
            "actual_start": operation.actual_start,
            "actual_end": operation.actual_end,
        },
        "Operation progress retrieved.",
    )


@router.post("/{operation_id}/start")
async def start_operation(operation_id: int, db: DbSession, _: OperatorUser):
    operation = db.get(PortOperation, operation_id)
    if operation is None:
        raise not_found("Port operation", operation_id)
    if operation.status not in {"PENDING", "DELAYED"}:
        raise conflict(
            f"Cannot start an operation with status {operation.status}.",
            "INVALID_OPERATION_STATUS",
        )
    operation.status = "IN_PROGRESS"
    operation.actual_start = operation.actual_start or utcnow()
    db.commit()
    db.refresh(operation)
    data = _operation_dict(db, operation)
    await broadcast_event("operation.started", "port_operation", operation.operation_id, data)
    return ok(data, "Port operation started.")


@router.post("/{operation_id}/complete")
async def complete_operation(operation_id: int, db: DbSession, _: OperatorUser):
    operation = db.get(PortOperation, operation_id)
    if operation is None:
        raise not_found("Port operation", operation_id)
    if operation.status in {"COMPLETED", "CANCELLED"}:
        raise conflict(
            f"Cannot complete an operation with status {operation.status}.",
            "INVALID_OPERATION_STATUS",
        )
    operation.status = "COMPLETED"
    operation.actual_start = operation.actual_start or operation.scheduled_start or utcnow()
    operation.actual_end = utcnow()
    db.commit()
    db.refresh(operation)
    data = _operation_dict(db, operation)
    await broadcast_event("operation.completed", "port_operation", operation.operation_id, data)
    return ok(data, "Port operation completed.")


@router.post("/{operation_id}/cancel")
async def cancel_operation(operation_id: int, db: DbSession, _: OperatorUser):
    operation = db.get(PortOperation, operation_id)
    if operation is None:
        raise not_found("Port operation", operation_id)
    if operation.status in {"COMPLETED", "CANCELLED"}:
        raise conflict(
            f"Cannot cancel an operation with status {operation.status}.",
            "INVALID_OPERATION_STATUS",
        )
    operation.status = "CANCELLED"
    operation.actual_end = operation.actual_end or utcnow()
    db.commit()
    db.refresh(operation)
    data = _operation_dict(db, operation)
    await broadcast_event("operation.cancelled", "port_operation", operation.operation_id, data)
    return ok(data, "Port operation cancelled.")
