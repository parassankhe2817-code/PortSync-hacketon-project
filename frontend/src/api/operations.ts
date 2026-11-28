import { get, getList, patch, post } from "./client";
import type {
  OperationCreateRequest,
  OperationListParams,
  OperationUpdateRequest,
  Paginated,
  PortOperation,
} from "@/types";

export async function listOperations(
  params: OperationListParams,
): Promise<Paginated<PortOperation>> {
  return getList<PortOperation>("/api/operations", { ...params });
}

export async function getOperation(
  operationId: number,
): Promise<PortOperation> {
  return (await get<PortOperation>(`/api/operations/${operationId}`)).data;
}

export async function createOperation(
  payload: OperationCreateRequest,
): Promise<PortOperation> {
  return (await post<PortOperation>("/api/operations", payload)).data;
}

export async function updateOperation(
  operationId: number,
  payload: OperationUpdateRequest,
): Promise<PortOperation> {
  return (await patch<PortOperation>(`/api/operations/${operationId}`, payload))
    .data;
}

export async function startOperation(
  operationId: number,
): Promise<PortOperation> {
  return (await post<PortOperation>(`/api/operations/${operationId}/start`))
    .data;
}

export async function completeOperation(
  operationId: number,
): Promise<PortOperation> {
  return (await post<PortOperation>(`/api/operations/${operationId}/complete`))
    .data;
}

export async function cancelOperation(
  operationId: number,
): Promise<PortOperation> {
  return (await post<PortOperation>(`/api/operations/${operationId}/cancel`))
    .data;
}
