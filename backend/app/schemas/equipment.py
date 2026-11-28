"""Crane, vehicle, driver and assignment schemas."""

from pydantic import Field

from app.schemas.common import (
    CraneKind,
    DutyStatus,
    StrictModel,
    VehicleKind,
)


class CraneCreate(StrictModel):
    equipment_code: str = Field(min_length=1, max_length=30)
    equipment_name: str = Field(min_length=1, max_length=100)
    location_description: str | None = Field(default=None, max_length=150)
    health_score: float = Field(default=100.0, ge=0, le=100)
    dock_id: int | None = Field(default=None, gt=0)
    lifting_capacity_tonnes: float = Field(gt=0)
    crane_kind: CraneKind = "OTHER"


class CraneUpdate(StrictModel):
    equipment_code: str | None = Field(default=None, min_length=1, max_length=30)
    equipment_name: str | None = Field(default=None, min_length=1, max_length=100)
    location_description: str | None = Field(default=None, max_length=150)
    health_score: float | None = Field(default=None, ge=0, le=100)
    dock_id: int | None = Field(default=None, gt=0)
    lifting_capacity_tonnes: float | None = Field(default=None, gt=0)
    crane_kind: CraneKind | None = None


class VehicleCreate(StrictModel):
    equipment_code: str = Field(min_length=1, max_length=30)
    equipment_name: str = Field(min_length=1, max_length=100)
    location_description: str | None = Field(default=None, max_length=150)
    health_score: float = Field(default=100.0, ge=0, le=100)
    vehicle_number: str = Field(min_length=1, max_length=30)
    vehicle_kind: VehicleKind = "TRUCK"
    load_capacity_tonnes: float = Field(gt=0)
    fuel_level_percent: float = Field(default=100.0, ge=0, le=100)


class VehicleUpdate(StrictModel):
    equipment_code: str | None = Field(default=None, min_length=1, max_length=30)
    equipment_name: str | None = Field(default=None, min_length=1, max_length=100)
    location_description: str | None = Field(default=None, max_length=150)
    health_score: float | None = Field(default=None, ge=0, le=100)
    vehicle_number: str | None = Field(default=None, min_length=1, max_length=30)
    vehicle_kind: VehicleKind | None = None
    load_capacity_tonnes: float | None = Field(default=None, gt=0)
    fuel_level_percent: float | None = Field(default=None, ge=0, le=100)


class DriverCreate(StrictModel):
    driver_name: str = Field(min_length=1, max_length=100)
    phone: str = Field(min_length=5, max_length=20)
    license_number: str = Field(min_length=3, max_length=40)
    duty_status: DutyStatus = "AVAILABLE"
    shift_start: str | None = Field(default=None, pattern=r"^\d{2}:\d{2}(:\d{2})?$")
    shift_end: str | None = Field(default=None, pattern=r"^\d{2}:\d{2}(:\d{2})?$")


class DriverUpdate(StrictModel):
    driver_name: str | None = Field(default=None, min_length=1, max_length=100)
    phone: str | None = Field(default=None, min_length=5, max_length=20)
    license_number: str | None = Field(default=None, min_length=3, max_length=40)
    duty_status: DutyStatus | None = None
    shift_start: str | None = Field(default=None, pattern=r"^\d{2}:\d{2}(:\d{2})?$")
    shift_end: str | None = Field(default=None, pattern=r"^\d{2}:\d{2}(:\d{2})?$")


class DriverDutyUpdate(StrictModel):
    duty_status: DutyStatus


class AssignmentCreate(StrictModel):
    operation_id: int = Field(gt=0)
    equipment_id: int = Field(gt=0)
    driver_id: int | None = Field(default=None, gt=0)
    allocation_score: float | None = Field(default=None, ge=0, le=100)


class AssignmentUpdate(StrictModel):
    driver_id: int | None = Field(default=None, gt=0)
    allocation_score: float | None = Field(default=None, ge=0, le=100)


class AssignmentReassign(StrictModel):
    equipment_id: int = Field(gt=0)
    driver_id: int | None = Field(default=None, gt=0)
    allocation_score: float | None = Field(default=None, ge=0, le=100)


class CraneAssign(StrictModel):
    operation_id: int = Field(gt=0)
    driver_id: int | None = Field(default=None, gt=0)
    allocation_score: float | None = Field(default=None, ge=0, le=100)


class DriverAssign(StrictModel):
    operation_id: int = Field(gt=0)
    equipment_id: int = Field(gt=0)
    allocation_score: float | None = Field(default=None, ge=0, le=100)
