/**
 * PortSync API types.
 *
 * These interfaces mirror the FastAPI/OpenAPI contract exactly. Decimal values
 * are serialised by the backend as numbers and timestamps as UTC ISO strings.
 * No API payload is typed as `any`.
 */

/* ------------------------------------------------------------------ */
/* Envelope and pagination                                             */
/* ------------------------------------------------------------------ */

export interface PaginationMeta {
  page: number;
  page_size: number;
  total: number;
  total_pages: number;
  has_next: boolean;
  has_previous: boolean;
}

export interface EnvelopeMeta {
  pagination?: PaginationMeta;
  [key: string]: unknown;
}

export interface ApiEnvelope<T> {
  success: true;
  data: T;
  message: string;
  meta: EnvelopeMeta;
}

export interface ApiErrorDetail {
  code: string;
  message: string;
  details?: unknown;
}

export interface ApiErrorEnvelope {
  success: false;
  error: ApiErrorDetail;
}

export interface ApiResult<T> {
  data: T;
  meta: EnvelopeMeta;
  message: string;
}

export interface Paginated<T> {
  items: T[];
  meta: EnvelopeMeta;
}

export interface ListParams {
  page?: number;
  page_size?: number;
  search?: string;
}

/* ------------------------------------------------------------------ */
/* Shared enums                                                        */
/* ------------------------------------------------------------------ */

export type Role = "ADMIN" | "PORT_MANAGER" | "OPERATOR";
export type ShipType = "CONTAINER" | "CARGO" | "TANKER" | "BULK" | "OTHER";
export type Priority = "LOW" | "NORMAL" | "HIGH" | "URGENT";
export type ShipStatus = "EXPECTED" | "WAITING" | "DOCKED" | "OPERATING" | "DEPARTED";
export type DockStatus = "AVAILABLE" | "OCCUPIED" | "MAINTENANCE" | "INACTIVE";
export type BerthStatus = "PLANNED" | "ACTIVE" | "COMPLETED" | "CANCELLED";
export type EquipmentType = "CRANE" | "VEHICLE";
export type EquipmentStatus = "AVAILABLE" | "BUSY" | "MAINTENANCE" | "OUT_OF_SERVICE";
export type CraneKind = "SHIP_TO_SHORE" | "RUBBER_TYRED_GANTRY" | "MOBILE" | "OTHER";
export type VehicleKind = "TRUCK" | "FORKLIFT" | "YARD_TRACTOR" | "OTHER";
export type DutyStatus = "AVAILABLE" | "ASSIGNED" | "OFF_DUTY";
export type WarehouseStatus = "ACTIVE" | "FULL" | "MAINTENANCE" | "INACTIVE";
export type ContainerSize = "20FT" | "40FT" | "45FT";
export type ContainerType = "GENERAL" | "REFRIGERATED" | "HAZARDOUS" | "OPEN_TOP" | "OTHER";
export type ContainerStatus =
  | "ON_SHIP"
  | "IN_YARD"
  | "IN_WAREHOUSE"
  | "IN_TRANSIT"
  | "DELIVERED"
  | "ON_HOLD";
export type ContainerEventType =
  | "ARRIVED"
  | "UNLOADED"
  | "MOVED"
  | "STORED"
  | "LOADED"
  | "DISPATCHED"
  | "DELIVERED"
  | "INSPECTED"
  | "STATUS_CHANGED";
export type OperationType = "UNLOADING" | "LOADING" | "YARD_TRANSFER" | "INSPECTION" | "OTHER";
export type OperationStatus = "PENDING" | "IN_PROGRESS" | "COMPLETED" | "DELAYED" | "CANCELLED";
export type AssignmentStatus = "ASSIGNED" | "ACTIVE" | "COMPLETED" | "CANCELLED" | "REASSIGNED";
export type DispatchStatus = "PLANNED" | "IN_TRANSIT" | "DELIVERED" | "DELAYED" | "CANCELLED";
export type MaintenanceStatus = "REPORTED" | "IN_PROGRESS" | "COMPLETED" | "CANCELLED";
export type AlertType =
  | "RESOURCE_FAILURE"
  | "LOW_FUEL"
  | "LOW_CAPACITY"
  | "SHIP_DELAY"
  | "CONTAINER_DELAY"
  | "SYSTEM";
