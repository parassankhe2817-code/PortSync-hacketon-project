"""Dispatch routes: road-only dispatch, containers, status and delays."""

from fastapi import APIRouter, Query
from sqlalchemy import func, select

from app.models import Container, Dispatch, DispatchContainer, Driver, Vehicle
from app.schemas.dispatch import (
    DispatchContainers,
    DispatchCreate,
    DispatchStatusUpdate,
    DispatchUpdate,
)
from app.security.deps import DbSession, ManagerUser, OperatorUser
from app.services.dispatch import (
    add_containers,
    apply_dispatch_status,
    dispatch_container_ids,
    remove_container,
    total_dispatch_weight,
    validate_dispatch_load,
    validate_dispatch_resources,
)
from app.services.operations import refresh_delayed_dispatches
from app.utils.errors import conflict, not_found
from app.utils.responses import created, no_content, ok, page_params, pagination_meta
from app.utils.serialization import model_to_dict
from app.utils.timeutils import as_naive_utc, utcnow
from app.websocket.manager import broadcast_event

router = APIRouter(prefix="/api/dispatch", tags=["Dispatch"])


def _dispatch_dict(db, dispatch: Dispatch) -> dict:
    data = model_to_dict(dispatch)
    vehicle = db.get(Vehicle, dispatch.vehicle_id)
    driver = db.get(Driver, dispatch.driver_id)
    containers = db.scalars(
        select(Container)
        .join(DispatchContainer, DispatchContainer.container_id == Container.container_id)
        .where(DispatchContainer.dispatch_id == dispatch.dispatch_id)
        .order_by(Container.container_id)
    ).all()
    data["vehicle"] = model_to_dict(vehicle) if vehicle else None
    data["driver"] = model_to_dict(driver) if driver else None
    data["containers"] = [model_to_dict(c) for c in containers]
    data["total_weight_tonnes"] = float(total_dispatch_weight(db, dispatch.dispatch_id))
    data["is_delayed"] = (
        dispatch.status not in {"DELIVERED", "CANCELLED"}
        and dispatch.expected_delivery is not None
        and dispatch.expected_delivery < utcnow()
    )
    return data


@router.get("")
def list_dispatches(
    db: DbSession,
    _: OperatorUser,
    page: int = Query(1, ge=1),
    page_size: int | None = Query(None, ge=1, le=100),
    status: str | None = None,
    vehicle_id: int | None = None,
    driver_id: int | None = None,
):
    refresh_delayed_dispatches(db)
    db.commit()
    page, page_size = page_params(page, page_size)
    stmt = select(Dispatch).order_by(Dispatch.dispatch_id)
    if status:
        stmt = stmt.where(Dispatch.status == status)
    if vehicle_id:
        stmt = stmt.where(Dispatch.vehicle_id == vehicle_id)
    if driver_id:
        stmt = stmt.where(Dispatch.driver_id == driver_id)
    total = int(db.scalar(select(func.count()).select_from(stmt.order_by(None).subquery())) or 0)
    dispatches = db.scalars(stmt.offset((page - 1) * page_size).limit(page_size)).all()
    return ok(
        [_dispatch_dict(db, d) for d in dispatches],
        "Dispatches retrieved.",
        pagination_meta(total, page, page_size),
    )


@router.get("/delayed")
def delayed_dispatches(db: DbSession, _: OperatorUser):
    refresh_delayed_dispatches(db)
    db.commit()
    dispatches = db.scalars(
        select(Dispatch).where(Dispatch.status == "DELAYED").order_by(Dispatch.dispatch_id)
    ).all()
    return ok([_dispatch_dict(db, d) for d in dispatches], "Delayed dispatches retrieved.")


@router.post("", status_code=201)
async def create_dispatch(payload: DispatchCreate, db: DbSession, _: OperatorUser):
    validate_dispatch_resources(db, payload.vehicle_id, payload.driver_id)
    if payload.status not in {"PLANNED", "IN_TRANSIT"}:
        raise conflict(
            "A new dispatch can only start as PLANNED or IN_TRANSIT.",
            "INVALID_DISPATCH_STATUS",
        )
    dispatch = Dispatch(
        vehicle_id=payload.vehicle_id,
        driver_id=payload.driver_id,
        destination=payload.destination,
        dispatch_time=as_naive_utc(payload.dispatch_time),
        expected_delivery=as_naive_utc(payload.expected_delivery),
        status="PLANNED",
    )
    db.add(dispatch)
    db.flush()
    if payload.container_ids:
        add_containers(db, dispatch, payload.container_ids)
    validate_dispatch_load(db, dispatch)
    if payload.status == "IN_TRANSIT":
        apply_dispatch_status(db, dispatch, "IN_TRANSIT")
    db.commit()
    db.refresh(dispatch)
    data = _dispatch_dict(db, dispatch)
    await broadcast_event("dispatch.created", "dispatch", dispatch.dispatch_id, data)
    return created(data, "Dispatch created.")


