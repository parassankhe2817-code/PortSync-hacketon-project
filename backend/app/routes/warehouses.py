"""Warehouse routes: capacity, occupancy and container views."""

from fastapi import APIRouter, Query
from sqlalchemy import func, or_, select

from app.models import Container, ContainerEvent, Warehouse
from app.schemas.warehouse import WarehouseCreate, WarehouseUpdate
from app.security.deps import DbSession, ManagerUser, OperatorUser
from app.utils.errors import conflict, not_found, validation_error
from app.utils.responses import created, no_content, ok, page_params, pagination_meta
from app.utils.serialization import model_to_dict
from app.websocket.manager import broadcast_event

router = APIRouter(prefix="/api/warehouses", tags=["Warehouses"])


def _warehouse_dict(warehouse: Warehouse) -> dict:
    data = model_to_dict(warehouse)
    data["available_capacity_teu"] = (
        warehouse.total_capacity_teu - warehouse.occupied_capacity_teu
    )
    data["utilization_percent"] = (
        round((warehouse.occupied_capacity_teu / warehouse.total_capacity_teu) * 100.0, 2)
        if warehouse.total_capacity_teu
        else 100.0
    )
    return data


@router.get("")
def list_warehouses(
    db: DbSession,
    _: OperatorUser,
    page: int = Query(1, ge=1),
    page_size: int | None = Query(None, ge=1, le=100),
    status: str | None = None,
    search: str | None = None,
):
    page, page_size = page_params(page, page_size)
    stmt = select(Warehouse).order_by(Warehouse.warehouse_id)
    if status:
        stmt = stmt.where(Warehouse.status == status)
    if search:
        stmt = stmt.where(Warehouse.warehouse_name.ilike(f"%{search}%"))
    total = int(db.scalar(select(func.count()).select_from(stmt.order_by(None).subquery())) or 0)
    warehouses = db.scalars(stmt.offset((page - 1) * page_size).limit(page_size)).all()
    return ok(
        [_warehouse_dict(w) for w in warehouses],
        "Warehouses retrieved.",
        pagination_meta(total, page, page_size),
    )


@router.post("", status_code=201)
async def create_warehouse(payload: WarehouseCreate, db: DbSession, _: ManagerUser):
    if db.scalars(
        select(Warehouse).where(Warehouse.warehouse_name == payload.warehouse_name)
    ).first():
        raise conflict("A warehouse with this name already exists.", "DUPLICATE_WAREHOUSE_NAME")
    if payload.occupied_capacity_teu > payload.total_capacity_teu:
        raise validation_error("occupied_capacity_teu cannot exceed total_capacity_teu.")
    warehouse = Warehouse(**payload.model_dump())
    if warehouse.occupied_capacity_teu == warehouse.total_capacity_teu and warehouse.status not in {
        "MAINTENANCE",
        "INACTIVE",
    }:
        warehouse.status = "FULL"
    db.add(warehouse)
    db.commit()
    db.refresh(warehouse)
    data = _warehouse_dict(warehouse)
    await broadcast_event("warehouse.created", "warehouse", warehouse.warehouse_id, data)
    return created(data, "Warehouse registered.")


@router.get("/{warehouse_id}")
def get_warehouse(warehouse_id: int, db: DbSession, _: OperatorUser):
    warehouse = db.get(Warehouse, warehouse_id)
    if warehouse is None:
        raise not_found("Warehouse", warehouse_id)
    data = _warehouse_dict(warehouse)
    containers = db.scalars(
        select(Container)
        .where(Container.warehouse_id == warehouse_id)
        .order_by(Container.container_id)
    ).all()
    data["containers"] = [model_to_dict(c) for c in containers]
    return ok(data, "Warehouse retrieved.")