export type AlertSeverity = "INFO" | "WARNING" | "CRITICAL";
export type AlertStatus = "OPEN" | "ACKNOWLEDGED" | "RESOLVED";
export type SimulationType =
  | "CRANE_FAILURE"
  | "VEHICLE_FAILURE"
  | "DOCK_CLOSURE"
  | "DELAY_SCENARIO"
  | "OTHER";
export type SimulationStatus = "CREATED" | "REVIEWED" | "APPROVED" | "REJECTED";

/* ------------------------------------------------------------------ */
/* Authentication and users                                            */
/* ------------------------------------------------------------------ */

export interface AppUser {
  user_id: number;
  full_name: string;
  email: string;
  role: Role;
  created_at: string;
}

export interface LoginResponse {
  access_token: string;
  token_type: "bearer";
  expires_in: number;
  user: AppUser;
}

export interface LoginRequest {
  email: string;
  password: string;
}

export interface RegisterRequest {
  full_name: string;
  email: string;
  password: string;
}

export interface ProfileUpdateRequest {
  full_name?: string;
  current_password?: string;
  new_password?: string;
}

export interface UserCreateRequest {
  full_name: string;
  email: string;
  password: string;
  role: Role;
}

export interface UserUpdateRequest {
  full_name?: string;
  role?: Role;
  password?: string;
}

/* ------------------------------------------------------------------ */
/* Ships                                                               */
/* ------------------------------------------------------------------ */

export interface Ship {
  ship_id: number;
  ship_name: string;
  imo_number: string;
  ship_type: ShipType;
  length_m: number;
  draft_m: number;
  cargo_capacity_teu: number;
  priority: Priority;
  arrival_time: string | null;
  estimated_departure: string | null;
  actual_departure: string | null;
  status: ShipStatus;
}

export interface ShipDetail extends Ship {
  containers: Container[];
  operations: PortOperation[];
  berth_assignments: BerthAssignment[];
}

export interface ShipCreateRequest {
  ship_name: string;
  imo_number: string;
  ship_type: ShipType;
  length_m: number;
  draft_m: number;
  cargo_capacity_teu: number;
  priority: Priority;
  arrival_time?: string | null;
  estimated_departure?: string | null;
  status: ShipStatus;
}

export type ShipUpdateRequest = Partial<ShipCreateRequest>;

export interface ShipListParams extends ListParams {
  status?: ShipStatus | "";
  priority?: Priority | "";
}

/* ------------------------------------------------------------------ */
/* Docks and berths                                                    */
/* ------------------------------------------------------------------ */

export interface Dock {
  dock_id: number;
  dock_name: string;
  location_description: string | null;
  max_ship_length_m: number;
  max_depth_m: number;
  status: DockStatus;
}

export interface DockWithOccupancy extends Dock {
  current_ship?: { ship_id: number; ship_name: string; imo_number: string } | null;
  active_berth_id?: number | null;
}

export interface BerthAssignment {
  berth_assignment_id: number;
  ship_id: number;
  dock_id: number;
  planned_start: string;
  planned_end: string;
  actual_start: string | null;
  actual_end: string | null;
  status: BerthStatus;
}

export interface DockCreateRequest {
  dock_name: string;
  location_description?: string | null;
  max_ship_length_m: number;
  max_depth_m: number;
  status: DockStatus;
}

export type DockUpdateRequest = Partial<DockCreateRequest>;

export interface BerthCreateRequest {
  ship_id: number;
  dock_id: number;
  planned_start: string;
  planned_end: string;
}

export interface BerthUpdateRequest {
  planned_start?: string;
  planned_end?: string;
  status?: BerthStatus;
}

export interface DockListParams extends ListParams {
  status?: DockStatus | "";
}

export interface BerthListParams extends ListParams {
  status?: BerthStatus | "";
  dock_id?: number;
  ship_id?: number;
}

/* ------------------------------------------------------------------ */
/* Equipment: cranes, vehicles, drivers                                */
/* ------------------------------------------------------------------ */

