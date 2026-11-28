import { Navigate, Outlet, useLocation } from "react-router-dom";
import { ShieldAlert } from "lucide-react";
import { useAuth } from "@/hooks/useAuth";
import { usePermissions } from "@/hooks/usePermissions";
import { Button, ErrorState } from "@/components/ui";

/** Blocks unauthenticated visitors and preserves the intended destination. */
export function ProtectedRoute() {
  const { isAuthenticated, isLoading } = useAuth();
  const location = useLocation();

  if (isLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-navy-950 text-sm text-slate-300">
        <span className="animate-pulseSoft">Restoring your PortSync session…</span>
      </div>
    );
  }

  if (!isAuthenticated) {
    return (
      <Navigate
        to="/login"
        replace
        state={{ from: location.pathname + location.search }}
      />
    );
  }

  return <Outlet />;
}

/** ADMIN-only route guard (user management). */
export function AdminRoute({ children }: { children: React.ReactNode }) {
  const { canManageUsers } = usePermissions();

  if (!canManageUsers) {
    return (
      <div className="mx-auto max-w-2xl py-10">
        <div className="rounded-xl border border-slate-200 bg-white shadow-card">
          <ErrorState
            title="Administrator access required"
            message="User management is restricted to ADMIN accounts. Your current role cannot view this page."
          />
          <div className="flex justify-center pb-8">
            <Button variant="outline" onClick={() => window.history.back()}>
              Go back
            </Button>
          </div>
          <p className="flex items-center justify-center gap-1.5 pb-6 text-[11px] text-slate-400">
            <ShieldAlert className="h-3.5 w-3.5" /> Permission enforced by the backend
          </p>
        </div>
      </div>
    );
  }

  return <>{children}</>;
}
