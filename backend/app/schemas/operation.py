"""Port operation schemas."""

from datetime import datetime

from pydantic import Field, model_validator

from app.schemas.common import OperationStatus, OperationType, StrictModel


class OperationCreate(StrictModel):
    ship_id: int = Field(gt=0)
    container_id: int | None = Field(default=None, gt=0)
    operation_type: OperationType
    description: str | None = Field(default=None, max_length=255)
    scheduled_start: datetime | None = None
    scheduled_end: datetime | None = None
    status: OperationStatus = "PENDING"

    @model_validator(mode="after")
    def valid_window(self):
        if self.scheduled_start and self.scheduled_end and self.scheduled_end <= self.scheduled_start:
            raise ValueError("scheduled_end must be after scheduled_start.")
        return self


class OperationUpdate(StrictModel):
    container_id: int | None = Field(default=None, gt=0)
    operation_type: OperationType | None = None
    description: str | None = Field(default=None, max_length=255)
    scheduled_start: datetime | None = None
    scheduled_end: datetime | None = None
    status: OperationStatus | None = None