export interface Equipment {
  equipment_id: number;
  equipment_code: string;
  equipment_name: string;
  equipment_type: EquipmentType;
  location_description: string | null;
  health_score: number;
  status: EquipmentStatus;
  last_maintenance: string | null;
}

export interface Crane extends Equipment {
  equipment_type: "CRANE";
  dock_id: number | null;
  lifting_capacity_tonnes: number;
  crane_kind: CraneKind;
}

export interface Vehicle extends Equipment {
  equipment_type: "VEHICLE";
  vehicle_number: string;
  vehicle_kind: VehicleKind;
  load_capacity_tonnes: number;
  fuel_level_percent: number;
}

export interface Driver {
  driver_id: number;
  driver_name: string;
  phone: string;
  license_number: string;
  duty_status: DutyStatus;
  shift_start: string | null;
  shift_end: string | null;
}

export interface DriverPairing {
  source: string;
  driver_id: number;
  driver_name: string;
  vehicle_id: number;
  vehicle_number: string;
  equipment_code: string;
  operation_id: number | null;
  dispatch_id: number | null;
  status: string;
}

export interface CraneCreateRequest {
  equipment_code: string;
  equipment_name: string;
  location_description?: string | null;
  health_score: number;
  dock_id?: number | null;
  lifting_capacity_tonnes: number;
  crane_kind: CraneKind;
}

export type CraneUpdateRequest = Partial<CraneCreateRequest>;

export interface VehicleCreateRequest {
  equipment_code: string;
  equipment_name: string;
  location_description?: string | null;
  health_score: number;
  vehicle_number: string;
  vehicle_kind: VehicleKind;
  load_capacity_tonnes: number;
  fuel_level_percent: number;
}

export type VehicleUpdateRequest = Partial<VehicleCreateRequest>;

export interface DriverCreateRequest {
  driver_name: string;
  phone: string;
  license_number: string;
  duty_status: DutyStatus;
  shift_start?: string | null;
  shift_end?: string | null;
}

export type DriverUpdateRequest = Partial<DriverCreateRequest>;

export interface CraneListParams extends ListParams {
  status?: EquipmentStatus | "";
  dock_id?: number;
  min_capacity?: number;
}

export interface VehicleListParams extends ListParams {
  status?: EquipmentStatus | "";
  min_capacity?: number;
  low_fuel?: boolean;
}

export interface DriverListParams extends ListParams {
  duty_status?: DutyStatus | "";
}

/* ------------------------------------------------------------------ */
/* Warehouses                                                          */
/* ------------------------------------------------------------------ */

export interface Warehouse {
  warehouse_id: number;
  warehouse_name: string;
  location_description: string | null;
  total_capacity_teu: number;
  occupied_capacity_teu: number;
  status: WarehouseStatus;
  available_capacity_teu: number;
  utilization_percent: number;
}

export interface WarehouseDetail extends Warehouse {
  containers: Container[];
}

export interface WarehouseCreateRequest {
  warehouse_name: string;
  location_description?: string | null;
  total_capacity_teu: number;
  occupied_capacity_teu: number;
  status: WarehouseStatus;
}

export type WarehouseUpdateRequest = Partial<WarehouseCreateRequest>;

export interface WarehouseListParams extends ListParams {
  status?: WarehouseStatus | "";
}

/* ------------------------------------------------------------------ */
/* Containers                                                          */
/* ------------------------------------------------------------------ */

export interface Container {
  container_id: number;
  container_number: string;
  ship_id: number | null;
  warehouse_id: number | null;
  container_size: ContainerSize;
  container_type: ContainerType;
  weight_tonnes: number;
  priority: Priority;
  current_location: string | null;
  status: ContainerStatus;
  created_at: string;
}

export interface ContainerEvent {
  event_id: number;
  container_id: number;
  event_type: ContainerEventType;
  previous_location: string | null;
  new_location: string | null;
  event_time: string;
  remarks: string | null;
}

export interface ContainerDetail extends Container {
  teu: number;
  events: ContainerEvent[];
}

export interface ContainerCreateRequest {
  container_number: string;
  ship_id?: number | null;
  warehouse_id?: number | null;
  container_size: ContainerSize;
  container_type: ContainerType;
  weight_tonnes: number;
  priority: Priority;
  current_location?: string | null;
  status: ContainerStatus;
}