@router.get("/{dispatch_id}")
def get_dispatch(dispatch_id: int, db: DbSession, _: OperatorUser):
    dispatch = db.get(Dispatch, dispatch_id)
    if dispatch is None:
        raise not_found("Dispatch", dispatch_id)
    return ok(_dispatch_dict(db, dispatch), "Dispatch retrieved.")


@router.patch("/{dispatch_id}")
async def update_dispatch(
    dispatch_id: int, payload: DispatchUpdate, db: DbSession, _: OperatorUser
):
    dispatch = db.get(Dispatch, dispatch_id)
    if dispatch is None:
        raise not_found("Dispatch", dispatch_id)
    if dispatch.status in {"DELIVERED", "CANCELLED"}:
        raise conflict(
            f"Cannot update a dispatch with status {dispatch.status}.",
            "INVALID_DISPATCH_STATUS",
        )
    values = payload.model_dump(exclude_unset=True)
    if "vehicle_id" in values or "driver_id" in values:
        validate_dispatch_resources(
            db,
            values.get("vehicle_id", dispatch.vehicle_id),
            values.get("driver_id", dispatch.driver_id),
        )
    for key in ("dispatch_time", "expected_delivery"):
        if key in values:
            values[key] = as_naive_utc(values[key])
    for key, value in values.items():
        if key != "status":
            setattr(dispatch, key, value)
    if "vehicle_id" in values:
        validate_dispatch_load(db, dispatch)
    if "status" in values and values["status"] is not None:
        apply_dispatch_status(db, dispatch, values["status"])
    db.commit()
    db.refresh(dispatch)
    data = _dispatch_dict(db, dispatch)
    await broadcast_event("dispatch.updated", "dispatch", dispatch.dispatch_id, data)
    return ok(data, "Dispatch updated.")


@router.delete("/{dispatch_id}", status_code=204)
async def delete_dispatch(dispatch_id: int, db: DbSession, _: ManagerUser):
    dispatch = db.get(Dispatch, dispatch_id)
    if dispatch is None:
        raise not_found("Dispatch", dispatch_id)
    if dispatch.status not in {"PLANNED", "CANCELLED"}:
        raise conflict(
            "Only a PLANNED or CANCELLED dispatch can be deleted.",
            "INVALID_DISPATCH_STATUS",
        )
    for container_id in dispatch_container_ids(db, dispatch_id):
        link = db.get(
            DispatchContainer,
            {"dispatch_id": dispatch_id, "container_id": container_id},
        )
        if link is not None:
            db.delete(link)
    db.flush()
    db.delete(dispatch)
    db.commit()
    await broadcast_event("dispatch.deleted", "dispatch", dispatch_id, {"dispatch_id": dispatch_id})
    return no_content()


@router.post("/{dispatch_id}/containers")
async def add_dispatch_containers(
    dispatch_id: int, payload: DispatchContainers, db: DbSession, _: OperatorUser
):
    dispatch = db.get(Dispatch, dispatch_id)
    if dispatch is None:
        raise not_found("Dispatch", dispatch_id)
    if dispatch.status in {"DELIVERED", "CANCELLED"}:
        raise conflict("Containers cannot be added to a closed dispatch.", "INVALID_DISPATCH_STATUS")
    add_containers(db, dispatch, payload.container_ids)
    db.commit()
    db.refresh(dispatch)
    data = _dispatch_dict(db, dispatch)
    await broadcast_event("dispatch.containers_changed", "dispatch", dispatch.dispatch_id, data)
    return ok(data, "Containers added to dispatch.")


@router.delete("/{dispatch_id}/containers/{container_id}")
async def remove_dispatch_container(
    dispatch_id: int, container_id: int, db: DbSession, _: OperatorUser
):
    dispatch = db.get(Dispatch, dispatch_id)
    if dispatch is None:
        raise not_found("Dispatch", dispatch_id)
    if dispatch.status in {"DELIVERED", "CANCELLED"}:
        raise conflict("Containers cannot be removed from a closed dispatch.", "INVALID_DISPATCH_STATUS")
    remove_container(db, dispatch, container_id)
    db.commit()
    db.refresh(dispatch)
    data = _dispatch_dict(db, dispatch)
    await broadcast_event("dispatch.containers_changed", "dispatch", dispatch.dispatch_id, data)
    return ok(data, "Container removed from dispatch.")


@router.post("/{dispatch_id}/status")
async def update_dispatch_status(
    dispatch_id: int, payload: DispatchStatusUpdate, db: DbSession, _: OperatorUser
):
    dispatch = db.get(Dispatch, dispatch_id)
    if dispatch is None:
        raise not_found("Dispatch", dispatch_id)
    if payload.actual_delivery is not None:
        dispatch.actual_delivery = as_naive_utc(payload.actual_delivery)
    apply_dispatch_status(db, dispatch, payload.status)
    db.commit()
    db.refresh(dispatch)
    data = _dispatch_dict(db, dispatch)
    await broadcast_event("dispatch.status_changed", "dispatch", dispatch.dispatch_id, data)
    for container in data["containers"]:
        await broadcast_event("container.moved", "container", container["container_id"], container)
    return ok(data, "Dispatch status updated and linked containers synchronised.")
