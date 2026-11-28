"""Driver routes: registration, duty, availability and assignments."""

from fastapi import APIRouter, Query
from sqlalchemy import func, or_, select

from app.models import Dispatch, Driver, Equipment, PortOperation, ResourceAssignment
from app.schemas.equipment import DriverAssign, DriverCreate, DriverDutyUpdate, DriverUpdate
from app.security.deps import DbSession, ManagerUser, OperatorUser
from app.services.assignments import (
    ACTIVE_ASSIGNMENT_STATUSES,
    ACTIVE_DISPATCH_STATUSES,
    create_assignment,
    driver_vehicle_pairings,
)
from app.utils.errors import ApiError, conflict, not_found
from app.utils.responses import created, no_content, ok, page_params, pagination_meta
from app.utils.serialization import model_to_dict
from app.utils.timeutils import parse_time, utcnow, within_shift
from app.websocket.manager import broadcast_event

router = APIRouter(prefix="/api/drivers", tags=["Drivers"])


def _times(payload) -> tuple:
    try:
        return parse_time(payload.shift_start), parse_time(payload.shift_end)
    except ValueError as exc:
        raise ApiError(422, "INVALID_TIME", str(exc)) from exc


@router.get("")
def list_drivers(
    db: DbSession,
    _: OperatorUser,
    page: int = Query(1, ge=1),
    page_size: int | None = Query(None, ge=1, le=100),
    duty_status: str | None = None,
    search: str | None = None,
):
    page, page_size = page_params(page, page_size)
    stmt = select(Driver).order_by(Driver.driver_id)
    if duty_status:
        stmt = stmt.where(Driver.duty_status == duty_status)
    if search:
        like = f"%{search}%"
        stmt = stmt.where(
            or_(
                Driver.driver_name.ilike(like),
                Driver.phone.ilike(like),
                Driver.license_number.ilike(like),
            )
        )
    total = int(db.scalar(select(func.count()).select_from(stmt.order_by(None).subquery())) or 0)
    drivers = db.scalars(stmt.offset((page - 1) * page_size).limit(page_size)).all()
    return ok(
        [model_to_dict(d) for d in drivers],
        "Drivers retrieved.",
        pagination_meta(total, page, page_size),
    )


@router.get("/pairings")
def current_pairings(db: DbSession, _: OperatorUser):
    return ok(driver_vehicle_pairings(db), "Current driver-vehicle pairings retrieved.")


@router.post("", status_code=201)
async def create_driver(payload: DriverCreate, db: DbSession, _: ManagerUser):
    if db.scalars(select(Driver).where(Driver.phone == payload.phone)).first():
        raise conflict("A driver with this phone number already exists.", "DUPLICATE_PHONE")
    if db.scalars(select(Driver).where(Driver.license_number == payload.license_number)).first():
        raise conflict("A driver with this license number already exists.", "DUPLICATE_LICENSE")
    shift_start, shift_end = _times(payload)
    driver = Driver(
        driver_name=payload.driver_name,
        phone=payload.phone,
        license_number=payload.license_number,
        duty_status=payload.duty_status,
        shift_start=shift_start,
        shift_end=shift_end,
    )
    db.add(driver)
    db.commit()
    db.refresh(driver)
    data = model_to_dict(driver)
    await broadcast_event("driver.created", "driver", driver.driver_id, data)
    return created(data, "Driver registered.")


@router.get("/{driver_id}")
def get_driver(driver_id: int, db: DbSession, _: OperatorUser):
    driver = db.get(Driver, driver_id)
    if driver is None:
        raise not_found("Driver", driver_id)
    data = model_to_dict(driver)
    assignments = db.scalars(
        select(ResourceAssignment)
        .where(ResourceAssignment.driver_id == driver_id)
        .order_by(ResourceAssignment.assignment_id.desc())
    ).all()
    dispatches = db.scalars(
        select(Dispatch)
        .where(Dispatch.driver_id == driver_id)
        .order_by(Dispatch.dispatch_id.desc())
    ).all()
    data["assignments"] = [model_to_dict(a) for a in assignments]
    data["dispatches"] = [model_to_dict(d) for d in dispatches]
    return ok(data, "Driver retrieved.")


@router.patch("/{driver_id}")
async def update_driver(driver_id: int, payload: DriverUpdate, db: DbSession, _: ManagerUser):
    driver = db.get(Driver, driver_id)
    if driver is None:
        raise not_found("Driver", driver_id)
    values = payload.model_dump(exclude_unset=True)
    if "phone" in values and values["phone"] != driver.phone:
        if db.scalars(
            select(Driver).where(Driver.phone == values["phone"], Driver.driver_id != driver_id)
        ).first():
            raise conflict("A driver with this phone number already exists.", "DUPLICATE_PHONE")
    if "license_number" in values and values["license_number"] != driver.license_number:
        if db.scalars(
            select(Driver).where(
                Driver.license_number == values["license_number"],
                Driver.driver_id != driver_id,
            )
        ).first():
            raise conflict("A driver with this license number already exists.", "DUPLICATE_LICENSE")
    if "shift_start" in values or "shift_end" in values:
        try:
            driver.shift_start = parse_time(values.get("shift_start", driver.shift_start))
            driver.shift_end = parse_time(values.get("shift_end", driver.shift_end))
        except ValueError as exc:
            raise ApiError(422, "INVALID_TIME", str(exc)) from exc
    for field in ("driver_name", "phone", "license_number", "duty_status"):
        if field in values:
            setattr(driver, field, values[field])
    db.commit()
    db.refresh(driver)
    data = model_to_dict(driver)
    await broadcast_event("driver.updated", "driver", driver.driver_id, data)
    return ok(data, "Driver updated.")


