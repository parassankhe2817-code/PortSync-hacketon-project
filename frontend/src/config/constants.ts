import type {
  AlertSeverity,
  AlertStatus,
  AlertType,
  AssignmentStatus,
  BerthStatus,
  ContainerSize,
  ContainerStatus,
  ContainerType,
  CraneKind,
  DispatchStatus,
  DockStatus,
  DutyStatus,
  EquipmentStatus,
  MaintenanceStatus,
  OperationStatus,
  OperationType,
  Priority,
  Role,
  ShipStatus,
  ShipType,
  SimulationStatus,
  SimulationType,
  VehicleKind,
  WarehouseStatus,
} from "@/types";

export type BadgeTone =
  | "emerald"
  | "amber"
  | "rose"
  | "sky"
  | "slate"
  | "indigo"
  | "cyan";

/**
 * One consistent colour per status/severity across badges, map markers and
 * charts. Keys are the exact backend enum values.
 */
export const STATUS_TONES: Record<string, BadgeTone> = {
  // Ships
  EXPECTED: "slate",
  WAITING: "amber",
  DOCKED: "sky",
  OPERATING: "emerald",
  DEPARTED: "slate",
  // Docks / berths
  AVAILABLE: "emerald",
  OCCUPIED: "sky",
  MAINTENANCE: "amber",
  INACTIVE: "slate",
  PLANNED: "amber",
  ACTIVE: "sky",
  COMPLETED: "emerald",
  CANCELLED: "slate",
  // Equipment
  BUSY: "sky",
  OUT_OF_SERVICE: "rose",
  // Drivers
  ASSIGNED: "sky",
  OFF_DUTY: "slate",
  // Warehouses
  FULL: "amber",
  // Containers
  ON_SHIP: "indigo",
  IN_YARD: "sky",
  IN_WAREHOUSE: "emerald",
  IN_TRANSIT: "cyan",
  DELIVERED: "slate",
  ON_HOLD: "amber",
  // Operations
  PENDING: "slate",
  IN_PROGRESS: "sky",
  DELAYED: "rose",
  // Assignments
  REASSIGNED: "indigo",
  // Maintenance
  REPORTED: "amber",
  // Alerts
  OPEN: "amber",
  ACKNOWLEDGED: "sky",
  RESOLVED: "emerald",
  INFO: "sky",
  WARNING: "amber",
  CRITICAL: "rose",
  // Priorities
  LOW: "slate",
  NORMAL: "sky",
  HIGH: "amber",
  URGENT: "rose",
  // Simulations
  CREATED: "slate",
  REVIEWED: "sky",
  APPROVED: "emerald",
  REJECTED: "rose",
};

export function statusTone(value: string | null | undefined): BadgeTone {
  if (!value) return "slate";
  return STATUS_TONES[value] ?? "slate";
}

export const STATUS_CHART_COLORS: Record<string, string> = {
  EXPECTED: "#94a3b8",
  WAITING: "#f59e0b",
  DOCKED: "#0ea5e9",
  OPERATING: "#10b981",
  DEPARTED: "#64748b",
  AVAILABLE: "#10b981",
  BUSY: "#0ea5e9",
  MAINTENANCE: "#f59e0b",
  OUT_OF_SERVICE: "#ef4444",
  INACTIVE: "#94a3b8",
  OCCUPIED: "#0ea5e9",
  ON_SHIP: "#6366f1",
  IN_YARD: "#0ea5e9",
  IN_WAREHOUSE: "#10b981",
  IN_TRANSIT: "#06b6d4",
  DELIVERED: "#64748b",
  ON_HOLD: "#f59e0b",
  PENDING: "#94a3b8",
  IN_PROGRESS: "#0ea5e9",
  DELAYED: "#ef4444",
  COMPLETED: "#10b981",
  CANCELLED: "#64748b",
  INFO: "#0ea5e9",
  WARNING: "#f59e0b",
  CRITICAL: "#ef4444",
};

export const CHART_COLORS = [
  "#06b6d4",
  "#0ea5e9",
  "#6366f1",
  "#10b981",
  "#f59e0b",
  "#ef4444",
  "#8b5cf6",
  "#64748b",
];

export const PAGE_SIZE_OPTIONS = [10, 20, 50, 100];
export const DEFAULT_PAGE_SIZE = 20;