export type ContainerUpdateRequest = Partial<
  Omit<ContainerCreateRequest, "container_number">
>;

export interface ContainerMoveRequest {
  status?: ContainerStatus;
  current_location?: string | null;
  event_type: ContainerEventType;
  remarks?: string | null;
}

export interface WarehouseAssignRequest {
  warehouse_id: number;
  remarks?: string | null;
}

export interface ContainerListParams extends ListParams {
  status?: ContainerStatus | "";
  ship_id?: number;
  warehouse_id?: number;
  container_type?: ContainerType | "";
  priority?: Priority | "";
}

/* ------------------------------------------------------------------ */
/* Port operations                                                     */
/* ------------------------------------------------------------------ */

export interface PortOperation {
  operation_id: number;
  ship_id: number;
  container_id: number | null;
  operation_type: OperationType;
  description: string | null;
  scheduled_start: string | null;
  scheduled_end: string | null;
  actual_start: string | null;
  actual_end: string | null;
  status: OperationStatus;
  progress_percent: number;
  is_delayed: boolean;
  ship: Ship | null;
  container: Container | null;
  assignments: ResourceAssignment[];
}

export type OperationDetail = PortOperation;

export interface OperationCreateRequest {
  ship_id: number;
  container_id?: number | null;
  operation_type: OperationType;
  description?: string | null;
  scheduled_start?: string | null;
  scheduled_end?: string | null;
  status: OperationStatus;
}

export type OperationUpdateRequest = Partial<Omit<OperationCreateRequest, "ship_id">>;

export interface OperationListParams extends ListParams {
  status?: OperationStatus | "";
  ship_id?: number;
  operation_type?: OperationType | "";
}

/* ------------------------------------------------------------------ */
/* Resource assignments                                                */
/* ------------------------------------------------------------------ */

export interface ResourceAssignment {
  assignment_id: number;
  operation_id: number;
  equipment_id: number;
  driver_id: number | null;
  assigned_at: string;
  released_at: string | null;
  allocation_score: number | null;
  status: AssignmentStatus;
  equipment: Equipment | null;
  driver: Driver | null;
  operation: PortOperation | null;
}

export interface AssignmentCreateRequest {
  operation_id: number;
  equipment_id: number;
  driver_id?: number | null;
  allocation_score?: number | null;
}

export interface AssignmentUpdateRequest {
  driver_id?: number | null;
  allocation_score?: number | null;
}

export interface AssignmentReassignRequest {
  equipment_id: number;
  driver_id?: number | null;
  allocation_score?: number | null;
}

export interface AssignmentListParams extends ListParams {
  status?: AssignmentStatus | "";
  operation_id?: number;
  equipment_id?: number;
  driver_id?: number;
}

/* ------------------------------------------------------------------ */
/* Dispatch                                                            */
/* ------------------------------------------------------------------ */

export interface Dispatch {
  dispatch_id: number;
  vehicle_id: number;
  driver_id: number;
  destination: string;
  dispatch_time: string | null;
  expected_delivery: string | null;
  actual_delivery: string | null;
  status: DispatchStatus;
  vehicle: Vehicle | null;
  driver: Driver | null;
  containers: Container[];
  total_weight_tonnes: number;
  is_delayed: boolean;
}

export type DispatchDetail = Dispatch;

export interface DispatchCreateRequest {
  vehicle_id: number;
  driver_id: number;
  destination: string;
  dispatch_time?: string | null;
  expected_delivery?: string | null;
  status: DispatchStatus;
  container_ids: number[];
}

export type DispatchUpdateRequest = Partial<Omit<DispatchCreateRequest, "container_ids">>;

export interface DispatchStatusRequest {
  status: DispatchStatus;
  actual_delivery?: string | null;
}

export interface DispatchListParams extends ListParams {
  status?: DispatchStatus | "";
  vehicle_id?: number;
  driver_id?: number;
}

/* ------------------------------------------------------------------ */
/* Maintenance                                                         */
/* ------------------------------------------------------------------ */

