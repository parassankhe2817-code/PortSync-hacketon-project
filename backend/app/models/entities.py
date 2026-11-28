"""SQLAlchemy models mirroring the supplied PostgreSQL schema exactly."""

from __future__ import annotations

from datetime import date, datetime, time
from decimal import Decimal

from sqlalchemy import (
    JSON,
    CheckConstraint,
    Date,
    DateTime,
    ForeignKey,
    Integer,
    Numeric,
    String,
    Text,
    Time,
    UniqueConstraint,
    text,
)
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column

from app.utils.timeutils import utcnow


class Base(DeclarativeBase):
    pass


class AppUser(Base):
    __tablename__ = "app_user"

    user_id: Mapped[int] = mapped_column(Integer, primary_key=True)
    full_name: Mapped[str] = mapped_column(String(100), nullable=False)
    email: Mapped[str] = mapped_column(String(150), nullable=False, unique=True)
    password_hash: Mapped[str] = mapped_column(String(255), nullable=False)
    role: Mapped[str] = mapped_column(String(30), nullable=False, server_default=text("'OPERATOR'"))
    created_at: Mapped[datetime] = mapped_column(
        DateTime, nullable=False, default=utcnow, server_default=text("CURRENT_TIMESTAMP")
    )


class Ship(Base):
    __tablename__ = "ship"

    ship_id: Mapped[int] = mapped_column(Integer, primary_key=True)
    ship_name: Mapped[str] = mapped_column(String(120), nullable=False)
    imo_number: Mapped[str] = mapped_column(String(20), nullable=False, unique=True)
    ship_type: Mapped[str] = mapped_column(String(30), nullable=False)
    length_m: Mapped[Decimal] = mapped_column(Numeric(8, 2), nullable=False)
    draft_m: Mapped[Decimal] = mapped_column(Numeric(6, 2), nullable=False)
    cargo_capacity_teu: Mapped[int] = mapped_column(
        Integer, nullable=False, server_default=text("0")
    )
    priority: Mapped[str] = mapped_column(
        String(30), nullable=False, server_default=text("'NORMAL'")
    )
    arrival_time: Mapped[datetime | None] = mapped_column(DateTime)
    estimated_departure: Mapped[datetime | None] = mapped_column(DateTime)
    actual_departure: Mapped[datetime | None] = mapped_column(DateTime)
    status: Mapped[str] = mapped_column(
        String(30), nullable=False, server_default=text("'EXPECTED'")
    )


class Dock(Base):
    __tablename__ = "dock"

    dock_id: Mapped[int] = mapped_column(Integer, primary_key=True)
    dock_name: Mapped[str] = mapped_column(String(80), nullable=False, unique=True)
    location_description: Mapped[str | None] = mapped_column(String(150))
    max_ship_length_m: Mapped[Decimal] = mapped_column(Numeric(8, 2), nullable=False)
    max_depth_m: Mapped[Decimal] = mapped_column(Numeric(6, 2), nullable=False)
    status: Mapped[str] = mapped_column(
        String(30), nullable=False, server_default=text("'AVAILABLE'")
    )


class BerthAssignment(Base):
    __tablename__ = "berth_assignment"

    berth_assignment_id: Mapped[int] = mapped_column(Integer, primary_key=True)
    ship_id: Mapped[int] = mapped_column(ForeignKey("ship.ship_id"), nullable=False)
    dock_id: Mapped[int] = mapped_column(ForeignKey("dock.dock_id"), nullable=False)
    planned_start: Mapped[datetime] = mapped_column(DateTime, nullable=False)
    planned_end: Mapped[datetime] = mapped_column(DateTime, nullable=False)
    actual_start: Mapped[datetime | None] = mapped_column(DateTime)
    actual_end: Mapped[datetime | None] = mapped_column(DateTime)
    status: Mapped[str] = mapped_column(
        String(30), nullable=False, server_default=text("'PLANNED'")
    )


class Equipment(Base):
    __tablename__ = "equipment"

    equipment_id: Mapped[int] = mapped_column(Integer, primary_key=True)
    equipment_code: Mapped[str] = mapped_column(String(30), nullable=False, unique=True)
    equipment_name: Mapped[str] = mapped_column(String(100), nullable=False)
    equipment_type: Mapped[str] = mapped_column(String(30), nullable=False)
    location_description: Mapped[str | None] = mapped_column(String(150))
    health_score: Mapped[Decimal] = mapped_column(
        Numeric(5, 2), nullable=False, server_default=text("100.00")
    )
    status: Mapped[str] = mapped_column(
        String(30), nullable=False, server_default=text("'AVAILABLE'")
    )
    last_maintenance: Mapped[date | None] = mapped_column(Date)


class Crane(Base):
    __tablename__ = "crane"

    equipment_id: Mapped[int] = mapped_column(
        ForeignKey("equipment.equipment_id"), primary_key=True
    )
    dock_id: Mapped[int | None] = mapped_column(ForeignKey("dock.dock_id"))
    lifting_capacity_tonnes: Mapped[Decimal] = mapped_column(Numeric(8, 2), nullable=False)
    crane_kind: Mapped[str] = mapped_column(
        String(30), nullable=False, server_default=text("'OTHER'")
    )


