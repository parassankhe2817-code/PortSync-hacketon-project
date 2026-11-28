"""Berth validation and lifecycle synchronisation."""

from __future__ import annotations

from sqlalchemy import and_, or_, select
from sqlalchemy.orm import Session

from app.models import BerthAssignment, Dock, Ship
from app.utils.errors import conflict
from app.utils.timeutils import utcnow


def _windows_overlap(start_a, end_a, start_b, end_b) -> bool:
    return start_a < end_b and start_b < end_a


def validate_berth(
    db: Session,
    ship: Ship,
    dock: Dock,
    planned_start,
    planned_end,
    exclude_assignment_id: int | None = None,
) -> None:
    if planned_end <= planned_start:
        raise conflict("planned_end must be after planned_start.", "INVALID_TIME_WINDOW")
    if ship.length_m > dock.max_ship_length_m:
        raise conflict(
            "Ship length exceeds the dock maximum.",
            "DOCK_LENGTH_EXCEEDED",
            {
                "ship_length_m": float(ship.length_m),
                "max_ship_length_m": float(dock.max_ship_length_m),
            },
        )
    if ship.draft_m > dock.max_depth_m:
        raise conflict(
            "Ship draft exceeds the dock maximum depth.",
            "DOCK_DEPTH_EXCEEDED",
            {
                "ship_draft_m": float(ship.draft_m),
                "max_depth_m": float(dock.max_depth_m),
            },
        )
    if dock.status in {"MAINTENANCE", "INACTIVE"}:
        raise conflict(
            f"Dock {dock.dock_name} is not available ({dock.status}).",
            "DOCK_UNAVAILABLE",
        )

    dock_query = select(BerthAssignment).where(
        BerthAssignment.dock_id == dock.dock_id,
        BerthAssignment.status.in_(["PLANNED", "ACTIVE"]),
        BerthAssignment.planned_start < planned_end,
        BerthAssignment.planned_end > planned_start,
    )
    if exclude_assignment_id is not None:
        dock_query = dock_query.where(
            BerthAssignment.berth_assignment_id != exclude_assignment_id
        )
    if db.scalars(dock_query).first() is not None:
        raise conflict(
            f"Dock {dock.dock_name} already has an overlapping berth assignment.",
            "BERTH_OVERLAP",
        )

    ship_query = select(BerthAssignment).where(
        BerthAssignment.ship_id == ship.ship_id,
        BerthAssignment.status.in_(["PLANNED", "ACTIVE"]),
        BerthAssignment.planned_start < planned_end,
        BerthAssignment.planned_end > planned_start,
    )
    if exclude_assignment_id is not None:
        ship_query = ship_query.where(
            BerthAssignment.berth_assignment_id != exclude_assignment_id
        )
    if db.scalars(ship_query).first() is not None:
        raise conflict(
            "This ship already holds an overlapping planned or active berth.",
            "SHIP_BERTH_OVERLAP",
        )


def activate_berth(db: Session, berth: BerthAssignment) -> BerthAssignment:
    if berth.status != "PLANNED":
        raise conflict("Only a PLANNED berth can be activated.", "INVALID_BERTH_STATUS")
    ship = db.get(Ship, berth.ship_id)
    dock = db.get(Dock, berth.dock_id)
    if ship is None or dock is None:
        raise conflict("The ship or dock for this berth no longer exists.")
    if ship.status == "DEPARTED":
        raise conflict("A departed ship cannot be docked.", "SHIP_ALREADY_DEPARTED")
    if dock.status in {"MAINTENANCE", "INACTIVE"}:
        raise conflict(
            f"Dock {dock.dock_name} is not available ({dock.status}).", "DOCK_UNAVAILABLE"
        )
    now = utcnow()
    berth.status = "ACTIVE"
    berth.actual_start = berth.actual_start or now
    ship.status = "DOCKED"
    dock.status = "OCCUPIED"
    return berth


def complete_berth(
    db: Session, berth: BerthAssignment, ship_status: str = "OPERATING"
) -> BerthAssignment:
    if berth.status != "ACTIVE":
        raise conflict("Only an ACTIVE berth can be completed.", "INVALID_BERTH_STATUS")
    if ship_status not in {"OPERATING", "DEPARTED"}:
        raise conflict(
            "ship_status must be OPERATING or DEPARTED when completing a berth.",
            "INVALID_SHIP_STATUS",
        )
    ship = db.get(Ship, berth.ship_id)
    dock = db.get(Dock, berth.dock_id)
    now = utcnow()
    berth.status = "COMPLETED"
    berth.actual_end = now
    if dock is not None and dock.status == "OCCUPIED":
        dock.status = "AVAILABLE"
    if ship is not None:
        if ship_status == "DEPARTED":
            other_active = db.scalars(
                select(BerthAssignment).where(
                    BerthAssignment.ship_id == ship.ship_id,
                    BerthAssignment.status == "ACTIVE",
                    BerthAssignment.berth_assignment_id != berth.berth_assignment_id,
                )
            ).first()
            if other_active is not None:
                raise conflict(
                    "The ship still has another active berth assignment.",
                    "ACTIVE_BERTH_EXISTS",
                )
            ship.status = "DEPARTED"
            ship.actual_departure = ship.actual_departure or now
        else:
            ship.status = "OPERATING"
    return berth


def cancel_berth(db: Session, berth: BerthAssignment) -> BerthAssignment:
    if berth.status not in {"PLANNED", "ACTIVE"}:
        raise conflict("Only a PLANNED or ACTIVE berth can be cancelled.", "INVALID_BERTH_STATUS")
    dock = db.get(Dock, berth.dock_id)
    if berth.status == "ACTIVE":
        berth.actual_end = berth.actual_end or utcnow()
        if dock is not None and dock.status == "OCCUPIED":
            dock.status = "AVAILABLE"
    berth.status = "CANCELLED"
    return berth
