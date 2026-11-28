import { useMemo } from "react";
import { Link } from "react-router-dom";
import {
  Anchor,
  Bell,
  ClipboardList,
  Construction,
  Container as ContainerIcon,
  Forklift,
  RefreshCw,
  Ship,
  Truck,
  Warehouse as WarehouseIcon,
} from "lucide-react";
import { getDashboard } from "@/api/dashboard";
import {
  Card,
  CardHeader,
  EmptyState,
  ErrorState,
  LoadingSpinner,
  PageHeader,
  ProgressBar,
  StatCard,
  StatusBadge,
  Button,
} from "@/components/ui";
import {
  CraneUtilizationChart,
  StatusBarChart,
  StatusDonutChart,
  WarehouseUtilizationChart,
  toChartData,
  type ChartDatum,
} from "@/components/charts";
import { useFetch } from "@/hooks/useFetch";
import { useDebouncedValue } from "@/hooks/useDebouncedValue";
import { useLiveStore } from "@/store/liveStore";
import { useAlertStore } from "@/store/alertStore";
import { formatDateTime, formatPercent, humanize, relativeTime } from "@/utils/format";
import type { DashboardData } from "@/types";

function equipmentChartData(record: Record<string, number>): ChartDatum[] {
  const colors = ["#06b6d4", "#6366f1", "#10b981", "#f59e0b", "#ef4444", "#94a3b8"];
  return Object.entries(record)
    .filter(([, value]) => value > 0)
    .map(([key, value], index) => {
      const [type, status] = key.split(":");
      return {
        name: key,
        label: `${humanize(type)} · ${humanize(status)}`,
        value,
        color: colors[index % colors.length],
      };
    });
}

