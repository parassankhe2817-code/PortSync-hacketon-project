"""Maintenance schemas."""

from pydantic import Field

from app.schemas.common import MaintenanceStatus, StrictModel


class MaintenanceCreate(StrictModel):
    equipment_id: int = Field(gt=0)
    issue_description: str = Field(min_length=3, max_length=255)


class MaintenanceUpdate(StrictModel):
    issue_description: str | None = Field(default=None, min_length=3, max_length=255)
    status: MaintenanceStatus | None = None


class MaintenanceComplete(StrictModel):
    restored_health_score: float | None = Field(default=None, ge=0, le=100)
