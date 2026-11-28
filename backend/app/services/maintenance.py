"""Maintenance lifecycle synchronisation."""

from __future__ import annotations

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.config import settings
from app.models import Equipment, Maintenance, ResourceAssignment
from app.services.assignments import ACTIVE_ASSIGNMENT_STATUSES
from app.utils.errors import conflict
from app.utils.timeutils import utcnow, utc_today


def _restore_equipment_after_maintenance(
    db: Session, equipment: Equipment, exclude_maintenance_id: int | None = None
) -> None:
    query = select(Maintenance).where(
        Maintenance.equipment_id == equipment.equipment_id,
        Maintenance.status == "IN_PROGRESS",
    )
    if exclude_maintenance_id is not None:
        query = query.where(Maintenance.maintenance_id != exclude_maintenance_id)
    other_maintenance = db.scalars(query).first()
    if other_maintenance is not None:
        equipment.status = "MAINTENANCE"
        return
    active_assignment = db.scalars(
        select(ResourceAssignment).where(
            ResourceAssignment.equipment_id == equipment.equipment_id,
            ResourceAssignment.status.in_(ACTIVE_ASSIGNMENT_STATUSES),
        )
    ).first()
    equipment.status = "BUSY" if active_assignment is not None else "AVAILABLE"


def create_maintenance(db: Session, equipment: Equipment, issue: str) -> Maintenance:
    record = Maintenance(
        equipment_id=equipment.equipment_id,
        issue_description=issue,
        status="REPORTED",
    )
    db.add(record)
    return record


def start_maintenance(db: Session, record: Maintenance) -> Maintenance:
    if record.status != "REPORTED":
        raise conflict("Only a REPORTED maintenance record can be started.", "INVALID_MAINTENANCE_STATUS")
    equipment = db.get(Equipment, record.equipment_id)
    if equipment is None:
        raise conflict("The equipment for this maintenance record no longer exists.")
    record.status = "IN_PROGRESS"
    record.repair_start = record.repair_start or utcnow()
    equipment.status = "MAINTENANCE"
    return record


def complete_maintenance(
    db: Session, record: Maintenance, restored_health_score: float | None = None
) -> Maintenance:
    if record.status not in {"REPORTED", "IN_PROGRESS"}:
        raise conflict(
            "Only a REPORTED or IN_PROGRESS maintenance record can be completed.",
            "INVALID_MAINTENANCE_STATUS",
        )
    equipment = db.get(Equipment, record.equipment_id)
    if equipment is None:
        raise conflict("The equipment for this maintenance record no longer exists.")
    record.status = "COMPLETED"
    record.repair_end = record.repair_end or utcnow()
    if record.repair_start is None:
        record.repair_start = record.reported_at
    equipment.last_maintenance = utc_today()
    health = (
        restored_health_score
        if restored_health_score is not None
        else settings.maintenance_restored_health
    )
    equipment.health_score = max(0.0, min(100.0, health))
    _restore_equipment_after_maintenance(db, equipment, record.maintenance_id)
    return record


def cancel_maintenance(db: Session, record: Maintenance) -> Maintenance:
    if record.status in {"COMPLETED", "CANCELLED"}:
        raise conflict(
            "A completed or cancelled maintenance record cannot be cancelled.",
            "INVALID_MAINTENANCE_STATUS",
        )
    record.status = "CANCELLED"
    equipment = db.get(Equipment, record.equipment_id)
    if equipment is not None and equipment.status == "MAINTENANCE":
        _restore_equipment_after_maintenance(db, equipment, record.maintenance_id)
    return record
