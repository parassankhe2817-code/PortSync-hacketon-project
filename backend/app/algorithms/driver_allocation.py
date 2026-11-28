"""Driver recommendation: duty status, shift window and assignment conflicts."""

from __future__ import annotations

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.algorithms.common import clamp, recommendation
from app.models import Driver, PortOperation
from app.services.assignments import driver_conflict
from app.utils.timeutils import utcnow, within_shift


def recommend_driver(
    db: Session,
    operation: PortOperation | None,
    reserved_driver_ids: set[int] | None = None,
) -> dict:
    reserved = reserved_driver_ids or set()
    now = utcnow()
    candidates = []
    for driver in db.scalars(select(Driver).order_by(Driver.driver_id)).all():
        conflicts: list[str] = []
        if driver.driver_id in reserved:
            conflicts.append("Driver already reserved by an earlier step.")
        if driver.duty_status != "AVAILABLE":
            conflicts.append(f"Duty status is {driver.duty_status}.")
        if not within_shift(driver.shift_start, driver.shift_end, now):
            conflicts.append("Current time is outside the driver's shift.")
        if operation is not None and driver_conflict(db, driver.driver_id, operation):
            conflicts.append("Driver has an overlapping active assignment.")
        score = 80.0
        if driver.shift_start is not None and driver.shift_end is not None:
            score += 5.0
        if conflicts:
            score -= 40.0
        candidates.append(
            {
                "resource": {
                    "driver_id": driver.driver_id,
                    "driver_name": driver.driver_name,
                    "phone": driver.phone,
                    "license_number": driver.license_number,
                    "duty_status": driver.duty_status,
                    "shift_start": driver.shift_start,
                    "shift_end": driver.shift_end,
                },
                "score": clamp(score),
                "available": not conflicts,
                "reason": (
                    f"{driver.driver_name} is available and inside the shift window."
                    if not conflicts
                    else f"{driver.driver_name}: " + " ".join(conflicts)
                ),
            }
        )
    return recommendation(
        "DRIVER",
        candidates,
        reason="No driver is available inside the current shift window.",
        impact="A rested, on-shift driver avoids dispatch delay.",
        conflicts=["Driver must be AVAILABLE, on shift and free of overlapping assignments."],
    )