class Vehicle(Base):
    __tablename__ = "vehicle"

    equipment_id: Mapped[int] = mapped_column(
        ForeignKey("equipment.equipment_id"), primary_key=True
    )
    vehicle_number: Mapped[str] = mapped_column(String(30), nullable=False, unique=True)
    vehicle_kind: Mapped[str] = mapped_column(
        String(30), nullable=False, server_default=text("'TRUCK'")
    )
    load_capacity_tonnes: Mapped[Decimal] = mapped_column(Numeric(8, 2), nullable=False)
    fuel_level_percent: Mapped[Decimal] = mapped_column(
        Numeric(5, 2), nullable=False, server_default=text("100.00")
    )


class Driver(Base):
    __tablename__ = "driver"

    driver_id: Mapped[int] = mapped_column(Integer, primary_key=True)
    driver_name: Mapped[str] = mapped_column(String(100), nullable=False)
    phone: Mapped[str] = mapped_column(String(20), nullable=False, unique=True)
    license_number: Mapped[str] = mapped_column(String(40), nullable=False, unique=True)
    duty_status: Mapped[str] = mapped_column(
        String(30), nullable=False, server_default=text("'AVAILABLE'")
    )
    shift_start: Mapped[time | None] = mapped_column(Time)
    shift_end: Mapped[time | None] = mapped_column(Time)


class Warehouse(Base):
    __tablename__ = "warehouse"

    warehouse_id: Mapped[int] = mapped_column(Integer, primary_key=True)
    warehouse_name: Mapped[str] = mapped_column(String(100), nullable=False, unique=True)
    location_description: Mapped[str | None] = mapped_column(String(150))
    total_capacity_teu: Mapped[int] = mapped_column(Integer, nullable=False)
    occupied_capacity_teu: Mapped[int] = mapped_column(
        Integer, nullable=False, server_default=text("0")
    )
    status: Mapped[str] = mapped_column(
        String(30), nullable=False, server_default=text("'ACTIVE'")
    )


class Container(Base):
    __tablename__ = "container"

    container_id: Mapped[int] = mapped_column(Integer, primary_key=True)
    container_number: Mapped[str] = mapped_column(String(20), nullable=False, unique=True)
    ship_id: Mapped[int | None] = mapped_column(ForeignKey("ship.ship_id"))
    warehouse_id: Mapped[int | None] = mapped_column(ForeignKey("warehouse.warehouse_id"))
    container_size: Mapped[str] = mapped_column(
        String(30), nullable=False, server_default=text("'20FT'")
    )
    container_type: Mapped[str] = mapped_column(
        String(30), nullable=False, server_default=text("'GENERAL'")
    )
    weight_tonnes: Mapped[Decimal] = mapped_column(Numeric(8, 2), nullable=False)
    priority: Mapped[str] = mapped_column(
        String(30), nullable=False, server_default=text("'NORMAL'")
    )
    current_location: Mapped[str | None] = mapped_column(String(150))
    status: Mapped[str] = mapped_column(
        String(30), nullable=False, server_default=text("'ON_SHIP'")
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime, nullable=False, default=utcnow, server_default=text("CURRENT_TIMESTAMP")
    )


class PortOperation(Base):
    __tablename__ = "port_operation"

    operation_id: Mapped[int] = mapped_column(Integer, primary_key=True)
    ship_id: Mapped[int] = mapped_column(ForeignKey("ship.ship_id"), nullable=False)
    container_id: Mapped[int | None] = mapped_column(ForeignKey("container.container_id"))
    operation_type: Mapped[str] = mapped_column(String(30), nullable=False)
    description: Mapped[str | None] = mapped_column(String(255))
    scheduled_start: Mapped[datetime | None] = mapped_column(DateTime)
    scheduled_end: Mapped[datetime | None] = mapped_column(DateTime)
    actual_start: Mapped[datetime | None] = mapped_column(DateTime)
    actual_end: Mapped[datetime | None] = mapped_column(DateTime)
    status: Mapped[str] = mapped_column(
        String(30), nullable=False, server_default=text("'PENDING'")
    )


class ResourceAssignment(Base):
    __tablename__ = "resource_assignment"

    assignment_id: Mapped[int] = mapped_column(Integer, primary_key=True)
    operation_id: Mapped[int] = mapped_column(
        ForeignKey("port_operation.operation_id"), nullable=False
    )
    equipment_id: Mapped[int] = mapped_column(
        ForeignKey("equipment.equipment_id"), nullable=False
    )
    driver_id: Mapped[int | None] = mapped_column(ForeignKey("driver.driver_id"))
    assigned_at: Mapped[datetime] = mapped_column(
        DateTime, nullable=False, default=utcnow, server_default=text("CURRENT_TIMESTAMP")
    )
    released_at: Mapped[datetime | None] = mapped_column(DateTime)
    allocation_score: Mapped[Decimal | None] = mapped_column(Numeric(6, 2))
    status: Mapped[str] = mapped_column(
        String(30), nullable=False, server_default=text("'ASSIGNED'")
    )


