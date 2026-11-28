"""Alert generation (de-duplicated) and lifecycle actions."""

from __future__ import annotations

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.config import settings
from app.models import (
    Alert,
    AppUser,
    Container,
    Equipment,
    Ship,
    Vehicle,
    Warehouse,
)
from app.services.containers import container_delay_cutoff
from app.services.operations import ship_is_delayed
from app.utils.errors import conflict
from app.utils.timeutils import utcnow

DEDUP_STATUSES = ("OPEN", "ACKNOWLEDGED")


def find_open_alert(
    db: Session,
    alert_type: str,
    equipment_id: int | None = None,
    ship_id: int | None = None,
    container_id: int | None = None,
) -> Alert | None:
    query = select(Alert).where(
        Alert.alert_type == alert_type,
        Alert.status.in_(DEDUP_STATUSES),
        Alert.equipment_id.is_(None) if equipment_id is None else Alert.equipment_id == equipment_id,
        Alert.ship_id.is_(None) if ship_id is None else Alert.ship_id == ship_id,
        Alert.container_id.is_(None) if container_id is None else Alert.container_id == container_id,
    )
    return db.scalars(query).first()


def create_alert_if_new(
    db: Session,
    alert_type: str,
    message: str,
    severity: str,
    equipment_id: int | None = None,
    ship_id: int | None = None,
    container_id: int | None = None,
) -> Alert | None:
    if find_open_alert(db, alert_type, equipment_id, ship_id, container_id) is not None:
        return None
    alert = Alert(
        alert_type=alert_type,
        message=message[:500],
        severity=severity,
        equipment_id=equipment_id,
        ship_id=ship_id,
        container_id=container_id,
        status="OPEN",
    )
    db.add(alert)
    return alert


def generate_alerts(db: Session) -> list[Alert]:
    created: list[Alert] = []

    vehicles = db.execute(
        select(Vehicle, Equipment).join(Equipment, Equipment.equipment_id == Vehicle.equipment_id)
    ).all()
    for vehicle, equipment in vehicles:
        if float(vehicle.fuel_level_percent) < settings.low_fuel_threshold:
            alert = create_alert_if_new(
                db,
                "LOW_FUEL",
                f"{equipment.equipment_name} ({equipment.equipment_code}) has fuel at "
                f"{float(vehicle.fuel_level_percent):.1f}% (threshold {settings.low_fuel_threshold:.0f}%).",
                "WARNING",
                equipment_id=equipment.equipment_id,
            )
            if alert:
                created.append(alert)

    for equipment in db.scalars(select(Equipment)).all():
        if equipment.status == "OUT_OF_SERVICE":
            alert = create_alert_if_new(
                db,
                "RESOURCE_FAILURE",
                f"{equipment.equipment_name} ({equipment.equipment_code}) is out of service.",
                "CRITICAL",
                equipment_id=equipment.equipment_id,
            )
            if alert:
                created.append(alert)
        elif float(equipment.health_score) < settings.low_health_threshold:
            severity = "CRITICAL" if float(equipment.health_score) < 40 else "WARNING"
            alert = create_alert_if_new(
                db,
                "RESOURCE_FAILURE",
                f"{equipment.equipment_name} ({equipment.equipment_code}) health is "
                f"{float(equipment.health_score):.1f} (below {settings.low_health_threshold:.0f}).",
                severity,
                equipment_id=equipment.equipment_id,
            )
            if alert:
                created.append(alert)

    for warehouse in db.scalars(select(Warehouse)).all():
        if warehouse.total_capacity_teu <= 0:
            utilization = 100.0
        else:
            utilization = (
                warehouse.occupied_capacity_teu / warehouse.total_capacity_teu
            ) * 100.0
        if utilization >= settings.low_capacity_threshold:
            severity = "CRITICAL" if utilization >= 100 else "WARNING"
            alert = create_alert_if_new(
                db,
                "LOW_CAPACITY",
                f"{warehouse.warehouse_name} is at {utilization:.1f}% capacity "
                f"({warehouse.occupied_capacity_teu}/{warehouse.total_capacity_teu} TEU).",
                severity,
            )
            if alert:
                created.append(alert)

    for ship in db.scalars(select(Ship)).all():
        if ship_is_delayed(ship):
            alert = create_alert_if_new(
                db,
                "SHIP_DELAY",
                f"{ship.ship_name} ({ship.imo_number}) is delayed; status is {ship.status}.",
                "WARNING",
                ship_id=ship.ship_id,
            )
            if alert:
                created.append(alert)

    cutoff = container_delay_cutoff()
    delayed_containers = db.scalars(
        select(Container).where(
            Container.status.in_(["ON_SHIP", "IN_YARD"]),
            Container.created_at < cutoff,
        )
    ).all()
    for container in delayed_containers:
        alert = create_alert_if_new(
            db,
            "CONTAINER_DELAY",
            f"Container {container.container_number} has remained {container.status} "
            f"for more than {settings.container_delay_hours} hours.",
            "WARNING",
            container_id=container.container_id,
        )
        if alert:
            created.append(alert)

    return created


def acknowledge_alert(db: Session, alert: Alert, user: AppUser) -> Alert:
    if alert.status == "RESOLVED":
        raise conflict("A resolved alert cannot be acknowledged.", "ALERT_ALREADY_RESOLVED")
    alert.status = "ACKNOWLEDGED"
    alert.acknowledged_by = user.user_id
    return alert


def resolve_alert(db: Session, alert: Alert) -> Alert:
    if alert.status == "RESOLVED":
        return alert
    alert.status = "RESOLVED"
    return alert
