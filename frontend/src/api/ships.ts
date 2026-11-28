import { del, get, getList, patch, post } from "./client";
import type {
  Paginated,
  Ship,
  ShipCreateRequest,
  ShipDetail,
  ShipListParams,
  ShipStatus,
  ShipUpdateRequest,
} from "@/types";

export async function listShips(
  params: ShipListParams,
): Promise<Paginated<Ship>> {
  return getList<Ship>("/api/ships", { ...params });
}

export async function getShip(shipId: number): Promise<ShipDetail> {
  return (await get<ShipDetail>(`/api/ships/${shipId}`)).data;
}

export async function createShip(
  payload: ShipCreateRequest,
): Promise<Ship> {
  return (await post<Ship>("/api/ships", payload)).data;
}

export async function updateShip(
  shipId: number,
  payload: ShipUpdateRequest,
): Promise<Ship> {
  return (await patch<Ship>(`/api/ships/${shipId}`, payload)).data;
}

export async function deleteShip(shipId: number): Promise<void> {
  await del(`/api/ships/${shipId}`);
}

export async function updateShipStatus(
  shipId: number,
  status: ShipStatus,
): Promise<Ship> {
  return (await patch<Ship>(`/api/ships/${shipId}/status`, { status })).data;
}

export async function registerShipArrival(shipId: number): Promise<Ship> {
  return (await post<Ship>(`/api/ships/${shipId}/arrival`)).data;
}

export async function registerShipDeparture(shipId: number): Promise<Ship> {
  return (await post<Ship>(`/api/ships/${shipId}/departure`)).data;
}