class Dispatch(Base):
    __tablename__ = "dispatch"

    dispatch_id: Mapped[int] = mapped_column(Integer, primary_key=True)
    vehicle_id: Mapped[int] = mapped_column(
        ForeignKey("vehicle.equipment_id"), nullable=False
    )
    driver_id: Mapped[int] = mapped_column(ForeignKey("driver.driver_id"), nullable=False)
    destination: Mapped[str] = mapped_column(String(200), nullable=False)
    dispatch_time: Mapped[datetime | None] = mapped_column(DateTime)
    expected_delivery: Mapped[datetime | None] = mapped_column(DateTime)
    actual_delivery: Mapped[datetime | None] = mapped_column(DateTime)
    status: Mapped[str] = mapped_column(
        String(30), nullable=False, server_default=text("'PLANNED'")
    )


class DispatchContainer(Base):
    __tablename__ = "dispatch_container"
    __table_args__ = (UniqueConstraint("dispatch_id", "container_id", name="uq_dispatch_container"),)

    dispatch_id: Mapped[int] = mapped_column(
        ForeignKey("dispatch.dispatch_id"), primary_key=True
    )
    container_id: Mapped[int] = mapped_column(
        ForeignKey("container.container_id"), primary_key=True
    )


class ContainerEvent(Base):
    __tablename__ = "container_event"

    event_id: Mapped[int] = mapped_column(Integer, primary_key=True)
    container_id: Mapped[int] = mapped_column(
        ForeignKey("container.container_id"), nullable=False
    )
    event_type: Mapped[str] = mapped_column(String(30), nullable=False)
    previous_location: Mapped[str | None] = mapped_column(String(150))
    new_location: Mapped[str | None] = mapped_column(String(150))
    event_time: Mapped[datetime] = mapped_column(
        DateTime, nullable=False, default=utcnow, server_default=text("CURRENT_TIMESTAMP")
    )
    remarks: Mapped[str | None] = mapped_column(String(255))


class Maintenance(Base):
    __tablename__ = "maintenance"

    maintenance_id: Mapped[int] = mapped_column(Integer, primary_key=True)
    equipment_id: Mapped[int] = mapped_column(
        ForeignKey("equipment.equipment_id"), nullable=False
    )
    issue_description: Mapped[str] = mapped_column(String(255), nullable=False)
    reported_at: Mapped[datetime] = mapped_column(
        DateTime, nullable=False, default=utcnow, server_default=text("CURRENT_TIMESTAMP")
    )
    repair_start: Mapped[datetime | None] = mapped_column(DateTime)
    repair_end: Mapped[datetime | None] = mapped_column(DateTime)
    status: Mapped[str] = mapped_column(
        String(30), nullable=False, server_default=text("'REPORTED'")
    )


class Alert(Base):
    __tablename__ = "alert"

    alert_id: Mapped[int] = mapped_column(Integer, primary_key=True)
    alert_type: Mapped[str] = mapped_column(String(30), nullable=False)
    message: Mapped[str] = mapped_column(String(500), nullable=False)
    severity: Mapped[str] = mapped_column(
        String(30), nullable=False, server_default=text("'INFO'")
    )
    equipment_id: Mapped[int | None] = mapped_column(ForeignKey("equipment.equipment_id"))
    ship_id: Mapped[int | None] = mapped_column(ForeignKey("ship.ship_id"))
    container_id: Mapped[int | None] = mapped_column(ForeignKey("container.container_id"))
    created_at: Mapped[datetime] = mapped_column(
        DateTime, nullable=False, default=utcnow, server_default=text("CURRENT_TIMESTAMP")
    )
    status: Mapped[str] = mapped_column(
        String(30), nullable=False, server_default=text("'OPEN'")
    )
    acknowledged_by: Mapped[int | None] = mapped_column(ForeignKey("app_user.user_id"))


class SimulationLog(Base):
    __tablename__ = "simulation_log"

    simulation_id: Mapped[int] = mapped_column(Integer, primary_key=True)
    simulation_type: Mapped[str] = mapped_column(String(30), nullable=False)
    affected_equipment_id: Mapped[int | None] = mapped_column(
        ForeignKey("equipment.equipment_id")
    )
    affected_dock_id: Mapped[int | None] = mapped_column(ForeignKey("dock.dock_id"))
    scenario_description: Mapped[str] = mapped_column(String(500), nullable=False)
    recommended_action: Mapped[str | None] = mapped_column(String(500))
    estimated_delay_minutes: Mapped[int | None] = mapped_column(Integer)
    simulation_result: Mapped[dict | None] = mapped_column(JSON)
    status: Mapped[str] = mapped_column(
        String(30), nullable=False, server_default=text("'CREATED'")
    )
    created_by: Mapped[int | None] = mapped_column(ForeignKey("app_user.user_id"))
    created_at: Mapped[datetime] = mapped_column(
        DateTime, nullable=False, default=utcnow, server_default=text("CURRENT_TIMESTAMP")
    )
