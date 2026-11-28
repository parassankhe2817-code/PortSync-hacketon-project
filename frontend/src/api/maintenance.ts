import { get, getList, patch, post } from "./client";
import type {
  MaintenanceCompleteRequest,
  MaintenanceCreateRequest,
  MaintenanceListParams,
  MaintenanceRecord,
  MaintenanceUpdateRequest,
  Paginated,
} from "@/types";

export async function listMaintenance(
  params: MaintenanceListParams,
): Promise<Paginated<MaintenanceRecord>> {
  return getList<MaintenanceRecord>("/api/maintenance", { ...params });
}

export async function getMaintenance(
  maintenanceId: number,
): Promise<MaintenanceRecord> {
  return (await get<MaintenanceRecord>(`/api/maintenance/${maintenanceId}`))
    .data;
}

export async function createMaintenance(
  payload: MaintenanceCreateRequest,
): Promise<MaintenanceRecord> {
  return (await post<MaintenanceRecord>("/api/maintenance", payload)).data;
}

export async function updateMaintenance(
  maintenanceId: number,
  payload: MaintenanceUpdateRequest,
): Promise<MaintenanceRecord> {
  return (
    await patch<MaintenanceRecord>(
      `/api/maintenance/${maintenanceId}`,
      payload,
    )
  ).data;
}

export async function startMaintenance(
  maintenanceId: number,
): Promise<MaintenanceRecord> {
  return (
    await post<MaintenanceRecord>(`/api/maintenance/${maintenanceId}/start`)
  ).data;
}

export async function completeMaintenance(
  maintenanceId: number,
  payload: MaintenanceCompleteRequest = {},
): Promise<MaintenanceRecord> {
  return (
    await post<MaintenanceRecord>(
      `/api/maintenance/${maintenanceId}/complete`,
      payload,
    )
  ).data;
}

export async function cancelMaintenance(
  maintenanceId: number,
): Promise<MaintenanceRecord> {
  return (
    await post<MaintenanceRecord>(`/api/maintenance/${maintenanceId}/cancel`)
  ).data;
}
