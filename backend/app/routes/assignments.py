"""Resource assignment routes: assign, activate, release and reassign."""

from fastapi import APIRouter, Query
from sqlalchemy import func, select

from app.models import (
    Driver,
    Equipment,
    PortOperation,
    ResourceAssignment,
)
from app.schemas.equipment import AssignmentCreate, AssignmentReassign, AssignmentUpdate
from app.security.deps import DbSession, OperatorUser
from app.services.assignments import (
    activate_assignment,
    create_assignment,
    driver_conflict,
    equipment_conflict,
    release_assignment,
    validate_driver_for_operation,
    validate_equipment_for_operation,
)
from app.utils.errors import conflict, not_found
from app.utils.responses import created, ok, page_params, pagination_meta
from app.utils.serialization import model_to_dict
from app.utils.timeutils import utcnow
from app.websocket.manager import broadcast_event

router = APIRouter(prefix="/api/assignments", tags=["Resource Assignments"])


def _assignment_dict(db, assignment: ResourceAssignment) -> dict:
    data = model_to_dict(assignment)
    equipment = db.get(Equipment, assignment.equipment_id)
    driver = db.get(Driver, assignment.driver_id) if assignment.driver_id else None
    operation = db.get(PortOperation, assignment.operation_id)
    data["equipment"] = model_to_dict(equipment) if equipment else None
    data["driver"] = model_to_dict(driver) if driver else None
    data["operation"] = model_to_dict(operation) if operation else None
    return data


@router.get("")
def list_assignments(
    db: DbSession,
    _: OperatorUser,
    page: int = Query(1, ge=1),
    page_size: int | None = Query(None, ge=1, le=100),
    status: str | None = None,
    operation_id: int | None = None,
    equipment_id: int | None = None,
    driver_id: int | None = None,
):
    page, page_size = page_params(page, page_size)
    stmt = select(ResourceAssignment).order_by(ResourceAssignment.assignment_id)
    if status:
        stmt = stmt.where(ResourceAssignment.status == status)
    if operation_id:
        stmt = stmt.where(ResourceAssignment.operation_id == operation_id)
    if equipment_id:
        stmt = stmt.where(ResourceAssignment.equipment_id == equipment_id)
    if driver_id:
        stmt = stmt.where(ResourceAssignment.driver_id == driver_id)
    total = int(db.scalar(select(func.count()).select_from(stmt.order_by(None).subquery())) or 0)
    assignments = db.scalars(stmt.offset((page - 1) * page_size).limit(page_size)).all()
    return ok(
        [_assignment_dict(db, a) for a in assignments],
        "Resource assignments retrieved.",
        pagination_meta(total, page, page_size),
    )


@router.post("", status_code=201)
async def create_assignment_route(payload: AssignmentCreate, db: DbSession, _: OperatorUser):
    operation = db.get(PortOperation, payload.operation_id)
    if operation is None:
        raise not_found("Port operation", payload.operation_id)
    equipment = db.get(Equipment, payload.equipment_id)
    if equipment is None:
        raise not_found("Equipment", payload.equipment_id)
    driver = db.get(Driver, payload.driver_id) if payload.driver_id else None
    if payload.driver_id and driver is None:
        raise not_found("Driver", payload.driver_id)
    assignment = create_assignment(
        db, operation, equipment, driver, payload.allocation_score
    )
    db.commit()
    db.refresh(assignment)
    data = _assignment_dict(db, assignment)
    await broadcast_event("assignment.created", "resource_assignment", assignment.assignment_id, data)
    return created(data, "Resource assigned.")


@router.get("/{assignment_id}")
def get_assignment(assignment_id: int, db: DbSession, _: OperatorUser):
    assignment = db.get(ResourceAssignment, assignment_id)
    if assignment is None:
        raise not_found("Resource assignment", assignment_id)
    return ok(_assignment_dict(db, assignment), "Resource assignment retrieved.")


