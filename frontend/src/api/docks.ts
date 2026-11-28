import { del, get, getList, patch, post } from "./client";
import type {
  Dock,
  DockCreateRequest,
  DockListParams,
  DockUpdateRequest,
  Paginated,
} from "@/types";

export async function listDocks(
  params: DockListParams,
): Promise<Paginated<Dock>> {
  return getList<Dock>("/api/docks", { ...params });
}

export async function getDock(dockId: number): Promise<Dock> {
  return (await get<Dock>(`/api/docks/${dockId}`)).data;
}

export async function createDock(
  payload: DockCreateRequest,
): Promise<Dock> {
  return (await post<Dock>("/api/docks", payload)).data;
}

export async function updateDock(
  dockId: number,
  payload: DockUpdateRequest,
): Promise<Dock> {
  return (await patch<Dock>(`/api/docks/${dockId}`, payload)).data;
}

export async function deleteDock(dockId: number): Promise<void> {
  await del(`/api/docks/${dockId}`);
}
