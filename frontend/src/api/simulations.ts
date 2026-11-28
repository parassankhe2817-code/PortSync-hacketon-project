import { get, getList, patch, post } from "./client";
import type {
  Paginated,
  SimulationCreateRequest,
  SimulationListParams,
  SimulationLog,
  SimulationStatusRequest,
} from "@/types";

export interface SimulationApplyResult {
  simulation: SimulationLog;
  applied_steps: Array<Record<string, unknown>>;
}

export async function listSimulations(
  params: SimulationListParams,
): Promise<Paginated<SimulationLog>> {
  return getList<SimulationLog>("/api/simulations", { ...params });
}

export async function getSimulation(
  simulationId: number,
): Promise<SimulationLog> {
  return (await get<SimulationLog>(`/api/simulations/${simulationId}`)).data;
}

export async function createSimulation(
  payload: SimulationCreateRequest,
): Promise<SimulationLog> {
  return (await post<SimulationLog>("/api/simulations", payload)).data;
}

export async function updateSimulationStatus(
  simulationId: number,
  payload: SimulationStatusRequest,
): Promise<SimulationLog> {
  return (
    await patch<SimulationLog>(
      `/api/simulations/${simulationId}/status`,
      payload,
    )
  ).data;
}

export async function applySimulation(
  simulationId: number,
): Promise<SimulationApplyResult> {
  return (
    await post<SimulationApplyResult>(`/api/simulations/${simulationId}/apply`)
  ).data;
}
