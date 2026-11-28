"""Ship routes: registration, tracking, status flow and CRUD."""

from datetime import datetime

from fastapi import APIRouter, Query
from sqlalchemy import func, or_, select

from app.models import Alert, BerthAssignment, Container, PortOperation, Ship
from app.schemas.ship import ShipCreate, ShipStatusUpdate, ShipUpdate
from app.security.deps import DbSession, ManagerUser, OperatorUser
from app.utils.errors import conflict, not_found
from app.utils.responses import created, no_content, ok, page_params, paginate
from app.utils.serialization import jsonable, model_to_dict
from app.utils.timeutils import as_naive_utc, utcnow
from app.websocket.manager import broadcast_event

router = APIRouter(prefix="/api/ships", tags=["Ships"])

VALID_TRANSITIONS = {
    "EXPECTED": {"WAITING", "DOCKED", "DEPARTED"},
    "WAITING": {"DOCKED", "OPERATING", "DEPARTED"},
    "DOCKED": {"OPERATING", "DEPARTED"},
    "OPERATING": {"DEPARTED"},
    "DEPARTED": set(),
}


def _ship_detail(db, ship: Ship) -> dict:
    data = model_to_dict(ship)
    containers = db.scalars(
        select(Container).where(Container.ship_id == ship.ship_id).order_by(Container.container_id)
    ).all()
    operations = db.scalars(
        select(PortOperation)
        .where(PortOperation.ship_id == ship.ship_id)
        .order_by(PortOperation.operation_id)
    ).all()
    berths = db.scalars(
        select(BerthAssignment)
        .where(BerthAssignment.ship_id == ship.ship_id)
        .order_by(BerthAssignment.berth_assignment_id)
    ).all()
    data["containers"] = [model_to_dict(c) for c in containers]
    data["operations"] = [model_to_dict(o) for o in operations]
    data["berth_assignments"] = [model_to_dict(b) for b in berths]
    return data


@router.get("")
def list_ships(
    db: DbSession,
    _: OperatorUser,
    page: int = Query(1, ge=1),
    page_size: int | None = Query(None, ge=1, le=100),
    status: str | None = None,
    priority: str | None = None,
    search: str | None = None,
):
    page, page_size = page_params(page, page_size)
    stmt = select(Ship).order_by(Ship.ship_id)
    if status:
        stmt = stmt.where(Ship.status == status)
    if priority:
        stmt = stmt.where(Ship.priority == priority)
    if search:
        like = f"%{search}%"
        stmt = stmt.where(or_(Ship.ship_name.ilike(like), Ship.imo_number.ilike(like)))
    ships, meta = paginate(db, stmt, page, page_size)
    return ok([model_to_dict(s) for s in ships], "Ships retrieved.", meta)


@router.post("", status_code=201)
async def create_ship(payload: ShipCreate, db: DbSession, _: OperatorUser):
    existing = db.scalars(select(Ship).where(Ship.imo_number == payload.imo_number)).first()
    if existing is not None:
        raise conflict("A ship with this IMO number already exists.", "DUPLICATE_IMO")
    ship = Ship(
        ship_name=payload.ship_name,
        imo_number=payload.imo_number,
        ship_type=payload.ship_type,
        length_m=payload.length_m,
        draft_m=payload.draft_m,
        cargo_capacity_teu=payload.cargo_capacity_teu,
        priority=payload.priority,
        arrival_time=as_naive_utc(payload.arrival_time),
        estimated_departure=as_naive_utc(payload.estimated_departure),
        status=payload.status,
    )
    db.add(ship)
    db.commit()
    db.refresh(ship)
    data = model_to_dict(ship)
    await broadcast_event("ship.created", "ship", ship.ship_id, data)
    return created(data, "Ship registered.")


@router.get("/{ship_id}")
def get_ship(ship_id: int, db: DbSession, _: OperatorUser):
    ship = db.get(Ship, ship_id)
    if ship is None:
        raise not_found("Ship", ship_id)
    return ok(_ship_detail(db, ship), "Ship retrieved.")


