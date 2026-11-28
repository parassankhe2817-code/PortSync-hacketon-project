import { get, getList, post } from "./client";
import type {
  Alert,
  AlertCreateRequest,
  AlertListParams,
  AlertSummary,
  Paginated,
} from "@/types";

export async function listAlerts(
  params: AlertListParams,
): Promise<Paginated<Alert>> {
  return getList<Alert>("/api/alerts", { ...params });
}

export async function getAlert(alertId: number): Promise<Alert> {
  return (await get<Alert>(`/api/alerts/${alertId}`)).data;
}

export async function createAlert(
  payload: AlertCreateRequest,
): Promise<Alert> {
  return (await post<Alert>("/api/alerts", payload)).data;
}

export async function generateAlerts(): Promise<Alert[]> {
  return (await post<Alert[]>("/api/alerts/generate")).data;
}

export async function getAlertSummary(): Promise<AlertSummary> {
  return (await get<AlertSummary>("/api/alerts/summary")).data;
}

export async function acknowledgeAlert(alertId: number): Promise<Alert> {
  return (await post<Alert>(`/api/alerts/${alertId}/acknowledge`)).data;
}

export async function resolveAlert(alertId: number): Promise<Alert> {
  return (await post<Alert>(`/api/alerts/${alertId}/resolve`)).data;
}