export interface MaintenanceRecord {
  maintenance_id: number;
  equipment_id: number;
  issue_description: string;
  reported_at: string;
  repair_start: string | null;
  repair_end: string | null;
  status: MaintenanceStatus;
  equipment: Equipment | null;
}

export interface MaintenanceCreateRequest {
  equipment_id: number;
  issue_description: string;
}

export interface MaintenanceUpdateRequest {
  issue_description?: string;
  status?: MaintenanceStatus;
}

export interface MaintenanceCompleteRequest {
  restored_health_score?: number | null;
}

export interface MaintenanceListParams extends ListParams {
  status?: MaintenanceStatus | "";
  equipment_id?: number;
}

/* ------------------------------------------------------------------ */
/* Alerts                                                              */
/* ------------------------------------------------------------------ */

export interface Alert {
  alert_id: number;
  alert_type: AlertType;
  message: string;
  severity: AlertSeverity;
  equipment_id: number | null;
  ship_id: number | null;
  container_id: number | null;
  created_at: string;
  status: AlertStatus;
  acknowledged_by: number | null;
}

export interface AlertSummary {
  by_severity: Record<string, number>;
  by_status: Record<string, number>;
  open: number;
  critical_open: number;
}

export interface AlertCreateRequest {
  alert_type: AlertType;
  message: string;
  severity: AlertSeverity;
  equipment_id?: number | null;
  ship_id?: number | null;
  container_id?: number | null;
}

export interface AlertListParams extends ListParams {
  severity?: AlertSeverity | "";
  alert_type?: AlertType | "";
  status?: AlertStatus | "";
  equipment_id?: number;
  ship_id?: number;
  container_id?: number;
}

/* ------------------------------------------------------------------ */
/* Simulations                                                         */
/* ------------------------------------------------------------------ */

export interface SimulationOperationRef {
  operation_id: number;
  ship_id?: number;
  operation_type?: OperationType;
  status?: OperationStatus;
  scheduled_start?: string | null;
  scheduled_end?: string | null;
  assignment_id?: number;
  container_id?: number | null;
}

export interface SimulationAlternativeResource {
  equipment_id?: number;
  equipment_code?: string;
  equipment_name?: string;
  health_score?: number;
  lifting_capacity_tonnes?: number;
  load_capacity_tonnes?: number;
  fuel_level_percent?: number;
  dock_id?: number;
  dock_name?: string;
  max_ship_length_m?: number;
  max_depth_m?: number;
}

export interface SimulationApplyStep {
  action: string;
  from_equipment_id?: number;
  to_equipment_id?: number;
  operation_ids?: number[];
  dock_id?: number;
  alternative_dock_id?: number | null;
  planned_berth_ids?: number[];
  equipment_id?: number;
}

export interface SimulationResult {
  affected_operations: SimulationOperationRef[];
  affected_berths: number[];
  affected_assignments: number[];
  affected_dispatches: Array<{
    dispatch_id: number;
    destination: string;
    status: DispatchStatus;
    expected_delivery: string | null;
  }>;
  alternative_resources: SimulationAlternativeResource[];
  estimated_delay_minutes: number;
  recommended_action: string;
  apply_plan: SimulationApplyStep[];
  affected_ships?: number[];
  scenario?: {
    simulation_type: SimulationType;
    description: string;
    affected_equipment_id: number | null;
    affected_dock_id: number | null;
  };
  conditions_snapshot?: {
    ships: number;
    operations: number;
    assignments: number;
    generated_at: string;
    note: string;
  };
}

export interface SimulationLog {
  simulation_id: number;
  simulation_type: SimulationType;
  affected_equipment_id: number | null;
  affected_dock_id: number | null;
  scenario_description: string;
  recommended_action: string | null;
  estimated_delay_minutes: number | null;
  simulation_result: SimulationResult | null;
  status: SimulationStatus;
  created_by: number | null;
  created_at: string;
}

export interface SimulationCreateRequest {
  simulation_type: SimulationType;
  scenario_description: string;
  affected_equipment_id?: number | null;
  affected_dock_id?: number | null;
}

export interface SimulationStatusRequest {
  status: SimulationStatus;
}

