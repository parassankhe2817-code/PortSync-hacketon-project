import { get } from "./client";
import type { CraneUtilizationItem, DashboardData } from "@/types";

export async function getDashboard(
  craneDays = 7,
): Promise<DashboardData> {
  return (await get<DashboardData>("/api/dashboard", { crane_days: craneDays }))
    .data;
}

export async function getCraneUtilization(
  days = 7,
): Promise<CraneUtilizationItem[]> {
  return (
    await get<CraneUtilizationItem[]>("/api/dashboard/crane-utilization", {
      days,
    })
  ).data;
}
