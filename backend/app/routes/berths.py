"""Berth assignment routes and lifecycle."""

from fastapi import APIRouter, Query
from sqlalchemy import select

from app.models import BerthAssignment, Dock, Ship
from app.schemas.dock import BerthComplete, BerthCreate, BerthUpdate
from app.security.deps import DbSession, OperatorUser
from app.services.berths import activate_berth, cancel_berth, complete_berth, validate_berth
from app.utils.errors import conflict, not_found
from app.utils.responses import created, ok, page_params, paginate
from app.utils.serialization import model_to_dict
from app.utils.timeutils import as_naive_utc, utcnow
from app.websocket.manager import broadcast_event

router = APIRouter(prefix="/api/berths", tags=["Berths"])


@router.get("")
def list_berths(
    db: DbSession,
    _: OperatorUser,
    page: int = Query(1, ge=1),
    page_size: int | None = Query(None, ge=1, le=100),
    status: str | None = None,
    dock_id: int | None = None,
    ship_id: int | None = None,
):
    page, page_size = page_params(page, page_size)
    stmt = select(BerthAssignment).order_by(BerthAssignment.berth_assignment_id)
    if status:
        stmt = stmt.where(BerthAssignment.status == status)
    if dock_id:
        stmt = stmt.where(BerthAssignment.dock_id == dock_id)
    if ship_id:
        stmt = stmt.where(BerthAssignment.ship_id == ship_id)
    berths, meta = paginate(db, stmt, page, page_size)
    return ok([model_to_dict(b) for b in berths], "Berth assignments retrieved.", meta)


@router.post("", status_code=201)
async def create_berth(payload: BerthCreate, db: DbSession, _: OperatorUser):
    ship = db.get(Ship, payload.ship_id)
    dock = db.get(Dock, payload.dock_id)
    if ship is None:
        raise not_found("Ship", payload.ship_id)
    if dock is None:
        raise not_found("Dock", payload.dock_id)
    start = as_naive_utc(payload.planned_start)
    end = as_naive_utc(payload.planned_end)
    validate_berth(db, ship, dock, start, end)
    berth = BerthAssignment(
        ship_id=ship.ship_id,
        dock_id=dock.dock_id,
        planned_start=start,
        planned_end=end,
        status="PLANNED",
    )
    db.add(berth)
    db.commit()
    db.refresh(berth)
    data = model_to_dict(berth)
    await broadcast_event("berth.created", "berth_assignment", berth.berth_assignment_id, data)
    return created(data, "Berth assignment planned.")


@router.get("/{berth_id}")
def get_berth(berth_id: int, db: DbSession, _: OperatorUser):
    berth = db.get(BerthAssignment, berth_id)
    if berth is None:
        raise not_found("Berth assignment", berth_id)
    data = model_to_dict(berth)
    ship = db.get(Ship, berth.ship_id)
    dock = db.get(Dock, berth.dock_id)
    data["ship"] = model_to_dict(ship) if ship else None
    data["dock"] = model_to_dict(dock) if dock else None
    return ok(data, "Berth assignment retrieved.")


@router.patch("/{berth_id}")
async def update_berth(berth_id: int, payload: BerthUpdate, db: DbSession, _: OperatorUser):
    berth = db.get(BerthAssignment, berth_id)
    if berth is None:
        raise not_found("Berth assignment", berth_id)
    if berth.status != "PLANNED":
        raise conflict("Only a PLANNED berth can be rescheduled.", "INVALID_BERTH_STATUS")
    ship = db.get(Ship, berth.ship_id)
    dock = db.get(Dock, berth.dock_id)
    if ship is None or dock is None:
        raise conflict("The ship or dock for this berth no longer exists.")
    start = as_naive_utc(payload.planned_start) if payload.planned_start else berth.planned_start
    end = as_naive_utc(payload.planned_end) if payload.planned_end else berth.planned_end
    validate_berth(
        db, ship, dock, start, end, exclude_assignment_id=berth.berth_assignment_id
    )
    berth.planned_start = start
    berth.planned_end = end
    db.commit()
    db.refresh(berth)
    data = model_to_dict(berth)
    await broadcast_event("berth.updated", "berth_assignment", berth.berth_assignment_id, data)
    return ok(data, "Berth assignment updated.")


@router.post("/{berth_id}/activate")
async def activate(berth_id: int, db: DbSession, _: OperatorUser):
    berth = db.get(BerthAssignment, berth_id)
    if berth is None:
        raise not_found("Berth assignment", berth_id)
    activate_berth(db, berth)
    db.commit()
    db.refresh(berth)
    data = model_to_dict(berth)
    ship = db.get(Ship, berth.ship_id)
    dock = db.get(Dock, berth.dock_id)
    await broadcast_event("berth.activated", "berth_assignment", berth.berth_assignment_id, data)
    await broadcast_event("dock.occupancy_changed", "dock", berth.dock_id, model_to_dict(dock))
    if ship:
        await broadcast_event("ship.status_changed", "ship", ship.ship_id, model_to_dict(ship))
    return ok(data, "Berth activated; ship docked and dock occupied.")


@router.post("/{berth_id}/complete")
async def complete(berth_id: int, db: DbSession, _: OperatorUser, payload: BerthComplete | None = None):
    berth = db.get(BerthAssignment, berth_id)
    if berth is None:
        raise not_found("Berth assignment", berth_id)
    complete_berth(db, berth, payload.ship_status if payload else "OPERATING")
    db.commit()
    db.refresh(berth)
    data = model_to_dict(berth)
    ship = db.get(Ship, berth.ship_id)
    dock = db.get(Dock, berth.dock_id)
    await broadcast_event("berth.completed", "berth_assignment", berth.berth_assignment_id, data)
    await broadcast_event("dock.occupancy_changed", "dock", berth.dock_id, model_to_dict(dock))
    if ship:
        await broadcast_event("ship.status_changed", "ship", ship.ship_id, model_to_dict(ship))
    return ok(data, "Berth completed; dock released.")


@router.post("/{berth_id}/cancel")
async def cancel(berth_id: int, db: DbSession, _: OperatorUser):
    berth = db.get(BerthAssignment, berth_id)
    if berth is None:
        raise not_found("Berth assignment", berth_id)
    cancel_berth(db, berth)
    db.commit()
    db.refresh(berth)
    data = model_to_dict(berth)
    dock = db.get(Dock, berth.dock_id)
    await broadcast_event("berth.cancelled", "berth_assignment", berth.berth_assignment_id, data)
    if dock:
        await broadcast_event("dock.occupancy_changed", "dock", dock.dock_id, model_to_dict(dock))
    return ok(data, "Berth assignment cancelled.")
