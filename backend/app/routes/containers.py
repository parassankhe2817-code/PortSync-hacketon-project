"""Container routes: tracking, warehouse assignment and event history."""

from fastapi import APIRouter, Query
from sqlalchemy import exists, func, or_, select

from app.models import (
    Container,
    ContainerEvent,
    Dispatch,
    DispatchContainer,
    PortOperation,
    Ship,
    Warehouse,
)
from app.schemas.container import (
    ContainerCreate,
    ContainerMove,
    ContainerUpdate,
    WarehouseAssign,
)
from app.security.deps import DbSession, ManagerUser, OperatorUser
from app.services.containers import (
    add_container_event,
    assign_to_warehouse,
    change_warehouse_occupancy,
    container_teu,
    remove_from_warehouse,
)
from app.utils.errors import conflict, not_found, validation_error
from app.utils.responses import created, no_content, ok, page_params, pagination_meta
from app.utils.serialization import model_to_dict
from app.utils.timeutils import utcnow
from app.websocket.manager import broadcast_event

router = APIRouter(prefix="/api/containers", tags=["Containers"])


def _container_query():
    return select(Container).order_by(Container.container_id)


@router.get("")
def list_containers(
    db: DbSession,
    _: OperatorUser,
    page: int = Query(1, ge=1),
    page_size: int | None = Query(None, ge=1, le=100),
    status: str | None = None,
    ship_id: int | None = None,
    warehouse_id: int | None = None,
    container_type: str | None = None,
    priority: str | None = None,
    search: str | None = None,
):
    page, page_size = page_params(page, page_size)
    stmt = _container_query()
    if status:
        stmt = stmt.where(Container.status == status)
    if ship_id:
        stmt = stmt.where(Container.ship_id == ship_id)
    if warehouse_id:
        stmt = stmt.where(Container.warehouse_id == warehouse_id)
    if container_type:
        stmt = stmt.where(Container.container_type == container_type)
    if priority:
        stmt = stmt.where(Container.priority == priority)
    if search:
        like = f"%{search}%"
        stmt = stmt.where(
            or_(
                Container.container_number.ilike(like),
                Container.current_location.ilike(like),
            )
        )
    total = int(db.scalar(select(func.count()).select_from(stmt.order_by(None).subquery())) or 0)
    containers = db.scalars(stmt.offset((page - 1) * page_size).limit(page_size)).all()
    return ok(
        [model_to_dict(c) for c in containers],
        "Containers retrieved.",
        pagination_meta(total, page, page_size),
    )


@router.get("/ready-for-dispatch")
def ready_for_dispatch(
    db: DbSession,
    _: OperatorUser,
    page: int = Query(1, ge=1),
    page_size: int | None = Query(None, ge=1, le=100),
):
    page, page_size = page_params(page, page_size)
    on_dispatch = exists(
        select(1)
        .select_from(DispatchContainer)
        .join(Dispatch, Dispatch.dispatch_id == DispatchContainer.dispatch_id)
        .where(
            DispatchContainer.container_id == Container.container_id,
            Dispatch.status != "CANCELLED",
        )
    )
    stmt = (
        select(Container)
        .where(Container.status.in_(["IN_WAREHOUSE", "IN_YARD"]), ~on_dispatch)
        .order_by(Container.priority.desc(), Container.container_id)
    )
    total = int(db.scalar(select(func.count()).select_from(stmt.order_by(None).subquery())) or 0)
    containers = db.scalars(stmt.offset((page - 1) * page_size).limit(page_size)).all()
    return ok(
        [model_to_dict(c) for c in containers],
        "Containers ready for dispatch retrieved.",
        pagination_meta(total, page, page_size),
    )


