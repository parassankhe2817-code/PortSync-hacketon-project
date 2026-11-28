"""Container movement, TEU and warehouse-capacity rules."""

from __future__ import annotations

from datetime import timedelta

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.config import settings
from app.models import Container, ContainerEvent, Dispatch, DispatchContainer, Warehouse
from app.utils.errors import conflict
from app.utils.timeutils import utcnow

TEU_BY_SIZE = {"20FT": 1, "40FT": 2, "45FT": 2}


def container_teu(container: Container) -> int:
    return TEU_BY_SIZE.get(container.container_size, 1)


def add_container_event(
    db: Session,
    container: Container,
    event_type: str,
    previous_location: str | None,
    new_location: str | None,
    remarks: str | None = None,
) -> ContainerEvent:
    event = ContainerEvent(
        container_id=container.container_id,
        event_type=event_type,
        previous_location=previous_location,
        new_location=new_location,
        remarks=remarks,
    )
    db.add(event)
    return event


def _sync_warehouse_status(warehouse: Warehouse) -> None:
    if warehouse.status in {"MAINTENANCE", "INACTIVE"}:
        return
    if warehouse.occupied_capacity_teu >= warehouse.total_capacity_teu:
        warehouse.status = "FULL"
    else:
        warehouse.status = "ACTIVE"


def change_warehouse_occupancy(db: Session, warehouse: Warehouse, delta: int) -> None:
    new_value = warehouse.occupied_capacity_teu + delta
    if new_value < 0:
        raise conflict("Warehouse occupancy cannot become negative.")
    if new_value > warehouse.total_capacity_teu:
        raise conflict(
            "Warehouse capacity exceeded.",
            "WAREHOUSE_CAPACITY_EXCEEDED",
            {
                "warehouse_id": warehouse.warehouse_id,
                "total_capacity_teu": warehouse.total_capacity_teu,
                "occupied_capacity_teu": warehouse.occupied_capacity_teu,
                "requested_teu": delta,
            },
        )
    warehouse.occupied_capacity_teu = new_value
    _sync_warehouse_status(warehouse)


def assign_to_warehouse(
    db: Session,
    container: Container,
    warehouse: Warehouse,
    remarks: str | None = None,
) -> Container:
    if warehouse.status in {"MAINTENANCE", "INACTIVE"}:
        raise conflict(
            f"Warehouse {warehouse.warehouse_name} is not accepting containers.",
            "WAREHOUSE_UNAVAILABLE",
        )
    previous = container.current_location
    if container.warehouse_id and container.warehouse_id != warehouse.warehouse_id:
        old = db.get(Warehouse, container.warehouse_id)
        if old is not None:
            change_warehouse_occupancy(db, old, -container_teu(container))
    elif container.warehouse_id == warehouse.warehouse_id:
        container.status = "IN_WAREHOUSE"
        container.current_location = warehouse.warehouse_name
        return container

    change_warehouse_occupancy(db, warehouse, container_teu(container))
    container.warehouse_id = warehouse.warehouse_id
    container.status = "IN_WAREHOUSE"
    container.current_location = warehouse.warehouse_name
    add_container_event(
        db,
        container,
        "STORED",
        previous,
        warehouse.warehouse_name,
        remarks or f"Stored in {warehouse.warehouse_name}",
    )
    return container


def remove_from_warehouse(
    db: Session,
    container: Container,
    new_location: str | None,
    new_status: str,
    event_type: str = "MOVED",
    remarks: str | None = None,
) -> Container:
    previous = container.current_location
    if container.warehouse_id:
        warehouse = db.get(Warehouse, container.warehouse_id)
        if warehouse is not None:
            change_warehouse_occupancy(db, warehouse, -container_teu(container))
        container.warehouse_id = None
    container.current_location = new_location
    container.status = new_status
    add_container_event(db, container, event_type, previous, new_location, remarks)
    return container


def active_dispatch_container_ids(db: Session) -> set[int]:
    rows = db.execute(
        select(DispatchContainer.container_id)
        .join(Dispatch, Dispatch.dispatch_id == DispatchContainer.dispatch_id)
        .where(Dispatch.status.in_(["PLANNED", "IN_TRANSIT", "DELAYED"]))
    ).scalars()
    return set(rows)


def container_on_any_dispatch(db: Session, container_id: int) -> bool:
    row = db.execute(
        select(DispatchContainer.container_id)
        .join(Dispatch, Dispatch.dispatch_id == DispatchContainer.dispatch_id)
        .where(
            DispatchContainer.container_id == container_id,
            Dispatch.status != "CANCELLED",
        )
        .limit(1)
    ).first()
    return row is not None


def container_delay_cutoff():
    return utcnow() - timedelta(hours=settings.container_delay_hours)
