"""Dock recommendation: capacity, draft, availability and berth conflicts."""

from __future__ import annotations

from datetime import timedelta

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.algorithms.common import clamp, recommendation
from app.models import BerthAssignment, Dock, Ship
from app.utils.timeutils import utcnow


def _dock_conflicts(
    db: Session, dock: Dock, ship: Ship, start, end, exclude_dock_ids: set[int]
) -> list[str]:
    conflicts: list[str] = []
    if dock.dock_id in exclude_dock_ids:
        conflicts.append("Dock already reserved by an earlier step in this plan.")
    if dock.status in {"MAINTENANCE", "INACTIVE"}:
        conflicts.append(f"Dock status is {dock.status}.")
    if ship.length_m > dock.max_ship_length_m:
        conflicts.append(
            f"Ship length {float(ship.length_m):.1f} m exceeds dock limit "
            f"{float(dock.max_ship_length_m):.1f} m."
        )
    if ship.draft_m > dock.max_depth_m:
        conflicts.append(
            f"Ship draft {float(ship.draft_m):.2f} m exceeds dock depth "
            f"{float(dock.max_depth_m):.2f} m."
        )
    overlap = db.scalars(
        select(BerthAssignment).where(
            BerthAssignment.dock_id == dock.dock_id,
            BerthAssignment.status.in_(["PLANNED", "ACTIVE"]),
            BerthAssignment.planned_start < end,
            BerthAssignment.planned_end > start,
        )
    ).first()
    if overlap is not None:
        conflicts.append(
            f"Berth {overlap.berth_assignment_id} already occupies this window."
        )
    return conflicts


def recommend_dock(
    db: Session,
    ship: Ship,
    reserved_dock_ids: set[int] | None = None,
    planned_start=None,
    planned_end=None,
) -> dict:
    reserved_dock_ids = reserved_dock_ids or set()
    start = planned_start or utcnow()
    end = planned_end or (start + timedelta(hours=24))
    docks = db.scalars(select(Dock).order_by(Dock.dock_id)).all()
    candidates = []
    for dock in docks:
        conflicts = _dock_conflicts(db, dock, ship, start, end, reserved_dock_ids)
        length_slack = float(dock.max_ship_length_m) - float(ship.length_m)
        depth_slack = float(dock.max_depth_m) - float(ship.draft_m)
        score = 85.0
        score += min(8.0, max(0.0, length_slack / 10.0))
        score += min(5.0, max(0.0, depth_slack))
        if ship.priority == "URGENT":
            score += 5.0
        elif ship.priority == "HIGH":
            score += 3.0
        if dock.status == "OCCUPIED":
            score -= 10.0
        if conflicts:
            score -= 35.0
        candidates.append(
            {
                "resource": {
                    "dock_id": dock.dock_id,
                    "dock_name": dock.dock_name,
                    "location_description": dock.location_description,
                    "max_ship_length_m": float(dock.max_ship_length_m),
                    "max_depth_m": float(dock.max_depth_m),
                    "status": dock.status,
                },
                "score": clamp(score),
                "available": not conflicts,
                "reason": (
                    f"{dock.dock_name} fits the ship ({length_slack:.1f} m length slack, "
                    f"{depth_slack:.2f} m draft slack) and is free for the window."
                    if not conflicts
                    else f"{dock.dock_name}: " + " ".join(conflicts)
                ),
            }
        )
    return recommendation(
        "DOCK",
        candidates,
        reason="No dock satisfies the ship dimensions and time window.",
        impact="A suitable dock allows berthing immediately; otherwise the ship waits.",
        conflicts=[
            "Dock must be AVAILABLE and the berth window must not overlap another assignment."
        ],
    )
