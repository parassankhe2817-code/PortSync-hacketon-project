"""Dispatch schemas."""

from datetime import datetime

from pydantic import Field, model_validator

from app.schemas.common import DispatchStatus, StrictModel


class DispatchCreate(StrictModel):
    vehicle_id: int = Field(gt=0)
    driver_id: int = Field(gt=0)
    destination: str = Field(min_length=1, max_length=200)
    dispatch_time: datetime | None = None
    expected_delivery: datetime | None = None
    status: DispatchStatus = "PLANNED"
    container_ids: list[int] = Field(default_factory=list)

    @model_validator(mode="after")
    def valid_times(self):
        if self.dispatch_time and self.expected_delivery and self.expected_delivery < self.dispatch_time:
            raise ValueError("expected_delivery cannot be before dispatch_time.")
        if len(set(self.container_ids)) != len(self.container_ids):
            raise ValueError("container_ids contains duplicates.")
        return self


class DispatchUpdate(StrictModel):
    vehicle_id: int | None = Field(default=None, gt=0)
    driver_id: int | None = Field(default=None, gt=0)
    destination: str | None = Field(default=None, min_length=1, max_length=200)
    dispatch_time: datetime | None = None
    expected_delivery: datetime | None = None
    status: DispatchStatus | None = None


class DispatchContainers(StrictModel):
    container_ids: list[int] = Field(min_length=1)


class DispatchStatusUpdate(StrictModel):
    status: DispatchStatus
    actual_delivery: datetime | None = None