@router.delete("/{driver_id}", status_code=204)
async def delete_driver(driver_id: int, db: DbSession, _: ManagerUser):
    driver = db.get(Driver, driver_id)
    if driver is None:
        raise not_found("Driver", driver_id)
    references = (
        db.scalar(
            select(func.count())
            .select_from(ResourceAssignment)
            .where(ResourceAssignment.driver_id == driver_id)
        )
        or 0
    ) + (
        db.scalar(select(func.count()).select_from(Dispatch).where(Dispatch.driver_id == driver_id))
        or 0
    )
    if references:
        raise conflict(
            "This driver has assignments or dispatches and cannot be deleted.",
            "DRIVER_REFERENCED",
        )
    db.delete(driver)
    db.commit()
    await broadcast_event("driver.deleted", "driver", driver_id, {"driver_id": driver_id})
    return no_content()


@router.patch("/{driver_id}/duty")
async def update_duty(
    driver_id: int, payload: DriverDutyUpdate, db: DbSession, _: OperatorUser
):
    driver = db.get(Driver, driver_id)
    if driver is None:
        raise not_found("Driver", driver_id)
    driver.duty_status = payload.duty_status
    db.commit()
    db.refresh(driver)
    data = model_to_dict(driver)
    await broadcast_event("driver.duty_changed", "driver", driver.driver_id, data)
    return ok(data, "Driver duty status updated.")


@router.get("/{driver_id}/availability")
def driver_availability(driver_id: int, db: DbSession, _: OperatorUser):
    driver = db.get(Driver, driver_id)
    if driver is None:
        raise not_found("Driver", driver_id)
    active_assignment = db.scalars(
        select(ResourceAssignment).where(
            ResourceAssignment.driver_id == driver_id,
            ResourceAssignment.status.in_(ACTIVE_ASSIGNMENT_STATUSES),
        )
    ).first()
    active_dispatch = db.scalars(
        select(Dispatch).where(
            Dispatch.driver_id == driver_id,
            Dispatch.status.in_(ACTIVE_DISPATCH_STATUSES),
        )
    ).first()
    return ok(
        {
            "driver_id": driver.driver_id,
            "driver_name": driver.driver_name,
            "duty_status": driver.duty_status,
            "on_shift": within_shift(driver.shift_start, driver.shift_end),
            "shift_start": driver.shift_start,
            "shift_end": driver.shift_end,
            "assignable": driver.duty_status == "AVAILABLE"
            and within_shift(driver.shift_start, driver.shift_end)
            and active_assignment is None
            and active_dispatch is None,
            "active_assignment": model_to_dict(active_assignment) if active_assignment else None,
            "active_dispatch": model_to_dict(active_dispatch) if active_dispatch else None,
        },
        "Driver availability retrieved.",
    )


@router.get("/{driver_id}/assignments")
def driver_assignments(driver_id: int, db: DbSession, _: OperatorUser):
    driver = db.get(Driver, driver_id)
    if driver is None:
        raise not_found("Driver", driver_id)
    assignments = db.scalars(
        select(ResourceAssignment)
        .where(ResourceAssignment.driver_id == driver_id)
        .order_by(ResourceAssignment.assignment_id.desc())
    ).all()
    dispatches = db.scalars(
        select(Dispatch)
        .where(Dispatch.driver_id == driver_id)
        .order_by(Dispatch.dispatch_id.desc())
    ).all()
    return ok(
        {
            "assignments": [model_to_dict(a) for a in assignments],
            "dispatches": [model_to_dict(d) for d in dispatches],
        },
        "Driver assignments retrieved.",
    )


@router.post("/{driver_id}/assign", status_code=201)
async def assign_driver(
    driver_id: int, payload: DriverAssign, db: DbSession, _: OperatorUser
):
    driver = db.get(Driver, driver_id)
    if driver is None:
        raise not_found("Driver", driver_id)
    equipment = db.get(Equipment, payload.equipment_id)
    if equipment is None:
        raise not_found("Equipment", payload.equipment_id)
    operation = db.get(PortOperation, payload.operation_id)
    if operation is None:
        raise not_found("Port operation", payload.operation_id)
    assignment = create_assignment(db, operation, equipment, driver, payload.allocation_score)
    db.commit()
    db.refresh(assignment)
    data = model_to_dict(assignment)
    await broadcast_event("assignment.created", "resource_assignment", assignment.assignment_id, data)
    return created(data, "Driver assigned to operation.")
