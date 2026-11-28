import { can, isAdmin, isManagerOrAdmin, type Permission } from "@/config/permissions";
import { useAuthStore } from "@/store/authStore";

export function usePermissions() {
  const role = useAuthStore((state) => state.user?.role ?? null);

  return {
    role,
    isAdmin: isAdmin(role),
    isManagerOrAdmin: isManagerOrAdmin(role),
    can: (permission: Permission) => can(role, permission),
    canOperate: can(role, "operate"),
    canManageAssets: can(role, "manageAssets"),
    canDelete: can(role, "deleteRecords"),
    canApprove: can(role, "approve"),
    canResolveAlerts: can(role, "resolveAlerts"),
    canManageUsers: can(role, "manageUsers"),
  };
}