@router.put("/{ship_id}")
@router.patch("/{ship_id}")
async def update_ship(ship_id: int, payload: ShipUpdate, db: DbSession, _: OperatorUser):
    ship = db.get(Ship, ship_id)
    if ship is None:
        raise not_found("Ship", ship_id)
    values = payload.model_dump(exclude_unset=True)
    if "imo_number" in values and values["imo_number"] != ship.imo_number:
        duplicate = db.scalars(
            select(Ship).where(Ship.imo_number == values["imo_number"], Ship.ship_id != ship_id)
        ).first()
        if duplicate is not None:
            raise conflict("A ship with this IMO number already exists.", "DUPLICATE_IMO")
    for key in ("arrival_time", "estimated_departure"):
        if key in values:
            values[key] = as_naive_utc(values[key])
    for key, value in values.items():
        setattr(ship, key, value)
    db.commit()
    db.refresh(ship)
    data = model_to_dict(ship)
    await broadcast_event("ship.updated", "ship", ship.ship_id, data)
    return ok(data, "Ship updated.")


@router.delete("/{ship_id}", status_code=204)
async def delete_ship(ship_id: int, db: DbSession, _: ManagerUser):
    ship = db.get(Ship, ship_id)
    if ship is None:
        raise not_found("Ship", ship_id)
    related = (
        (db.scalar(select(func.count()).select_from(Container).where(Container.ship_id == ship_id)) or 0)
        + (
            db.scalar(
                select(func.count())
                .select_from(PortOperation)
                .where(PortOperation.ship_id == ship_id)
            )
            or 0
        )
        + (
            db.scalar(
                select(func.count())
                .select_from(BerthAssignment)
                .where(BerthAssignment.ship_id == ship_id)
            )
            or 0
        )
        + (db.scalar(select(func.count()).select_from(Alert).where(Alert.ship_id == ship_id)) or 0)
    )
    if related:
        raise conflict(
            "This ship has related containers, operations, berths or alerts and cannot be deleted.",
            "SHIP_REFERENCED",
        )
    db.delete(ship)
    db.commit()
    await broadcast_event("ship.deleted", "ship", ship_id, {"ship_id": ship_id})
    return no_content()


@router.patch("/{ship_id}/status")
async def update_ship_status(
    ship_id: int, payload: ShipStatusUpdate, db: DbSession, _: OperatorUser
):
    ship = db.get(Ship, ship_id)
    if ship is None:
        raise not_found("Ship", ship_id)
    target = payload.status
    if target not in VALID_TRANSITIONS.get(ship.status, set()) and target != ship.status:
        raise conflict(
            f"Cannot change ship status from {ship.status} to {target}.",
            "INVALID_SHIP_TRANSITION",
        )
    if target == "DEPARTED":
        active = db.scalars(
            select(BerthAssignment).where(
                BerthAssignment.ship_id == ship_id,
                BerthAssignment.status == "ACTIVE",
            )
        ).first()
        if active is not None:
            raise conflict(
                "Complete or cancel the active berth before the ship departs.",
                "ACTIVE_BERTH_EXISTS",
            )
        ship.actual_departure = ship.actual_departure or utcnow()
    ship.status = target
    db.commit()
    db.refresh(ship)
    data = model_to_dict(ship)
    await broadcast_event("ship.status_changed", "ship", ship.ship_id, data)
    return ok(data, "Ship status updated.")


@router.post("/{ship_id}/arrival")
async def register_arrival(ship_id: int, db: DbSession, _: OperatorUser):
    ship = db.get(Ship, ship_id)
    if ship is None:
        raise not_found("Ship", ship_id)
    if ship.status == "DEPARTED":
        raise conflict("A departed ship cannot arrive again.", "SHIP_ALREADY_DEPARTED")
    ship.arrival_time = utcnow()
    if ship.status == "EXPECTED":
        ship.status = "WAITING"
    db.commit()
    db.refresh(ship)
    data = model_to_dict(ship)
    await broadcast_event("ship.arrived", "ship", ship.ship_id, data)
    return ok(data, "Ship arrival recorded.")


@router.post("/{ship_id}/departure")
async def register_departure(ship_id: int, db: DbSession, _: OperatorUser):
    ship = db.get(Ship, ship_id)
    if ship is None:
        raise not_found("Ship", ship_id)
    active = db.scalars(
        select(BerthAssignment).where(
            BerthAssignment.ship_id == ship_id,
            BerthAssignment.status == "ACTIVE",
        )
    ).first()
    if active is not None:
        raise conflict(
            "Complete or cancel the active berth before the ship departs.",
            "ACTIVE_BERTH_EXISTS",
        )
    ship.status = "DEPARTED"
    ship.actual_departure = utcnow()
    db.commit()
    db.refresh(ship)
    data = model_to_dict(ship)
    await broadcast_event("ship.departed", "ship", ship.ship_id, data)
    return ok(data, "Ship departure recorded.")
