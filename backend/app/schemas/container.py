"""Container schemas."""

from pydantic import Field

from app.schemas.common import (
    ContainerEventType,
    ContainerSize,
    ContainerStatus,
    ContainerType,
    Priority,
    StrictModel,
)


class ContainerCreate(StrictModel):
    container_number: str = Field(min_length=4, max_length=20)
    ship_id: int | None = Field(default=None, gt=0)
    warehouse_id: int | None = Field(default=None, gt=0)
    container_size: ContainerSize = "20FT"
    container_type: ContainerType = "GENERAL"
    weight_tonnes: float = Field(gt=0)
    priority: Priority = "NORMAL"
    current_location: str | None = Field(default=None, max_length=150)
    status: ContainerStatus = "ON_SHIP"


class ContainerUpdate(StrictModel):
    ship_id: int | None = Field(default=None, gt=0)
    warehouse_id: int | None = Field(default=None, gt=0)
    container_size: ContainerSize | None = None
    container_type: ContainerType | None = None
    weight_tonnes: float | None = Field(default=None, gt=0)
    priority: Priority | None = None
    current_location: str | None = Field(default=None, max_length=150)
    status: ContainerStatus | None = None


class ContainerMove(StrictModel):
    status: ContainerStatus | None = None
    current_location: str | None = Field(default=None, max_length=150)
    event_type: ContainerEventType = "MOVED"
    remarks: str | None = Field(default=None, max_length=255)


class WarehouseAssign(StrictModel):
    warehouse_id: int = Field(gt=0)
    remarks: str | None = Field(default=None, max_length=255)