export interface SimulationListParams extends ListParams {
  simulation_type?: SimulationType | "";
  status?: SimulationStatus | "";
}

/* ------------------------------------------------------------------ */
/* Recommendations                                                     */
/* ------------------------------------------------------------------ */

/**
 * Recommendation resources are shape-varied by step (dock, crane, vehicle,
 * driver, warehouse, dispatch). All step-specific fields are optional, and
 * the step name tells the UI which fields to display.
 */
export interface RecommendationResource {
  dock_id?: number;
  dock_name?: string;
  location_description?: string | null;
  max_ship_length_m?: number;
  max_depth_m?: number;
  status?: string;
  equipment_id?: number;
  equipment_code?: string;
  equipment_name?: string;
  equipment_type?: EquipmentType;
  health_score?: number;
  lifting_capacity_tonnes?: number;
  crane_kind?: CraneKind;
  vehicle_number?: string;
  vehicle_kind?: VehicleKind;
  load_capacity_tonnes?: number;
  fuel_level_percent?: number;
  driver_id?: number;
  driver_name?: string;
  phone?: string;
  license_number?: string;
  duty_status?: DutyStatus;
  shift_start?: string | null;
  shift_end?: string | null;
  warehouse_id?: number;
  warehouse_name?: string;
  total_capacity_teu?: number;
  occupied_capacity_teu?: number;
  available_capacity_teu?: number;
  utilization_percent?: number;
  containers?: Array<{
    container_id: number;
    container_number: string;
    weight_tonnes: number;
    priority: Priority;
  }>;
  total_weight_tonnes?: number;
  destination?: string;
}

export interface RecommendationAlternative {
  resource: RecommendationResource;
  allocation_score: number;
  reason: string;
  available: boolean;
}

export interface DispatchPlanItem {
  vehicle: {
    equipment_id: number;
    vehicle_number: string;
    load_capacity_tonnes: number;
    fuel_level_percent: number;
  };
  driver: {
    driver_id: number;
    driver_name: string;
    phone: string;
  };
  containers: Array<{
    container_id: number;
    container_number: string;
    weight_tonnes: number;
    priority: Priority;
  }>;
  total_weight_tonnes: number;
  destination: string;
}

export interface RecommendationStep {
  step: string;
  recommended: RecommendationResource | null;
  allocation_score: number;
  reason: string;
  availability: boolean;
  potential_conflicts: string[];
  estimated_operational_impact: string;
  alternatives: RecommendationAlternative[];
  dispatch_plan?: DispatchPlanItem[];
}

export interface WorkflowSummary {
  recommended_steps: number;
  total_steps: number;
  consistent_plan: boolean;
  reserved_dock_ids: number[];
  reserved_equipment_ids: number[];
  reserved_driver_ids: number[];
  reserved_warehouse_ids: number[];
}

export interface WorkflowSteps {
  dock: RecommendationStep;
  crane: RecommendationStep;
  vehicle: RecommendationStep;
  driver: RecommendationStep;
  warehouse: RecommendationStep;
  dispatch: RecommendationStep;
}

export interface WorkflowPlan {
  ship_id: number;
  ship: Ship;
  operation: PortOperation | null;
  steps: WorkflowSteps;
  summary: WorkflowSummary;
  note: string;
}

export interface WorkflowApproveRequest {
  dock_id?: number | null;
  operation_id?: number | null;
  crane_equipment_id?: number | null;
  vehicle_equipment_id?: number | null;
  driver_id?: number | null;
  warehouse_id?: number | null;
  create_berth: boolean;
  create_assignments: boolean;
  assign_warehouse: boolean;
  create_dispatch: boolean;
  remarks?: string | null;
}

export interface WorkflowApproveResult {
  ship_id: number;
  approved_by: number;
  applied: Array<Record<string, unknown>>;
  remarks: string | null;
}

/* ------------------------------------------------------------------ */
/* Dashboard                                                           */
/* ------------------------------------------------------------------ */

export interface DashboardShips {
  total: number;
  expected: number;
  waiting: number;
  docked: number;
  operating: number;
  departed: number;
  arrived: number;
  by_status: Record<string, number>;
}

