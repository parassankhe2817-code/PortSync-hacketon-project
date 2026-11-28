import { del, get, getList, patch, post } from "./client";
import type {
  Crane,
  CraneCreateRequest,
  CraneListParams,
  CraneUpdateRequest,
  Paginated,
} from "@/types";

export interface CraneAssignRequest {
  operation_id: number;
  driver_id?: number | null;
  allocation_score?: number | null;
}

export async function listCranes(
  params: CraneListParams,
): Promise<Paginated<Crane>> {
  return getList<Crane>("/api/cranes", { ...params });
}

export async function getCrane(craneId: number): Promise<Crane> {
  return (await get<Crane>(`/api/cranes/${craneId}`)).data;
}

export async function createCrane(
  payload: CraneCreateRequest,
): Promise<Crane> {
  return (await post<Crane>("/api/cranes", payload)).data;
}

export async function updateCrane(
  craneId: number,
  payload: CraneUpdateRequest,
): Promise<Crane> {
  return (await patch<Crane>(`/api/cranes/${craneId}`, payload)).data;
}

export async function deleteCrane(craneId: number): Promise<void> {
  await del(`/api/cranes/${craneId}`);
}

export async function assignCrane(
  craneId: number,
  payload: CraneAssignRequest,
): Promise<unknown> {
  return (await post(`/api/cranes/${craneId}/assign`, payload)).data;
}
