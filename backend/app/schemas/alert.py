"""Alert schemas."""

from pydantic import Field

from app.schemas.common import AlertSeverity, AlertStatus, AlertType, StrictModel


class AlertCreate(StrictModel):
    alert_type: AlertType = "SYSTEM"
    message: str = Field(min_length=3, max_length=500)
    severity: AlertSeverity = "INFO"
    equipment_id: int | None = Field(default=None, gt=0)
    ship_id: int | None = Field(default=None, gt=0)
    container_id: int | None = Field(default=None, gt=0)


class AlertStatusUpdate(StrictModel):
    status: AlertStatus