@router.patch("/{warehouse_id}")
async def update_warehouse(
    warehouse_id: int, payload: WarehouseUpdate, db: DbSession, _: ManagerUser
):
    warehouse = db.get(Warehouse, warehouse_id)
    if warehouse is None:
        raise not_found("Warehouse", warehouse_id)
    values = payload.model_dump(exclude_unset=True)
    if "warehouse_name" in values and values["warehouse_name"] != warehouse.warehouse_name:
        if db.scalars(
            select(Warehouse).where(
                Warehouse.warehouse_name == values["warehouse_name"],
                Warehouse.warehouse_id != warehouse_id,
            )
        ).first():
            raise conflict("A warehouse with this name already exists.", "DUPLICATE_WAREHOUSE_NAME")
    new_total = values.get("total_capacity_teu", warehouse.total_capacity_teu)
    new_occupied = values.get("occupied_capacity_teu", warehouse.occupied_capacity_teu)
    if new_occupied > new_total:
        raise validation_error("occupied_capacity_teu cannot exceed total_capacity_teu.")
    for key, value in values.items():
        setattr(warehouse, key, value)
    if warehouse.status not in {"MAINTENANCE", "INACTIVE"}:
        warehouse.status = "FULL" if warehouse.occupied_capacity_teu >= warehouse.total_capacity_teu else "ACTIVE"
    db.commit()
    db.refresh(warehouse)
    data = _warehouse_dict(warehouse)
    await broadcast_event("warehouse.updated", "warehouse", warehouse.warehouse_id, data)
    return ok(data, "Warehouse updated.")


@router.delete("/{warehouse_id}", status_code=204)
async def delete_warehouse(warehouse_id: int, db: DbSession, _: ManagerUser):
    warehouse = db.get(Warehouse, warehouse_id)
    if warehouse is None:
        raise not_found("Warehouse", warehouse_id)
    containers = db.scalar(
        select(func.count()).select_from(Container).where(Container.warehouse_id == warehouse_id)
    )
    if containers:
        raise conflict(
            "This warehouse still holds containers and cannot be deleted.",
            "WAREHOUSE_REFERENCED",
        )
    db.delete(warehouse)
    db.commit()
    await broadcast_event("warehouse.deleted", "warehouse", warehouse_id, {"warehouse_id": warehouse_id})
    return no_content()


@router.get("/{warehouse_id}/capacity")
def warehouse_capacity(warehouse_id: int, db: DbSession, _: OperatorUser):
    warehouse = db.get(Warehouse, warehouse_id)
    if warehouse is None:
        raise not_found("Warehouse", warehouse_id)
    return ok(_warehouse_dict(warehouse), "Warehouse capacity retrieved.")


@router.get("/{warehouse_id}/incoming")
def incoming_containers(warehouse_id: int, db: DbSession, _: OperatorUser):
    warehouse = db.get(Warehouse, warehouse_id)
    if warehouse is None:
        raise not_found("Warehouse", warehouse_id)
    rows = db.execute(
        select(ContainerEvent, Container)
        .join(Container, Container.container_id == ContainerEvent.container_id)
        .where(ContainerEvent.new_location == warehouse.warehouse_name)
        .order_by(ContainerEvent.event_time.desc())
    ).all()
    return ok(
        [
            {
                "event": model_to_dict(event),
                "container": model_to_dict(container),
            }
            for event, container in rows
        ],
        "Incoming container events retrieved from container_event.",
    )


@router.get("/{warehouse_id}/outgoing")
def outgoing_containers(warehouse_id: int, db: DbSession, _: OperatorUser):
    warehouse = db.get(Warehouse, warehouse_id)
    if warehouse is None:
        raise not_found("Warehouse", warehouse_id)
    rows = db.execute(
        select(ContainerEvent, Container)
        .join(Container, Container.container_id == ContainerEvent.container_id)
        .where(ContainerEvent.previous_location == warehouse.warehouse_name)
        .order_by(ContainerEvent.event_time.desc())
    ).all()
    return ok(
        [
            {
                "event": model_to_dict(event),
                "container": model_to_dict(container),
            }
            for event, container in rows
        ],
        "Outgoing container events retrieved from container_event.",
    )
