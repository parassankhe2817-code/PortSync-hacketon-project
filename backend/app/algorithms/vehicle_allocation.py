"""Vehicle recommendation: availability, fuel, health, load capacity."""

from __future__ import annotations

from decimal import Decimal

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.algorithms.common import clamp, recommendation
from app.config import settings
from app.models import Container, Equipment, PortOperation, Vehicle
from app.services.assignments import equipment_conflict


def recommend_vehicle(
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
        select(Vehicle, Equipment).join(Equipment, Equipment.equipment_id == Vehicle.equipment_id)
    ).all()
    candidates = []
    for vehicle, equipment in rows:
        conflicts: list[str] = []
        if equipment.equipment_id in reserved:
            conflicts.append("Vehicle already reserved by an earlier step.")
        if equipment.status != "AVAILABLE":
            conflicts.append(f"Equipment status is {equipment.status}.")
        if float(equipment.health_score) < settings.low_health_threshold:
            conflicts.append(f"Health is below {settings.low_health_threshold:.0f}.")
        if float(vehicle.fuel_level_percent) < settings.low_fuel_threshold:
            conflicts.append(
                f"Fuel {float(vehicle.fuel_level_percent):.1f}% is below "
                f"{settings.low_fuel_threshold:.0f}%."
            )
        if container is not None and Decimal(vehicle.load_capacity_tonnes) < weight:
            conflicts.append(
                f"Load capacity {float(vehicle.load_capacity_tonnes):.1f} t is below "
                f"container weight {float(weight):.1f} t."
            )
        if operation is not None and equipment_conflict(db, equipment.equipment_id, operation):
            conflicts.append("Vehicle has an overlapping active assignment.")
        headroom = (
            float(vehicle.load_capacity_tonnes) - float(weight) if container is not None else 10.0
        )
        score = (
            40.0
            + float(equipment.health_score) * 0.35
            + float(vehicle.fuel_level_percent) * 0.15
            + min(10.0, max(0.0, headroom / 3.0))
        )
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
                    "vehicle_number": vehicle.vehicle_number,
                    "vehicle_kind": vehicle.vehicle_kind,
                    "load_capacity_tonnes": float(vehicle.load_capacity_tonnes),
                    "fuel_level_percent": float(vehicle.fuel_level_percent),
                },
                "score": clamp(score),
                "available": not conflicts,
                "reason": (
                    f"{vehicle.vehicle_number} is available with "
                    f"{float(vehicle.fuel_level_percent):.1f}% fuel and "
                    f"{float(vehicle.load_capacity_tonnes):.1f} t capacity."
                    if not conflicts
                    else f"{vehicle.vehicle_number}: " + " ".join(conflicts)
                ),
            }
        )
    return recommendation(
        "VEHICLE",
        candidates,
        reason="No vehicle meets availability, health, fuel and load requirements.",
        impact="A suitable vehicle keeps the container moving without a second trip.",
        conflicts=["Vehicle must be AVAILABLE, healthy, fuelled and able to carry the load."],
    )
