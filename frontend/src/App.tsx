import { useEffect, useRef } from "react";
import { Navigate, Route, Routes } from "react-router-dom";
import AppLayout from "@/components/layout/AppLayout";
import { AdminRoute, ProtectedRoute } from "@/components/layout/ProtectedRoute";
import { useAuthStore } from "@/store/authStore";
import LoginPage from "@/pages/LoginPage";
import RegisterPage from "@/pages/RegisterPage";
import DashboardPage from "@/pages/DashboardPage";
import DigitalTwinPage from "@/pages/DigitalTwinPage";
import ShipsPage from "@/pages/ShipsPage";
import DocksPage from "@/pages/DocksPage";
import ContainersPage from "@/pages/ContainersPage";
import CranesPage from "@/pages/CranesPage";
import VehiclesPage from "@/pages/VehiclesPage";
import WarehousesPage from "@/pages/WarehousesPage";
import OperationsPage from "@/pages/OperationsPage";
import AssignmentsPage from "@/pages/AssignmentsPage";
import DispatchPage from "@/pages/DispatchPage";
import MaintenancePage from "@/pages/MaintenancePage";
import AlertsPage from "@/pages/AlertsPage";
import RecommendationsPage from "@/pages/RecommendationsPage";
import SimulationsPage from "@/pages/SimulationsPage";
import UsersPage from "@/pages/UsersPage";
import ProfilePage from "@/pages/ProfilePage";
import NotFoundPage from "@/pages/NotFoundPage";

export default function App() {
  const token = useAuthStore((state) => state.token);
  const status = useAuthStore((state) => state.status);
  const loadProfile = useAuthStore((state) => state.loadProfile);
  const bootstrapped = useRef(false);

  useEffect(() => {
    if (bootstrapped.current) return;
    bootstrapped.current = true;
    if (token) void loadProfile();
  }, [token, loadProfile]);

  if (status === "loading") {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-3 bg-navy-950 text-slate-300">
        <div className="h-10 w-10 animate-spin rounded-full border-2 border-accent-500 border-t-transparent" />
        <p className="text-xs uppercase tracking-[0.2em] text-slate-400">
          Connecting to PortSync
        </p>
      </div>
    );
  }

  return (
    <Routes>
      <Route path="/login" element={<LoginPage />} />
      <Route path="/register" element={<RegisterPage />} />

      <Route element={<ProtectedRoute />}>
        <Route element={<AppLayout />}>
          <Route index element={<DashboardPage />} />
          <Route path="map" element={<DigitalTwinPage />} />
          <Route path="ships" element={<ShipsPage />} />
          <Route path="docks" element={<DocksPage />} />
          <Route path="containers" element={<ContainersPage />} />
          <Route path="cranes" element={<CranesPage />} />
          <Route path="vehicles" element={<VehiclesPage />} />
          <Route path="warehouses" element={<WarehousesPage />} />
          <Route path="operations" element={<OperationsPage />} />
          <Route path="assignments" element={<AssignmentsPage />} />
          <Route path="dispatch" element={<DispatchPage />} />
          <Route path="maintenance" element={<MaintenancePage />} />
          <Route path="alerts" element={<AlertsPage />} />
          <Route path="recommendations" element={<RecommendationsPage />} />
          <Route path="simulations" element={<SimulationsPage />} />
          <Route
            path="users"
            element={
              <AdminRoute>
                <UsersPage />
              </AdminRoute>
            }
          />
          <Route path="profile" element={<ProfilePage />} />
          <Route path="404" element={<NotFoundPage />} />
          <Route path="*" element={<Navigate to="/404" replace />} />
        </Route>
      </Route>
    </Routes>
  );
}
