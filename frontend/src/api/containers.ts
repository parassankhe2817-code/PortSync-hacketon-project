import { del, get, getList, patch, post } from "./client";
import type {
  Container,
  ContainerCreateRequest,
  ContainerDetail,
  ContainerEvent,
  ContainerListParams,
  ContainerMoveRequest,
  ContainerUpdateRequest,
  Paginated,
  WarehouseAssignRequest,
} from "@/types";

export async function listContainers(
  params: ContainerListParams,
): Promise<Paginated<Container>> {
  return getList<Container>("/api/containers", { ...params });
}

export async function getContainer(
  containerId: number,
): Promise<ContainerDetail> {
  return (await get<ContainerDetail>(`/api/containers/${containerId}`)).data;
}

export async function createContainer(
  payload: ContainerCreateRequest,
): Promise<Container> {
  return (await post<Container>("/api/containers", payload)).data;
}

export async function updateContainer(
  containerId: number,
  payload: ContainerUpdateRequest,
): Promise<Container> {
  return (await patch<Container>(`/api/containers/${containerId}`, payload))
    .data;
}

export async function deleteContainer(containerId: number): Promise<void> {
  await del(`/api/containers/${containerId}`);
}

export async function listContainerEvents(
  containerId: number,
): Promise<ContainerEvent[]> {
  return (
    await get<ContainerEvent[]>(`/api/containers/${containerId}/events`)
  ).data;
}

export async function moveContainer(
  containerId: number,
  payload: ContainerMoveRequest,
): Promise<ContainerDetail> {
  return (await post<ContainerDetail>(`/api/containers/${containerId}/move`, payload))
    .data;
}

export async function assignContainerWarehouse(
  containerId: number,
  payload: WarehouseAssignRequest,
): Promise<ContainerDetail> {
  return (
    await post<ContainerDetail>(`/api/containers/${containerId}/warehouse`, payload)
  ).data;
}

export async function removeContainerWarehouse(
  containerId: number,
): Promise<ContainerDetail> {
  return (
    await del<ContainerDetail>(`/api/containers/${containerId}/warehouse`)
  ).data;
}

export async function listReadyForDispatch(
  page = 1,
  pageSize = 50,
): Promise<Paginated<Container>> {
  return getList<Container>("/api/containers/ready-for-dispatch", {
    page,
    page_size: pageSize,
  });
}
