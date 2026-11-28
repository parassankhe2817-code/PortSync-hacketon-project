"""Warehouse recommendation: capacity, utilization and container type."""

from __future__ import annotations

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.algorithms.common import clamp, recommendation
from app.models import Container, Warehouse
from app.services.containers import container_teu


def recommend_warehouse(
    db: Session,
    containers: list[Container],
    reserved_warehouse_ids: set[int] | None = None,
) -> dict:
    reserved = reserved_warehouse_ids or set()
    total_teu = sum(container_teu(c) for c in containers)
    needs_cold = any(c.container_type == "REFRIGERATED" for c in containers)
    needs_hazmat = any(c.container_type == "HAZARDOUS" for c in containers)
    candidates = []
    for warehouse in db.scalars(select(Warehouse).order_by(Warehouse.warehouse_id)).all():
        available = warehouse.total_capacity_teu - warehouse.occupied_capacity_teu
        utilization = (
            (warehouse.occupied_capacity_teu / warehouse.total_capacity_teu) * 100.0
            if warehouse.total_capacity_teu
            else 100.0
        )
        conflicts: list[str] = []
        if warehouse.warehouse_id in reserved:
            conflicts.append("Warehouse already reserved by an earlier step.")
        if warehouse.status in {"MAINTENANCE", "INACTIVE"}:
            conflicts.append(f"Warehouse status is {warehouse.status}.")
        if available < total_teu:
            conflicts.append(
                f"Only {available} TEU free but {total_teu} TEU requested."
            )
        score = 80.0 - utilization * 0.35 + min(10.0, available / 100.0)
        if warehouse.status == "FULL":
            score -= 10.0
        if conflicts:
            score -= 35.0
        type_note = ""
        if needs_cold:
            type_note = " Refrigerated containers have no dedicated cold-storage column in the schema."
        if needs_hazmat:
            type_note += " Hazardous containers have no dedicated hazmat column in the schema."
        candidates.append(
            {
                "resource": {
                    "warehouse_id": warehouse.warehouse_id,
                    "warehouse_name": warehouse.warehouse_name,
                    "location_description": warehouse.location_description,
                    "total_capacity_teu": warehouse.total_capacity_teu,
                    "occupied_capacity_teu": warehouse.occupied_capacity_teu,
                    "available_capacity_teu": available,
                    "utilization_percent": round(utilization, 2),
                    "status": warehouse.status,
                },
                "score": clamp(score),
                "available": not conflicts,
                "reason": (
                    f"{warehouse.warehouse_name} has {available} TEU free "
                    f"({utilization:.1f}% utilized) for {total_teu} TEU."
                    + type_note
                    if not conflicts
                    else f"{warehouse.warehouse_name}: " + " ".join(conflicts)
                ),
            }
        )
    return recommendation(
        "WAREHOUSE",
        candidates,
        reason="No warehouse has enough free capacity for these containers.",
        impact="Storing in the least-utilized suitable warehouse balances yard pressure.",
        conflicts=["Warehouse must be active and have enough free TEU capacity."],
    )
