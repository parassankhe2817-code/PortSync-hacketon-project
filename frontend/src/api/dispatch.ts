import { del, get, getList, patch, post } from "./client";
import type {
  Dispatch,
  DispatchCreateRequest,
  DispatchListParams,
  DispatchStatusRequest,
  DispatchUpdateRequest,
  Paginated,
} from "@/types";

export async function listDispatches(
  params: DispatchListParams,
): Promise<Paginated<Dispatch>> {
  return getList<Dispatch>("/api/dispatch", { ...params });
}

export async function getDispatch(dispatchId: number): Promise<Dispatch> {
  return (await get<Dispatch>(`/api/dispatch/${dispatchId}`)).data;
}

export async function createDispatch(
  payload: DispatchCreateRequest,
): Promise<Dispatch> {
  return (await post<Dispatch>("/api/dispatch", payload)).data;
}

export async function updateDispatch(
  dispatchId: number,
  payload: DispatchUpdateRequest,
): Promise<Dispatch> {
  return (await patch<Dispatch>(`/api/dispatch/${dispatchId}`, payload)).data;
}

export async function deleteDispatch(dispatchId: number): Promise<void> {
  await del(`/api/dispatch/${dispatchId}`);
}

export async function addDispatchContainers(
  dispatchId: number,
  containerIds: number[],
): Promise<Dispatch> {
  return (
    await post<Dispatch>(`/api/dispatch/${dispatchId}/containers`, {
      container_ids: containerIds,
    })
  ).data;
}

export async function removeDispatchContainer(
  dispatchId: number,
  containerId: number,
): Promise<Dispatch> {
  return (
    await del<Dispatch>(
      `/api/dispatch/${dispatchId}/containers/${containerId}`,
    )
  ).data;
}

export async function updateDispatchStatus(
  dispatchId: number,
  payload: DispatchStatusRequest,
): Promise<Dispatch> {
  return (await post<Dispatch>(`/api/dispatch/${dispatchId}/status`, payload))
    .data;
}
