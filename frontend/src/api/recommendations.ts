import { get, post } from "./client";
import type {
  RecommendationStep,
  WorkflowApproveRequest,
  WorkflowApproveResult,
  WorkflowPlan,
} from "@/types";

export async function getWorkflowPlan(
  shipId: number,
): Promise<WorkflowPlan> {
  return (await get<WorkflowPlan>(`/api/recommendations/workflow/${shipId}`))
    .data;
}

export async function getDockRecommendation(
  shipId: number,
): Promise<RecommendationStep> {
  return (
    await get<RecommendationStep>(`/api/recommendations/dock/${shipId}`)
  ).data;
}

export async function getCraneRecommendation(
  operationId: number,
): Promise<RecommendationStep> {
  return (
    await get<RecommendationStep>(`/api/recommendations/crane/${operationId}`)
  ).data;
}

export async function getVehicleRecommendation(
  operationId: number,
): Promise<RecommendationStep> {
  return (
    await get<RecommendationStep>(`/api/recommendations/vehicle/${operationId}`)
  ).data;
}

export async function getDriverRecommendation(
  operationId: number,
): Promise<RecommendationStep> {
  return (
    await get<RecommendationStep>(`/api/recommendations/driver/${operationId}`)
  ).data;
}

export async function getWarehouseRecommendation(
  shipId: number,
): Promise<RecommendationStep> {
  return (
    await get<RecommendationStep>(`/api/recommendations/warehouse/${shipId}`)
  ).data;
}

export async function getDispatchRecommendation(
  shipId: number,
): Promise<RecommendationStep> {
  return (
    await get<RecommendationStep>(`/api/recommendations/dispatch/${shipId}`)
  ).data;
}

export async function approveWorkflow(
  shipId: number,
  payload: WorkflowApproveRequest,
): Promise<WorkflowApproveResult> {
  return (
    await post<WorkflowApproveResult>(
      `/api/recommendations/workflow/${shipId}/approve`,
      payload,
    )
  ).data;
}