export default function DashboardPage() {
  const revision = useLiveStore((state) => state.revision);
  const debouncedRevision = useDebouncedValue(revision, 1200);
  const connection = useLiveStore((state) => state.connection);
  const recentAlerts = useAlertStore((state) => state.recent);

  const { data, loading, error, refetch } = useFetch<DashboardData>(
    async () => ({ data: await getDashboard(7), meta: {}, message: "" }),
    `dashboard-${debouncedRevision}`,
  );

  const shipsChart = useMemo(
    () => toChartData(data?.charts.ships_by_status),
    [data],
  );
  const containersChart = useMemo(
    () => toChartData(data?.charts.containers_by_status),
    [data],
  );
  const operationsChart = useMemo(
    () => toChartData(data?.charts.operations_by_status),
    [data],
  );
  const equipmentChart = useMemo(
    () => equipmentChartData(data?.charts.equipment_by_type_status ?? {}),
    [data],
  );
  const alertsChart = useMemo(
    () => toChartData(data?.charts.alerts_by_severity),
    [data],
  );

  if (loading && !data) {
    return (
      <div className="space-y-6">
        <PageHeader
          eyebrow="Control room"
          title="Port dashboard"
          description="Live operational picture from the PortSync backend."
        />
        <LoadingSpinner label="Loading dashboard from the backend…" />
      </div>
    );
  }

  if (error && !data) {
    return (
      <div className="space-y-6">
        <PageHeader eyebrow="Control room" title="Port dashboard" />
        <Card>
          <ErrorState message={error} onRetry={refetch} />
        </Card>
      </div>
    );
  }

  if (!data) return null;

  const { ships, docks, cranes, vehicles, drivers, containers, warehouses, operations, alerts, dispatches } =
    data;

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Control room"
        title="Port dashboard"
        description="Every figure below is returned by GET /api/dashboard. Nothing is calculated in the frontend."
        actions={
          <>
            <span className="hidden text-[11px] text-slate-500 sm:block">
              Generated {formatDateTime(data.generated_at)} ·{" "}
              {connection === "connected" ? "live" : "refreshed"}
            </span>
            <Button
              variant="outline"
              size="sm"
              icon={<RefreshCw className="h-3.5 w-3.5" />}
              onClick={refetch}
              loading={loading}
            >
              Refresh
            </Button>
          </>
        }
      />

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
        <StatCard
          label="Total ships"
          value={ships.total}
          tone="indigo"
          icon={<Ship className="h-5 w-5" />}
          hint={`${ships.expected} expected · ${ships.waiting} waiting · ${ships.docked} docked · ${ships.operating} operating`}
        />
        <StatCard
          label="Docks available"
          value={`${docks.available} / ${docks.total}`}
          tone="emerald"
          icon={<Anchor className="h-5 w-5" />}
          hint={`${docks.occupied} occupied · ${docks.maintenance_or_inactive} maintenance / inactive`}
        />
        <StatCard
          label="Cranes available"
          value={`${cranes.available} / ${cranes.total}`}
          tone="sky"
          icon={<Construction className="h-5 w-5" />}
          hint={`${cranes.busy} busy · ${cranes.under_maintenance} in maintenance`}
        />
        <StatCard
          label="Vehicles available"
          value={`${vehicles.available} / ${vehicles.total}`}
          tone="sky"
          icon={<Forklift className="h-5 w-5" />}
          hint={`${vehicles.busy} busy · ${vehicles.low_fuel} low fuel`}
        />
        <StatCard
          label="Containers"
          value={containers.total}
          tone="slate"
          icon={<ContainerIcon className="h-5 w-5" />}
          hint={`${containers.pending_transportation} pending transportation`}
        />
      </div>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label="Operations active"
          value={operations.active}
          tone="emerald"
          icon={<ClipboardList className="h-5 w-5" />}
          hint={`${operations.pending} pending · ${operations.delayed} delayed`}
        />
        <StatCard
          label="Warehouse utilisation"
          value={formatPercent(warehouses.utilization_percent)}
          tone="amber"
          icon={<WarehouseIcon className="h-5 w-5" />}
          hint={`${warehouses.occupied_capacity_teu.toLocaleString()} of ${warehouses.total_capacity_teu.toLocaleString()} TEU occupied`}
        />
        <StatCard
          label="Open alerts"
          value={alerts.open}
          tone="rose"
          icon={<Bell className="h-5 w-5" />}
          hint={`${alerts.critical_open} critical open`}
        />
        <StatCard
          label="Dispatches"
          value={`${dispatches.active} active`}
          tone="sky"
          icon={<Truck className="h-5 w-5" />}
          hint={`${dispatches.delayed} delayed · road transport only`}
        />
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader
            title="Ships by status"
            subtitle="Backend chart data · ships_by_status"
          />
          <div className="p-4">
            <StatusBarChart data={shipsChart} />
          </div>
        </Card>
        <Card>
          <CardHeader
            title="Containers by status"
            subtitle="Backend chart data · containers_by_status"
          />
          <div className="p-4">
            <StatusDonutChart data={containersChart} totalLabel="Containers" />
          </div>
        </Card>
        <Card>
          <CardHeader
            title="Operations by status"
            subtitle="Backend chart data · operations_by_status"
          />
          <div className="p-4">
            <StatusBarChart data={operationsChart} />
          </div>
        </Card>
        <Card>
          <CardHeader
            title="Equipment by type and status"
            subtitle="Backend chart data · equipment_by_type_status"
          />
          <div className="p-4">
            <StatusBarChart data={equipmentChart} />
          </div>
        </Card>
        <Card>
          <CardHeader
            title="Warehouse utilisation"
            subtitle="Occupied TEU as a share of total capacity, per warehouse"
            action={
              <Link
                to="/warehouses"
                className="text-[11px] font-semibold text-accent-700 hover:underline"
              >
                Open warehouses
              </Link>
            }
          />
          <div className="p-4">
            <WarehouseUtilizationChart data={data.charts.warehouse_utilization} />
          </div>
        </Card>
        <Card>
          <CardHeader
            title="Crane utilisation"
            subtitle={`Busy minutes over the last ${data.charts.crane_utilization[0]?.period_days ?? 7} days`}
            action={
              <Link
                to="/cranes"
                className="text-[11px] font-semibold text-accent-700 hover:underline"
              >
                Open cranes
              </Link>
            }
          />
          <div className="p-4">
            <CraneUtilizationChart data={data.charts.crane_utilization} />
          </div>
        </Card>
        <Card>
          <CardHeader
            title="Alerts by severity"
            subtitle="Backend chart data · alerts_by_severity"
            action={
              <Link
                to="/alerts"
                className="text-[11px] font-semibold text-accent-700 hover:underline"
              >
                Open alerts
              </Link>
            }
          />
          <div className="p-4">
            <StatusDonutChart data={alertsChart} totalLabel="Alerts" />
          </div>
        </Card>
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader
            title="Recent alerts"
            subtitle="New alerts arrive live over the WebSocket"
            action={
              <Link
                to="/alerts"
                className="text-[11px] font-semibold text-accent-700 hover:underline"
              >
                View all alerts
              </Link>
            }
          />
          {recentAlerts.length === 0 ? (
            <EmptyState
              title="No open alerts"
              description="The backend reports no open alerts at this time. New alerts will appear here without a refresh."
            />
          ) : (
            <ul className="divide-y divide-slate-100">
              {recentAlerts.slice(0, 6).map((alert) => (
                <li key={alert.alert_id} className="flex gap-3 px-4 py-3">
                  <span className="mt-1 h-2 w-2 shrink-0 rounded-full bg-current" />
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <StatusBadge value={alert.severity} />
                      <span className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">
                        {humanize(alert.alert_type)}
                      </span>
                      <span className="ml-auto text-[10px] text-slate-400">
                        {relativeTime(alert.created_at)}
                      </span>
                    </div>
                    <p className="mt-1 truncate text-xs text-slate-700">
                      {alert.message}
                    </p>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card>
          <CardHeader
            title="Docks in service"
            subtitle="Active berth occupancy from the backend"
          />
          <div className="space-y-3 p-4">
            {data.docks.active_berths.length === 0 ? (
              <p className="py-6 text-center text-xs text-slate-400">
                No active berth assignments.
              </p>
            ) : (
              data.docks.active_berths.map((berth) => (
                <div
                  key={berth.berth_assignment_id}
                  className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2"
                >
                  <div className="flex items-center justify-between gap-2">
                    <p className="truncate text-xs font-semibold text-slate-800">
                      {berth.ship_name}
                    </p>
                    <StatusBadge value="ACTIVE" />
                  </div>
                  <p className="mt-0.5 text-[11px] text-slate-500">
                    {berth.dock_name} · since {formatDateTime(berth.actual_start)}
                  </p>
                </div>
              ))
            )}

            <div className="rounded-lg border border-slate-200 px-3 py-2">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                Drivers
              </p>
              <div className="mt-1 flex items-center justify-between text-xs text-slate-700">
                <span>{drivers.available} available</span>
                <span>{drivers.assigned} assigned</span>
                <span>{drivers.off_duty} off duty</span>
              </div>
              <ProgressBar
                className="mt-2"
                value={
                  drivers.total === 0
                    ? 0
                    : (drivers.available / drivers.total) * 100
                }
                tone="emerald"
                showValue={false}
              />
              <p className="mt-1 text-[10px] text-slate-400">
                {drivers.total} drivers on record · {drivers.pairings.length} active
                pairings
              </p>
            </div>
          </div>
        </Card>
      </div>
    </div>
  );
}
