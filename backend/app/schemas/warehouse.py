"""Warehouse schemas."""

from pydantic import Field

from app.schemas.common import StrictModel, WarehouseStatus


class WarehouseCreate(StrictModel):
    warehouse_name: str = Field(min_length=1, max_length=100)
    location_description: str | None = Field(default=None, max_length=150)
    total_capacity_teu: int = Field(ge=0)
    occupied_capacity_teu: int = Field(default=0, ge=0)
    status: WarehouseStatus = "ACTIVE"


class WarehouseUpdate(StrictModel):
    warehouse_name: str | None = Field(default=None, min_length=1, max_length=100)
    location_description: str | None = Field(default=None, max_length=150)
    total_capacity_teu: int | None = Field(default=None, ge=0)
    occupied_capacity_teu: int | None = Field(default=None, ge=0)
    status: WarehouseStatus | None = None
