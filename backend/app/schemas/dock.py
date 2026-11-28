"""Dock and berth schemas."""

from datetime import datetime

from pydantic import Field, model_validator

from app.schemas.common import BerthStatus, DockStatus, ShipStatus, StrictModel


class DockCreate(StrictModel):
    dock_name: str = Field(min_length=1, max_length=80)
    location_description: str | None = Field(default=None, max_length=150)
    max_ship_length_m: float = Field(gt=0)
    max_depth_m: float = Field(gt=0)
    status: DockStatus = "AVAILABLE"


class DockUpdate(StrictModel):
    dock_name: str | None = Field(default=None, min_length=1, max_length=80)
    location_description: str | None = Field(default=None, max_length=150)
    max_ship_length_m: float | None = Field(default=None, gt=0)
    max_depth_m: float | None = Field(default=None, gt=0)
    status: DockStatus | None = None


class BerthCreate(StrictModel):
    ship_id: int = Field(gt=0)
    dock_id: int = Field(gt=0)
    planned_start: datetime
    planned_end: datetime

    @model_validator(mode="after")
    def valid_window(self):
        if self.planned_end <= self.planned_start:
            raise ValueError("planned_end must be after planned_start.")
        return self


class BerthUpdate(StrictModel):
    planned_start: datetime | None = None
    planned_end: datetime | None = None
    status: BerthStatus | None = None


class BerthComplete(StrictModel):
    ship_status: ShipStatus = "OPERATING"
