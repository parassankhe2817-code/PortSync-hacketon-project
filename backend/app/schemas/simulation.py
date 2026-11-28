"""What-if simulation and recommendation approval schemas."""

from pydantic import Field, model_validator

from app.schemas.common import SimulationStatus, SimulationType, StrictModel


class SimulationCreate(StrictModel):
    simulation_type: SimulationType
    scenario_description: str = Field(min_length=5, max_length=500)
    affected_equipment_id: int | None = Field(default=None, gt=0)
    affected_dock_id: int | None = Field(default=None, gt=0)

    @model_validator(mode="after")
    def requires_target(self):
        if self.simulation_type in {"CRANE_FAILURE", "VEHICLE_FAILURE"} and not self.affected_equipment_id:
            raise ValueError("affected_equipment_id is required for equipment failure scenarios.")
        if self.simulation_type == "DOCK_CLOSURE" and not self.affected_dock_id:
            raise ValueError("affected_dock_id is required for DOCK_CLOSURE.")
        return self


class SimulationStatusUpdate(StrictModel):
    status: SimulationStatus


class WorkflowApproveRequest(StrictModel):
    dock_id: int | None = Field(default=None, gt=0)
    operation_id: int | None = Field(default=None, gt=0)
    crane_equipment_id: int | None = Field(default=None, gt=0)
    vehicle_equipment_id: int | None = Field(default=None, gt=0)
    driver_id: int | None = Field(default=None, gt=0)
    warehouse_id: int | None = Field(default=None, gt=0)
    create_berth: bool = True
    create_assignments: bool = True
    assign_warehouse: bool = True
    create_dispatch: bool = True
    remarks: str | None = Field(default=None, max_length=255)
