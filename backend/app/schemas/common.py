"""Shared Pydantic configuration and enum literals."""

from typing import Literal

from pydantic import BaseModel, ConfigDict

Role = Literal["ADMIN", "PORT_MANAGER", "OPERATOR"]
ShipType = Literal["CONTAINER", "CARGO", "TANKER", "BULK", "OTHER"]
Priority = Literal["LOW", "NORMAL", "HIGH", "URGENT"]
ShipStatus = Literal["EXPECTED", "WAITING", "DOCKED", "OPERATING", "DEPARTED"]
DockStatus = Literal["AVAILABLE", "OCCUPIED", "MAINTENANCE", "INACTIVE"]
BerthStatus = Literal["PLANNED", "ACTIVE", "COMPLETED", "CANCELLED"]
EquipmentType = Literal["CRANE", "VEHICLE"]
EquipmentStatus = Literal["AVAILABLE", "BUSY", "MAINTENANCE", "OUT_OF_SERVICE"]
CraneKind = Literal["SHIP_TO_SHORE", "RUBBER_TYRED_GANTRY", "MOBILE", "OTHER"]
VehicleKind = Literal["TRUCK", "FORKLIFT", "YARD_TRACTOR", "OTHER"]
DutyStatus = Literal["AVAILABLE", "ASSIGNED", "OFF_DUTY"]
WarehouseStatus = Literal["ACTIVE", "FULL", "MAINTENANCE", "INACTIVE"]
ContainerSize = Literal["20FT", "40FT", "45FT"]
ContainerType = Literal["GENERAL", "REFRIGERATED", "HAZARDOUS", "OPEN_TOP", "OTHER"]
ContainerStatus = Literal[
    "ON_SHIP", "IN_YARD", "IN_WAREHOUSE", "IN_TRANSIT", "DELIVERED", "ON_HOLD"
]
ContainerEventType = Literal[
    "ARRIVED",
    "UNLOADED",
    "MOVED",
    "STORED",
    "LOADED",
    "DISPATCHED",
    "DELIVERED",
    "INSPECTED",
    "STATUS_CHANGED",
]
OperationType = Literal["UNLOADING", "LOADING", "YARD_TRANSFER", "INSPECTION", "OTHER"]
OperationStatus = Literal["PENDING", "IN_PROGRESS", "COMPLETED", "DELAYED", "CANCELLED"]
AssignmentStatus = Literal["ASSIGNED", "ACTIVE", "COMPLETED", "CANCELLED", "REASSIGNED"]
DispatchStatus = Literal["PLANNED", "IN_TRANSIT", "DELIVERED", "DELAYED", "CANCELLED"]
MaintenanceStatus = Literal["REPORTED", "IN_PROGRESS", "COMPLETED", "CANCELLED"]
AlertType = Literal[
    "RESOURCE_FAILURE", "LOW_FUEL", "LOW_CAPACITY", "SHIP_DELAY", "CONTAINER_DELAY", "SYSTEM"
]
AlertSeverity = Literal["INFO", "WARNING", "CRITICAL"]
AlertStatus = Literal["OPEN", "ACKNOWLEDGED", "RESOLVED"]
SimulationType = Literal["CRANE_FAILURE", "VEHICLE_FAILURE", "DOCK_CLOSURE", "DELAY_SCENARIO", "OTHER"]
SimulationStatus = Literal["CREATED", "REVIEWED", "APPROVED", "REJECTED"]


class StrictModel(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