export const SHIP_TYPES: ShipType[] = [
  "CONTAINER",
  "CARGO",
  "TANKER",
  "BULK",
  "OTHER",
];
export const SHIP_STATUSES: ShipStatus[] = [
  "EXPECTED",
  "WAITING",
  "DOCKED",
  "OPERATING",
  "DEPARTED",
];
export const PRIORITIES: Priority[] = ["LOW", "NORMAL", "HIGH", "URGENT"];
export const DOCK_STATUSES: DockStatus[] = [
  "AVAILABLE",
  "OCCUPIED",
  "MAINTENANCE",
  "INACTIVE",
];
export const BERTH_STATUSES: BerthStatus[] = [
  "PLANNED",
  "ACTIVE",
  "COMPLETED",
  "CANCELLED",
];
export const EQUIPMENT_STATUSES: EquipmentStatus[] = [
  "AVAILABLE",
  "BUSY",
  "MAINTENANCE",
  "OUT_OF_SERVICE",
];
export const CRANE_KINDS: CraneKind[] = [
  "SHIP_TO_SHORE",
  "RUBBER_TYRED_GANTRY",
  "MOBILE",
  "OTHER",
];
export const VEHICLE_KINDS: VehicleKind[] = [
  "TRUCK",
  "FORKLIFT",
  "YARD_TRACTOR",
  "OTHER",
];
export const DUTY_STATUSES: DutyStatus[] = [
  "AVAILABLE",
  "ASSIGNED",
  "OFF_DUTY",
];
export const WAREHOUSE_STATUSES: WarehouseStatus[] = [
  "ACTIVE",
  "FULL",
  "MAINTENANCE",
  "INACTIVE",
];
export const CONTAINER_SIZES: ContainerSize[] = ["20FT", "40FT", "45FT"];
export const CONTAINER_TYPES: ContainerType[] = [
  "GENERAL",
  "REFRIGERATED",
  "HAZARDOUS",
  "OPEN_TOP",
  "OTHER",
];
export const CONTAINER_STATUSES: ContainerStatus[] = [
  "ON_SHIP",
  "IN_YARD",
  "IN_WAREHOUSE",
  "IN_TRANSIT",
  "DELIVERED",
  "ON_HOLD",
];
export const OPERATION_TYPES: OperationType[] = [
  "UNLOADING",
  "LOADING",
  "YARD_TRANSFER",
  "INSPECTION",
  "OTHER",
];
export const OPERATION_STATUSES: OperationStatus[] = [
  "PENDING",
  "IN_PROGRESS",
  "COMPLETED",
  "DELAYED",
  "CANCELLED",
];
export const ASSIGNMENT_STATUSES: AssignmentStatus[] = [
  "ASSIGNED",
  "ACTIVE",
  "COMPLETED",
  "CANCELLED",
  "REASSIGNED",
];
export const DISPATCH_STATUSES: DispatchStatus[] = [
  "PLANNED",
  "IN_TRANSIT",
  "DELIVERED",
  "DELAYED",
  "CANCELLED",
];
export const MAINTENANCE_STATUSES: MaintenanceStatus[] = [
  "REPORTED",
  "IN_PROGRESS",
  "COMPLETED",
  "CANCELLED",
];
export const ALERT_TYPES: AlertType[] = [
  "RESOURCE_FAILURE",
  "LOW_FUEL",
  "LOW_CAPACITY",
  "SHIP_DELAY",
  "CONTAINER_DELAY",
  "SYSTEM",
];
export const ALERT_SEVERITIES: AlertSeverity[] = [
  "INFO",
  "WARNING",
  "CRITICAL",
];
export const ALERT_STATUSES: AlertStatus[] = [
  "OPEN",
  "ACKNOWLEDGED",
  "RESOLVED",
];
export const SIMULATION_TYPES: SimulationType[] = [
  "CRANE_FAILURE",
  "VEHICLE_FAILURE",
  "DOCK_CLOSURE",
  "DELAY_SCENARIO",
  "OTHER",
];
export const SIMULATION_STATUSES: SimulationStatus[] = [
  "CREATED",
  "REVIEWED",
  "APPROVED",
  "REJECTED",
];
export const ROLES: Role[] = ["ADMIN", "PORT_MANAGER", "OPERATOR"];

export const ROLE_LABELS: Record<Role, string> = {
  ADMIN: "Administrator",
  PORT_MANAGER: "Port Manager",
  OPERATOR: "Operator",
};

export const CONTAINER_TEU: Record<ContainerSize, number> = {
  "20FT": 1,
  "40FT": 2,
  "45FT": 2,
};

