"""Dock routes: management, availability and occupancy."""

from fastapi import APIRouter, Query
from sqlalchemy import func, or_, select

from app.models import BerthAssignment, Crane, Dock, Ship
from app.schemas.dock import DockCreate, DockUpdate
from app.security.deps import DbSession, ManagerUser, OperatorUser
from app.utils.errors import conflict, not_found
from app.utils.responses import created, no_content, ok, page_params, paginate
from app.utils.serialization import model_to_dict
from app.websocket.manager import broadcast_event

router = APIRouter(prefix="/api/docks", tags=["Docks"])


@router.get("")
def list_docks(
    db: DbSession,
    _: OperatorUser,
    page: int = Query(1, ge=1),
    page_size: int | None = Query(None, ge=1, le=100),
    status: str | None = None,
    search: str | None = None,
):
    page, page_size = page_params(page, page_size)
    stmt = select(Dock).order_by(Dock.dock_id)
    if status:
        stmt = stmt.where(Dock.status == status)
    if search:
        stmt = stmt.where(Dock.dock_name.ilike(f"%{search}%"))
    docks, meta = paginate(db, stmt, page, page_size)
    return ok([model_to_dict(d) for d in docks], "Docks retrieved.", meta)


@router.post("", status_code=201)
async def create_dock(payload: DockCreate, db: DbSession, _: ManagerUser):
    if db.scalars(select(Dock).where(Dock.dock_name == payload.dock_name)).first():
        raise conflict("A dock with this name already exists.", "DUPLICATE_DOCK_NAME")
    dock = Dock(**payload.model_dump())
    db.add(dock)
    db.commit()
    db.refresh(dock)
    data = model_to_dict(dock)
    await broadcast_event("dock.created", "dock", dock.dock_id, data)
    return created(data, "Dock created.")


@router.get("/{dock_id}")
def get_dock(dock_id: int, db: DbSession, _: OperatorUser):
    dock = db.get(Dock, dock_id)
    if dock is None:
        raise not_found("Dock", dock_id)
    data = model_to_dict(dock)
    berths = db.scalars(
        select(BerthAssignment)
        .where(BerthAssignment.dock_id == dock_id)
        .order_by(BerthAssignment.berth_assignment_id)
    ).all()
    data["berth_assignments"] = [model_to_dict(b) for b in berths]
    return ok(data, "Dock retrieved.")


@router.patch("/{dock_id}")
async def update_dock(dock_id: int, payload: DockUpdate, db: DbSession, _: ManagerUser):
    dock = db.get(Dock, dock_id)
    if dock is None:
        raise not_found("Dock", dock_id)
    values = payload.model_dump(exclude_unset=True)
    if "dock_name" in values and values["dock_name"] != dock.dock_name:
        if db.scalars(
            select(Dock).where(Dock.dock_name == values["dock_name"], Dock.dock_id != dock_id)
        ).first():
            raise conflict("A dock with this name already exists.", "DUPLICATE_DOCK_NAME")
    if values.get("status") in {"MAINTENANCE", "INACTIVE"} and dock.status == "OCCUPIED":
        raise conflict(
            "An occupied dock cannot be set to maintenance/inactive.",
            "DOCK_OCCUPIED",
        )
    for key, value in values.items():
        setattr(dock, key, value)
    db.commit()
    db.refresh(dock)
    data = model_to_dict(dock)
    await broadcast_event("dock.updated", "dock", dock.dock_id, data)
    return ok(data, "Dock updated.")


@router.delete("/{dock_id}", status_code=204)
async def delete_dock(dock_id: int, db: DbSession, _: ManagerUser):
    dock = db.get(Dock, dock_id)
    if dock is None:
        raise not_found("Dock", dock_id)
    berths = db.scalar(
        select(func.count()).select_from(BerthAssignment).where(BerthAssignment.dock_id == dock_id)
    )
    cranes = db.scalar(select(func.count()).select_from(Crane).where(Crane.dock_id == dock_id))
    if berths or cranes:
        raise conflict(
            "This dock is referenced by berth assignments or cranes and cannot be deleted.",
            "DOCK_REFERENCED",
        )
    db.delete(dock)
    db.commit()
    await broadcast_event("dock.deleted", "dock", dock_id, {"dock_id": dock_id})
    return no_content()


@router.get("/{dock_id}/availability")
def dock_availability(dock_id: int, db: DbSession, _: OperatorUser):
    dock = db.get(Dock, dock_id)
    if dock is None:
        raise not_found("Dock", dock_id)
    active = db.scalars(
        select(BerthAssignment).where(
            BerthAssignment.dock_id == dock_id, BerthAssignment.status == "ACTIVE"
        )
    ).first()
    next_planned = db.scalars(
        select(BerthAssignment)
        .where(
            BerthAssignment.dock_id == dock_id,
            BerthAssignment.status == "PLANNED",
        )
        .order_by(BerthAssignment.planned_start)
    ).first()
    ship = db.get(Ship, active.ship_id) if active else None
    return ok(
        {
            "dock_id": dock.dock_id,
            "dock_name": dock.dock_name,
            "status": dock.status,
            "available": dock.status == "AVAILABLE" and active is None,
            "active_berth": model_to_dict(active) if active else None,
            "current_ship": model_to_dict(ship) if ship else None,
            "next_planned_berth": model_to_dict(next_planned) if next_planned else None,
        },
        "Dock availability retrieved.",
    )


@router.get("/{dock_id}/occupancy")
def dock_occupancy(dock_id: int, db: DbSession, _: OperatorUser):
    dock = db.get(Dock, dock_id)
    if dock is None:
        raise not_found("Dock", dock_id)
    rows = db.execute(
        select(BerthAssignment.status, func.count())
        .where(BerthAssignment.dock_id == dock_id)
        .group_by(BerthAssignment.status)
    ).all()
    counts = {str(status): int(count) for status, count in rows}
    return ok(
        {
            "dock_id": dock.dock_id,
            "dock_name": dock.dock_name,
            "status": dock.status,
            "berth_counts": counts,
            "total_berth_assignments": sum(counts.values()),
        },
        "Dock occupancy retrieved.",
    )
