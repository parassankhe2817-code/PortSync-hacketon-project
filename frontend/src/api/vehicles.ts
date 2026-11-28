import { del, get, getList, patch, post } from "./client";
import type {
  Paginated,
  Vehicle,
  VehicleCreateRequest,
  VehicleListParams,
  VehicleUpdateRequest,
} from "@/types";

export interface VehicleAssignRequest {
  operation_id: number;
  driver_id?: number | null;
  allocation_score?: number | null;
}

export async function listVehicles(
  params: VehicleListParams,
): Promise<Paginated<Vehicle>> {
  return getList<Vehicle>("/api/vehicles", { ...params });
}

export async function getVehicle(vehicleId: number): Promise<Vehicle> {
  return (await get<Vehicle>(`/api/vehicles/${vehicleId}`)).data;
}

export async function createVehicle(
  payload: VehicleCreateRequest,
): Promise<Vehicle> {
  return (await post<Vehicle>("/api/vehicles", payload)).data;
}

export async function updateVehicle(
  vehicleId: number,
  payload: VehicleUpdateRequest,
): Promise<Vehicle> {
  return (await patch<Vehicle>(`/api/vehicles/${vehicleId}`, payload)).data;
}

export async function deleteVehicle(vehicleId: number): Promise<void> {
  await del(`/api/vehicles/${vehicleId}`);
}

export async function assignVehicle(
  vehicleId: number,
  payload: VehicleAssignRequest,
): Promise<unknown> {
  return (await post(`/api/vehicles/${vehicleId}/assign`, payload)).data;
}
