"""Ship schemas."""

from datetime import datetime

from pydantic import Field

from app.schemas.common import Priority, ShipStatus, ShipType, StrictModel


class ShipCreate(StrictModel):
    ship_name: str = Field(min_length=1, max_length=120)
    imo_number: str = Field(min_length=3, max_length=20)
    ship_type: ShipType
    length_m: float = Field(gt=0, le=999999)
    draft_m: float = Field(gt=0, le=9999)
    cargo_capacity_teu: int = Field(default=0, ge=0)
    priority: Priority = "NORMAL"
    arrival_time: datetime | None = None
    estimated_departure: datetime | None = None
    status: ShipStatus = "EXPECTED"


class ShipUpdate(StrictModel):
    ship_name: str | None = Field(default=None, min_length=1, max_length=120)
    imo_number: str | None = Field(default=None, min_length=3, max_length=20)
    ship_type: ShipType | None = None
    length_m: float | None = Field(default=None, gt=0)
    draft_m: float | None = Field(default=None, gt=0)
    cargo_capacity_teu: int | None = Field(default=None, ge=0)
    priority: Priority | None = None
    arrival_time: datetime | None = None
    estimated_departure: datetime | None = None
    status: ShipStatus | None = None


class ShipStatusUpdate(StrictModel):
    status: ShipStatus
