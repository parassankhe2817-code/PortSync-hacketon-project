import { get, getList, patch, post } from "./client";
import type {
  BerthAssignment,
  BerthCreateRequest,
  BerthListParams,
  BerthUpdateRequest,
  Paginated,
  ShipStatus,
} from "@/types";

export async function listBerths(
  params: BerthListParams,
): Promise<Paginated<BerthAssignment>> {
  return getList<BerthAssignment>("/api/berths", { ...params });
}

export async function getBerth(
  berthId: number,
): Promise<BerthAssignment> {
  return (await get<BerthAssignment>(`/api/berths/${berthId}`)).data;
}

export async function createBerth(
  payload: BerthCreateRequest,
): Promise<BerthAssignment> {
  return (await post<BerthAssignment>("/api/berths", payload)).data;
}

export async function updateBerth(
  berthId: number,
  payload: BerthUpdateRequest,
): Promise<BerthAssignment> {
  return (await patch<BerthAssignment>(`/api/berths/${berthId}`, payload))
    .data;
}

export async function activateBerth(
  berthId: number,
): Promise<BerthAssignment> {
  return (await post<BerthAssignment>(`/api/berths/${berthId}/activate`)).data;
}

export async function completeBerth(
  berthId: number,
  shipStatus: ShipStatus = "OPERATING",
): Promise<BerthAssignment> {
  return (
    await post<BerthAssignment>(`/api/berths/${berthId}/complete`, {
      ship_status: shipStatus,
    })
  ).data;
}

export async function cancelBerth(
  berthId: number,
): Promise<BerthAssignment> {
  return (await post<BerthAssignment>(`/api/berths/${berthId}/cancel`)).data;
}
