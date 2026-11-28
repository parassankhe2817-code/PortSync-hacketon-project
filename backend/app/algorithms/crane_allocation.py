"""Crane recommendation: availability, health, lifting capacity, conflicts."""

from __future__ import annotations

from decimal import Decimal

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.algorithms.common import clamp, recommendation
from app.config import settings
from app.models import Container, Crane, Equipment, PortOperation
from app.services.assignments import equipment_conflict


def recommend_crane(
    db: Session,
    operation: PortOperation | None,
    reserved_equipment_ids: set[int] | None = None,
) -> dict:
    reserved = reserved_equipment_ids or set()
    container = (
        db.get(Container, operation.container_id)
        if operation is not None and operation.container_id
        else None
    )
    weight = Decimal(container.weight_tonnes) if container is not None else Decimal(0)
    rows = db.execute(
        select(Crane, Equipment).join(Equipment, Equipment.equipment_id == Crane.equipment_id)
    ).all()
    candidates = []
    for crane, equipment in rows:
        conflicts: list[str] = []
        if equipment.equipment_id in reserved:
            conflicts.append("Crane already reserved by an earlier step.")
        if equipment.status != "AVAILABLE":
            conflicts.append(f"Equipment status is {equipment.status}.")
        if float(equipment.health_score) < settings.low_health_threshold:
            conflicts.append(
                f"Health {float(equipment.health_score):.1f} is below "
                f"{settings.low_health_threshold:.0f}."
            )
        if container is not None and Decimal(crane.lifting_capacity_tonnes) < weight:
            conflicts.append(
                f"Lifting capacity {float(crane.lifting_capacity_tonnes):.1f} t is below "
                f"container weight {float(weight):.1f} t."
            )
        if operation is not None and equipment_conflict(db, equipment.equipment_id, operation):
            conflicts.append("Crane has an overlapping active assignment.")
        headroom = (
            float(crane.lifting_capacity_tonnes) - float(weight) if container is not None else 10.0
        )
        score = 45.0 + float(equipment.health_score) * 0.4 + min(10.0, max(0.0, headroom / 5.0))
        if conflicts:
            score -= 35.0
        candidates.append(
            {
                "resource": {
                    "equipment_id": equipment.equipment_id,
                    "equipment_code": equipment.equipment_code,
                    "equipment_name": equipment.equipment_name,
                    "equipment_type": equipment.equipment_type,
                    "status": equipment.status,
                    "health_score": float(equipment.health_score),
                    "dock_id": crane.dock_id,
                    "lifting_capacity_tonnes": float(crane.lifting_capacity_tonnes),
                    "crane_kind": crane.crane_kind,
                },
                "score": clamp(score),
                "available": not conflicts,
                "reason": (
                    f"{equipment.equipment_code} is available, healthy "
                    f"({float(equipment.health_score):.1f}) and can lift "
                    f"{float(crane.lifting_capacity_tonnes):.1f} t."
                    if not conflicts
                    else f"{equipment.equipment_code}: " + " ".join(conflicts)
                ),
            }
        )
    return recommendation(
        "CRANE",
        candidates,
        reason="No crane meets availability, health and lifting-capacity requirements.",
        impact="Assigning a suitable crane avoids lifting delays and re-handling.",
        conflicts=["Crane must be AVAILABLE, health >= 60 and capacity >= container weight."],
    )