@router.patch("/{assignment_id}")
async def update_assignment(
    assignment_id: int, payload: AssignmentUpdate, db: DbSession, _: OperatorUser
):
    assignment = db.get(ResourceAssignment, assignment_id)
    if assignment is None:
        raise not_found("Resource assignment", assignment_id)
    if assignment.status not in {"ASSIGNED", "ACTIVE"}:
        raise conflict("Only an active assignment can be updated.", "INVALID_ASSIGNMENT_STATUS")
    operation = db.get(PortOperation, assignment.operation_id)
    if operation is None:
        raise not_found("Port operation", assignment.operation_id)
    values = payload.model_dump(exclude_unset=True)
    if "driver_id" in values and values["driver_id"] is not None:
        driver = db.get(Driver, values["driver_id"])
        if driver is None:
            raise not_found("Driver", values["driver_id"])
        validate_driver_for_operation(
            db, driver, operation, exclude_assignment_id=assignment.assignment_id
        )
        assignment.driver_id = driver.driver_id
    if "allocation_score" in values:
        assignment.allocation_score = values["allocation_score"]
    db.commit()
    db.refresh(assignment)
    data = _assignment_dict(db, assignment)
    await broadcast_event("assignment.updated", "resource_assignment", assignment.assignment_id, data)
    return ok(data, "Resource assignment updated.")


@router.post("/{assignment_id}/activate")
async def activate(assignment_id: int, db: DbSession, _: OperatorUser):
    assignment = db.get(ResourceAssignment, assignment_id)
    if assignment is None:
        raise not_found("Resource assignment", assignment_id)
    activate_assignment(db, assignment)
    db.commit()
    db.refresh(assignment)
    data = _assignment_dict(db, assignment)
    equipment = db.get(Equipment, assignment.equipment_id)
    await broadcast_event("assignment.activated", "resource_assignment", assignment.assignment_id, data)
    if equipment:
        await broadcast_event("equipment.status_changed", "equipment", equipment.equipment_id, model_to_dict(equipment))
    return ok(data, "Assignment activated; equipment and driver marked busy/assigned.")


@router.post("/{assignment_id}/complete")
async def complete(assignment_id: int, db: DbSession, _: OperatorUser):
    assignment = db.get(ResourceAssignment, assignment_id)
    if assignment is None:
        raise not_found("Resource assignment", assignment_id)
    release_assignment(db, assignment, "COMPLETED")
    db.commit()
    db.refresh(assignment)
    data = _assignment_dict(db, assignment)
    equipment = db.get(Equipment, assignment.equipment_id)
    await broadcast_event("assignment.completed", "resource_assignment", assignment.assignment_id, data)
    if equipment:
        await broadcast_event("equipment.status_changed", "equipment", equipment.equipment_id, model_to_dict(equipment))
    return ok(data, "Assignment completed and resources released.")


@router.post("/{assignment_id}/cancel")
async def cancel(assignment_id: int, db: DbSession, _: OperatorUser):
    assignment = db.get(ResourceAssignment, assignment_id)
    if assignment is None:
        raise not_found("Resource assignment", assignment_id)
    release_assignment(db, assignment, "CANCELLED")
    db.commit()
    db.refresh(assignment)
    data = _assignment_dict(db, assignment)
    equipment = db.get(Equipment, assignment.equipment_id)
    await broadcast_event("assignment.cancelled", "resource_assignment", assignment.assignment_id, data)
    if equipment:
        await broadcast_event("equipment.status_changed", "equipment", equipment.equipment_id, model_to_dict(equipment))
    return ok(data, "Assignment cancelled and resources released.")


@router.post("/{assignment_id}/reassign", status_code=201)
async def reassign(
    assignment_id: int, payload: AssignmentReassign, db: DbSession, _: OperatorUser
):
    old = db.get(ResourceAssignment, assignment_id)
    if old is None:
        raise not_found("Resource assignment", assignment_id)
    if old.status not in {"ASSIGNED", "ACTIVE"}:
        raise conflict("Only an active assignment can be reassigned.", "INVALID_ASSIGNMENT_STATUS")
    operation = db.get(PortOperation, old.operation_id)
    if operation is None:
        raise not_found("Port operation", old.operation_id)
    equipment = db.get(Equipment, payload.equipment_id)
    if equipment is None:
        raise not_found("Equipment", payload.equipment_id)
    driver = db.get(Driver, payload.driver_id) if payload.driver_id else None
    if payload.driver_id and driver is None:
        raise not_found("Driver", payload.driver_id)
    validate_equipment_for_operation(
        db, equipment, operation, exclude_assignment_id=old.assignment_id
    )
    if driver is not None:
        validate_driver_for_operation(
            db, driver, operation, exclude_assignment_id=old.assignment_id
        )
    old.status = "REASSIGNED"
    old.released_at = utcnow()
    new_assignment = create_assignment(
        db, operation, equipment, driver, payload.allocation_score
    )
    db.commit()
    db.refresh(new_assignment)
    data = _assignment_dict(db, new_assignment)
    await broadcast_event("assignment.reassigned", "resource_assignment", new_assignment.assignment_id, data)
    return created(data, "Assignment reassigned to the new resource.")
