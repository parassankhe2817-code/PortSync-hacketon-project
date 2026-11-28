import { del, get, getList, patch, post } from "./client";
import type {
  Driver,
  DriverCreateRequest,
  DriverListParams,
  DriverPairing,
  DriverUpdateRequest,
  DutyStatus,
  Paginated,
} from "@/types";

export interface DriverAssignRequest {
  operation_id: number;
  equipment_id: number;
  allocation_score?: number | null;
}

export async function listDrivers(
  params: DriverListParams,
): Promise<Paginated<Driver>> {
  return getList<Driver>("/api/drivers", { ...params });
}

export async function getDriver(driverId: number): Promise<Driver> {
  return (await get<Driver>(`/api/drivers/${driverId}`)).data;
}

export async function createDriver(
  payload: DriverCreateRequest,
): Promise<Driver> {
  return (await post<Driver>("/api/drivers", payload)).data;
}

export async function updateDriver(
  driverId: number,
  payload: DriverUpdateRequest,
): Promise<Driver> {
  return (await patch<Driver>(`/api/drivers/${driverId}`, payload)).data;
}

export async function deleteDriver(driverId: number): Promise<void> {
  await del(`/api/drivers/${driverId}`);
}

export async function listDriverPairings(): Promise<DriverPairing[]> {
  return (await get<DriverPairing[]>("/api/drivers/pairings")).data;
}

export async function updateDriverDuty(
  driverId: number,
  dutyStatus: DutyStatus,
): Promise<Driver> {
  return (
    await patch<Driver>(`/api/drivers/${driverId}/duty`, {
      duty_status: dutyStatus,
    })
  ).data;
}

export async function assignDriver(
  driverId: number,
  payload: DriverAssignRequest,
): Promise<unknown> {
  return (await post(`/api/drivers/${driverId}/assign`, payload)).data;
}
