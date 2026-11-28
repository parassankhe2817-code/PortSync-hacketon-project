import type { Role } from "@/types";

/**
 * Centralised permission rules. The backend enforces the same rules; these
 * helpers only decide whether a button/route is shown or disabled. A 403 is
 * still handled gracefully wherever an action is attempted.
 */
export type Permission =
  | "view"
  | "operate"
  | "manageAssets"
  | "deleteRecords"
  | "approve"
  | "resolveAlerts"
  | "manageUsers";

const MATRIX: Record<Permission, Role[]> = {
  view: ["OPERATOR", "PORT_MANAGER", "ADMIN"],
  // Create/update ships, containers, operations, dispatches; report maintenance;
  // acknowledge alerts; create simulations.
  operate: ["OPERATOR", "PORT_MANAGER", "ADMIN"],
  // Docks, cranes, vehicles, drivers, warehouses.
  manageAssets: ["PORT_MANAGER", "ADMIN"],
  deleteRecords: ["PORT_MANAGER", "ADMIN"],
  // Approve assignments, simulations and workflow plans; apply plans.
  approve: ["PORT_MANAGER", "ADMIN"],
  resolveAlerts: ["PORT_MANAGER", "ADMIN"],
  manageUsers: ["ADMIN"],
};

export function can(
  role: Role | null | undefined,
  permission: Permission,
): boolean {
  if (!role) return false;
  return MATRIX[permission].includes(role);
}

export function isAdmin(role: Role | null | undefined): boolean {
  return role === "ADMIN";
}

export function isManagerOrAdmin(role: Role | null | undefined): boolean {
  return role === "PORT_MANAGER" || role === "ADMIN";
}
