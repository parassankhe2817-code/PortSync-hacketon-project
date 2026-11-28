"""Operation progress and delay rules."""

from __future__ import annotations

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models import Dispatch, PortOperation
from app.utils.timeutils import utcnow


def operation_progress(operation: PortOperation, moment=None) -> float | None:
    if operation.status == "CANCELLED":
        return None
    if operation.status == "COMPLETED":
        return 100.0
    if operation.status == "PENDING":
        return 0.0
    start = operation.actual_start or operation.scheduled_start
    end = operation.scheduled_end
    if start is None or end is None or end <= start:
        return 0.0
    elapsed = ((moment or utcnow()) - start).total_seconds()
    duration = (end - start).total_seconds()
    return round(min(99.0, max(0.0, (elapsed / duration) * 100.0)), 2)


def operation_is_delayed(operation: PortOperation, moment=None) -> bool:
    now = moment or utcnow()
    return (
        operation.status not in {"COMPLETED", "CANCELLED"}
        and operation.scheduled_end is not None
        and operation.scheduled_end < now
    )


def refresh_delayed_operations(db: Session) -> int:
    now = utcnow()
    operations = db.scalars(
        select(PortOperation).where(
            PortOperation.status.in_(["PENDING", "IN_PROGRESS"]),
            PortOperation.scheduled_end.is_not(None),
            PortOperation.scheduled_end < now,
        )
    ).all()
    for operation in operations:
        operation.status = "DELAYED"
    return len(operations)


def refresh_delayed_dispatches(db: Session) -> int:
    now = utcnow()
    dispatches = db.scalars(
        select(Dispatch).where(
            Dispatch.status.in_(["PLANNED", "IN_TRANSIT"]),
            Dispatch.expected_delivery.is_not(None),
            Dispatch.expected_delivery < now,
        )
    ).all()
    for dispatch in dispatches:
        dispatch.status = "DELAYED"
    return len(dispatches)


def refresh_all_delays(db: Session) -> dict:
    ops = refresh_delayed_operations(db)
    dispatches = refresh_delayed_dispatches(db)
    if ops or dispatches:
        db.commit()
    return {"operations_marked_delayed": ops, "dispatches_marked_delayed": dispatches}


def ship_is_delayed(ship) -> bool:
    now = utcnow()
    if ship.status == "DEPARTED":
        return False
    if ship.estimated_departure is not None and ship.estimated_departure < now:
        return True
    return ship.status == "EXPECTED" and ship.arrival_time is not None and ship.arrival_time < now