export interface DashboardDocks {
  total: number;
  available: number;
  occupied: number;
  maintenance_or_inactive: number;
  by_status: Record<string, number>;
  active_berths: Array<{
    berth_assignment_id: number;
    ship_id: number;
    ship_name: string;
    dock_id: number;
    dock_name: string;
    actual_start: string | null;
  }>;
}

export interface DashboardEquipment {
  total: number;
  available: number;
  busy: number;
  under_maintenance: number;
  out_of_service: number;
  by_status: Record<string, number>;
}

export interface DashboardVehicles extends DashboardEquipment {
  low_fuel: number;
}

export interface DashboardDrivers {
  total: number;
  available: number;
  assigned: number;
  off_duty: number;
  by_status: Record<string, number>;
  pairings: DriverPairing[];
}

export interface DashboardContainers {
  total: number;
  by_status: Record<string, number>;
  in_warehouses: number;
  pending_transportation: number;
}

export interface WarehouseUtilizationItem {
  warehouse_id: number;
  warehouse_name: string;
  total_capacity_teu: number;
  occupied_capacity_teu: number;
  available_capacity_teu: number;
  utilization_percent: number;
  status: WarehouseStatus;
}

export interface DashboardWarehouses {
  total_capacity_teu: number;
  occupied_capacity_teu: number;
  available_capacity_teu: number;
  utilization_percent: number;
  per_warehouse: WarehouseUtilizationItem[];
}

export interface DashboardOperations {
  active: number;
  pending: number;
  delayed: number;
  by_status: Record<string, number>;
}

export interface DashboardAlerts {
  open: number;
  critical_open: number;
  by_severity: Record<string, number>;
}

export interface DashboardDispatches {
  active: number;
  delayed: number;
  by_status: Record<string, number>;
}

export interface CraneUtilizationItem {
  equipment_id: number;
  equipment_code: string;
  equipment_name: string;
  busy_minutes: number;
  period_days: number;
  utilization_percent: number;
}

export interface DashboardCharts {
  ships_by_status: Record<string, number>;
  containers_by_status: Record<string, number>;
  operations_by_status: Record<string, number>;
  equipment_by_type_status: Record<string, number>;
  warehouse_utilization: WarehouseUtilizationItem[];
  crane_utilization: CraneUtilizationItem[];
  alerts_by_severity: Record<string, number>;
}

export interface DashboardData {
  generated_at: string;
  ships: DashboardShips;
  docks: DashboardDocks;
  cranes: DashboardEquipment;
  vehicles: DashboardVehicles;
  drivers: DashboardDrivers;
  containers: DashboardContainers;
  warehouses: DashboardWarehouses;
  operations: DashboardOperations;
  alerts: DashboardAlerts;
  dispatches: DashboardDispatches;
  charts: DashboardCharts;
}

/* ------------------------------------------------------------------ */
/* Digital twin                                                        */
/* ------------------------------------------------------------------ */

export interface TwinState {
  generated_at: string;
  ships: Ship[];
  docks: DockWithOccupancy[];
  cranes: Crane[];
  vehicles: Vehicle[];
  containers: Container[];
  warehouses: Warehouse[];
  active_operations: PortOperation[];
  active_assignments: ResourceAssignment[];
  active_dispatches: Dispatch[];
  alerts: Alert[];
  counts: {
    ships: number;
    docks: number;
    cranes: number;
    vehicles: number;
    containers: number;
    warehouses: number;
    active_operations: number;
    active_assignments: number;
    active_dispatches: number;
    open_alerts: number;
  };
}

/* ------------------------------------------------------------------ */
/* WebSocket                                                           */
/* ------------------------------------------------------------------ */

export interface PortSyncEvent {
  event: string;
  entity: string;
  id: number | null;
  data: unknown;
  timestamp?: string;
}

export type ConnectionStatus = "connected" | "connecting" | "reconnecting" | "offline";

/* ------------------------------------------------------------------ */
/* UI-only types                                                       */
/* ------------------------------------------------------------------ */

export type ToastVariant = "success" | "error" | "info" | "warning";

export interface ToastMessage {
  id: string;
  title: string;
  description?: string;
  variant: ToastVariant;
}