@router.post("", status_code=201)
async def create_container(payload: ContainerCreate, db: DbSession, _: OperatorUser):
    if db.scalars(
        select(Container).where(Container.container_number == payload.container_number)
    ).first():
        raise conflict("A container with this number already exists.", "DUPLICATE_CONTAINER_NUMBER")
    ship = db.get(Ship, payload.ship_id) if payload.ship_id else None
    if payload.ship_id and ship is None:
        raise not_found("Ship", payload.ship_id)
    warehouse = db.get(Warehouse, payload.warehouse_id) if payload.warehouse_id else None
    if payload.warehouse_id and warehouse is None:
        raise not_found("Warehouse", payload.warehouse_id)
    container = Container(
        container_number=payload.container_number,
        ship_id=payload.ship_id,
        warehouse_id=None,
        container_size=payload.container_size,
        container_type=payload.container_type,
        weight_tonnes=payload.weight_tonnes,
        priority=payload.priority,
        current_location=payload.current_location or (ship.ship_name if ship else None),
        status=payload.status,
    )
    db.add(container)
    db.flush()
    add_container_event(
        db,
        container,
        "ARRIVED",
        None,
        container.current_location,
        "Container registered",
    )
    if warehouse is not None:
        assign_to_warehouse(db, container, warehouse, "Container registered into warehouse")
    db.commit()
    db.refresh(container)
    data = model_to_dict(container)
    await broadcast_event("container.created", "container", container.container_id, data)
    if container.warehouse_id:
        wh = db.get(Warehouse, container.warehouse_id)
        if wh:
            await broadcast_event("warehouse.capacity_changed", "warehouse", wh.warehouse_id, model_to_dict(wh))
    return created(data, "Container registered.")


@router.get("/{container_id}")
def get_container(container_id: int, db: DbSession, _: OperatorUser):
    container = db.get(Container, container_id)
    if container is None:
        raise not_found("Container", container_id)
    data = model_to_dict(container)
    data["teu"] = container_teu(container)
    data["events"] = [
        model_to_dict(event)
        for event in db.scalars(
            select(ContainerEvent)
            .where(ContainerEvent.container_id == container_id)
            .order_by(ContainerEvent.event_time, ContainerEvent.event_id)
        ).all()
    ]
    return ok(data, "Container retrieved.")


@router.get("/{container_id}/events")
def container_events(container_id: int, db: DbSession, _: OperatorUser):
    container = db.get(Container, container_id)
    if container is None:
        raise not_found("Container", container_id)
    events = db.scalars(
        select(ContainerEvent)
        .where(ContainerEvent.container_id == container_id)
        .order_by(ContainerEvent.event_time, ContainerEvent.event_id)
    ).all()
    return ok([model_to_dict(e) for e in events], "Container events retrieved.")


@router.get("/{container_id}/track")
def track_container(container_id: int, db: DbSession, _: OperatorUser):
    container = db.get(Container, container_id)
    if container is None:
        raise not_found("Container", container_id)
    events = db.scalars(
        select(ContainerEvent)
        .where(ContainerEvent.container_id == container_id)
        .order_by(ContainerEvent.event_time, ContainerEvent.event_id)
    ).all()
    return ok(
        {
            "container": model_to_dict(container),
            "current_location": container.current_location,
            "status": container.status,
            "events": [model_to_dict(e) for e in events],
        },
        "Container tracking retrieved.",
    )


@router.patch("/{container_id}")
async def update_container(
    container_id: int, payload: ContainerUpdate, db: DbSession, _: OperatorUser
):
    container = db.get(Container, container_id)
    if container is None:
        raise not_found("Container", container_id)
    values = payload.model_dump(exclude_unset=True)
    old_location = container.current_location
    old_status = container.status
    old_size = container.container_size

    if values.get("ship_id") is not None and db.get(Ship, values["ship_id"]) is None:
        raise not_found("Ship", values["ship_id"])

    new_warehouse_id = values.pop("warehouse_id", None)
    if new_warehouse_id is not None and new_warehouse_id != container.warehouse_id:
        warehouse = db.get(Warehouse, new_warehouse_id)
        if warehouse is None:
            raise not_found("Warehouse", new_warehouse_id)
        assign_to_warehouse(db, container, warehouse)

    if "container_size" in values and container.warehouse_id:
        new_size = values["container_size"]
        if new_size != old_size:
            warehouse = db.get(Warehouse, container.warehouse_id)
            if warehouse is not None:
                change_warehouse_occupancy(
                    db, warehouse, container_teu(Container(container_size=new_size)) - container_teu(container)
                )

    new_status = values.get("status")
    if new_status == "IN_WAREHOUSE" and not container.warehouse_id:
        raise validation_error(
            "Assign a warehouse before setting the container status to IN_WAREHOUSE."
        )
    if container.warehouse_id and new_status and new_status != "IN_WAREHOUSE":
        remove_from_warehouse(
            db,
            container,
            values.get("current_location") or "Yard",
            new_status,
            "MOVED",
            "Container left the warehouse",
        )
        values.pop("status", None)
        values.pop("current_location", None)

    for key, value in values.items():
        setattr(container, key, value)

    if container.current_location != old_location or container.status != old_status:
        add_container_event(
            db,
            container,
            "STATUS_CHANGED",
            old_location,
            container.current_location,
            f"Status {old_status} -> {container.status}",
        )
    db.commit()
    db.refresh(container)
    data = model_to_dict(container)
    await broadcast_event("container.updated", "container", container.container_id, data)
    return ok(data, "Container updated.")


