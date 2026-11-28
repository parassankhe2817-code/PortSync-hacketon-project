import { get } from "./client";
import type { TwinState } from "@/types";

export async function getTwinState(): Promise<TwinState> {
  return (await get<TwinState>("/api/digital-twin/state")).data;
}

export interface TwinSummary {
  generated_at: string;
  counts: TwinState["counts"];
  docks: TwinState["docks"];
  active_dispatches: TwinState["active_dispatches"];
  alerts: TwinState["alerts"];
}

export async function getTwinSummary(): Promise<TwinSummary> {
  return (await get<TwinSummary>("/api/digital-twin/summary")).data;
}
