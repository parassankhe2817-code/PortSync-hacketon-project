import { del, get, getList, patch, post } from "./client";
import type {
  Container,
  ContainerEvent,
  Paginated,
  Warehouse,
  WarehouseCreateRequest,
  WarehouseDetail,
  WarehouseListParams,
  WarehouseUpdateRequest,
} from "@/types";

export interface WarehouseEventPair {
  event: ContainerEvent;
  container: Container;
}

export async function listWarehouses(
  params: WarehouseListParams,
): Promise<Paginated<Warehouse>> {
  return getList<Warehouse>("/api/warehouses", { ...params });
}

export async function getWarehouse(
  warehouseId: number,
): Promise<WarehouseDetail> {
  return (await get<WarehouseDetail>(`/api/warehouses/${warehouseId}`)).data;
}

export async function createWarehouse(
  payload: WarehouseCreateRequest,
): Promise<Warehouse> {
  return (await post<Warehouse>("/api/warehouses", payload)).data;
}

export async function updateWarehouse(
  warehouseId: number,
  payload: WarehouseUpdateRequest,
): Promise<Warehouse> {
  return (await patch<Warehouse>(`/api/warehouses/${warehouseId}`, payload))
    .data;
}

export async function deleteWarehouse(warehouseId: number): Promise<void> {
  await del(`/api/warehouses/${warehouseId}`);
}

export async function getWarehouseCapacity(
  warehouseId: number,
): Promise<Warehouse> {
  return (await get<Warehouse>(`/api/warehouses/${warehouseId}/capacity`))
    .data;
}

export async function listWarehouseIncoming(
  warehouseId: number,
): Promise<WarehouseEventPair[]> {
  return (
    await get<WarehouseEventPair[]>(`/api/warehouses/${warehouseId}/incoming`)
  ).data;
}

export async function listWarehouseOutgoing(
  warehouseId: number,
): Promise<WarehouseEventPair[]> {
  return (
    await get<WarehouseEventPair[]>(`/api/warehouses/${warehouseId}/outgoing`)
  ).data;
}