@router.delete("/{container_id}", status_code=204)
async def delete_container(container_id: int, db: DbSession, _: ManagerUser):
    container = db.get(Container, container_id)
    if container is None:
        raise not_found("Container", container_id)
    references = (
        db.scalar(
            select(func.count())
            .select_from(DispatchContainer)
            .where(DispatchContainer.container_id == container_id)
        )
        or 0
    ) + (
        db.scalar(
            select(func.count())
            .select_from(ContainerEvent)
            .where(ContainerEvent.container_id == container_id)
        )
        or 0
    ) + (
        db.scalar(
            select(func.count())
            .select_from(PortOperation)
            .where(PortOperation.container_id == container_id)
        )
        or 0
    )
    if references:
        raise conflict(
            "This container has events, operations or dispatches and cannot be deleted.",
            "CONTAINER_REFERENCED",
        )
    if container.warehouse_id:
        warehouse = db.get(Warehouse, container.warehouse_id)
        if warehouse is not None:
            change_warehouse_occupancy(db, warehouse, -container_teu(container))
    db.delete(container)
    db.commit()
    await broadcast_event("container.deleted", "container", container_id, {"container_id": container_id})
    return no_content()


@router.post("/{container_id}/warehouse")
async def assign_warehouse(
    container_id: int, payload: WarehouseAssign, db: DbSession, _: OperatorUser
):
    container = db.get(Container, container_id)
    if container is None:
        raise not_found("Container", container_id)
    warehouse = db.get(Warehouse, payload.warehouse_id)
    if warehouse is None:
        raise not_found("Warehouse", payload.warehouse_id)
    assign_to_warehouse(db, container, warehouse, payload.remarks)
    db.commit()
    db.refresh(container)
    data = model_to_dict(container)
    await broadcast_event("container.moved", "container", container.container_id, data)
    await broadcast_event(
        "warehouse.capacity_changed", "warehouse", warehouse.warehouse_id, model_to_dict(warehouse)
    )
    return ok(data, "Container assigned to warehouse; capacity updated.")


@router.delete("/{container_id}/warehouse")
async def remove_warehouse(container_id: int, db: DbSession, _: OperatorUser):
    container = db.get(Container, container_id)
    if container is None:
        raise not_found("Container", container_id)
    if not container.warehouse_id:
        raise conflict("This container is not in a warehouse.", "NOT_IN_WAREHOUSE")
    warehouse_id = container.warehouse_id
    warehouse = db.get(Warehouse, warehouse_id)
    remove_from_warehouse(
        db, container, "Yard", "IN_YARD", "MOVED", "Removed from warehouse to yard"
    )
    db.commit()
    db.refresh(container)
    data = model_to_dict(container)
    await broadcast_event("container.moved", "container", container.container_id, data)
    if warehouse is not None:
        await broadcast_event(
            "warehouse.capacity_changed", "warehouse", warehouse.warehouse_id, model_to_dict(warehouse)
        )
    return ok(data, "Container removed from warehouse; capacity released.")


@router.post("/{container_id}/move")
async def move_container(
    container_id: int, payload: ContainerMove, db: DbSession, _: OperatorUser
):
    container = db.get(Container, container_id)
    if container is None:
        raise not_found("Container", container_id)
    old_location = container.current_location
    old_status = container.status
    new_status = payload.status or container.status
    new_location = payload.current_location if payload.current_location is not None else container.current_location

    if new_status == "IN_WAREHOUSE" and not container.warehouse_id:
        raise validation_error("Assign a warehouse before moving a container to IN_WAREHOUSE.")
    if container.warehouse_id and new_status != "IN_WAREHOUSE":
        remove_from_warehouse(
            db, container, new_location, new_status, payload.event_type, payload.remarks
        )
    else:
        container.status = new_status
        container.current_location = new_location
        add_container_event(
            db, container, payload.event_type, old_location, new_location, payload.remarks
        )
    db.commit()
    db.refresh(container)
    data = model_to_dict(container)
    await broadcast_event("container.moved", "container", container.container_id, data)
    return ok(data, "Container movement recorded.")
