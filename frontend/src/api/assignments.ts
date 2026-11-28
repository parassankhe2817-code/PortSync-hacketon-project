import { get, getList, patch, post } from "./client";
import type {
  AssignmentCreateRequest,
  AssignmentListParams,
  AssignmentReassignRequest,
  AssignmentUpdateRequest,
  Paginated,
  ResourceAssignment,
} from "@/types";

export async function listAssignments(
  params: AssignmentListParams,
): Promise<Paginated<ResourceAssignment>> {
  return getList<ResourceAssignment>("/api/assignments", { ...params });
}

export async function getAssignment(
  assignmentId: number,
): Promise<ResourceAssignment> {
  return (await get<ResourceAssignment>(`/api/assignments/${assignmentId}`))
    .data;
}

export async function createAssignment(
  payload: AssignmentCreateRequest,
): Promise<ResourceAssignment> {
  return (await post<ResourceAssignment>("/api/assignments", payload)).data;
}

export async function updateAssignment(
  assignmentId: number,
  payload: AssignmentUpdateRequest,
): Promise<ResourceAssignment> {
  return (
    await patch<ResourceAssignment>(`/api/assignments/${assignmentId}`, payload)
  ).data;
}

export async function activateAssignment(
  assignmentId: number,
): Promise<ResourceAssignment> {
  return (await post<ResourceAssignment>(`/api/assignments/${assignmentId}/activate`))
    .data;
}

export async function cancelAssignment(
  assignmentId: number,
): Promise<ResourceAssignment> {
  return (await post<ResourceAssignment>(`/api/assignments/${assignmentId}/cancel`))
    .data;
}

export async function completeAssignment(
  assignmentId: number,
): Promise<ResourceAssignment> {
  return (await post<ResourceAssignment>(`/api/assignments/${assignmentId}/complete`))
    .data;
}

export async function reassignAssignment(
  assignmentId: number,
  payload: AssignmentReassignRequest,
): Promise<ResourceAssignment> {
  return (
    await post<ResourceAssignment>(
      `/api/assignments/${assignmentId}/reassign`,
      payload,
    )
  ).data;
}
