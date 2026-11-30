import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import {
  Bell,
  Construction,
  Forklift,
  Map as MapIcon,
  RefreshCw,
  Ship as ShipIcon,
  Warehouse as WarehouseIcon,
  Anchor,
} from "lucide-react";
import { mapLayerCounts } from "@/components/map/PortMap";
import { PortScene, type MapHighlight } from "@/components/map/PortScene";
import {
  Button,
  Card,
  CardHeader,
  DetailGrid,
  EmptyState,
  ErrorState,
  LoadingSpinner,
  PageHeader,
  StatusBadge,
  Tabs,
} from "@/components/ui";
import { useLiveStore } from "@/store/liveStore";
import { cn } from "@/utils/cn";
import {
  formatDateTime,
  formatPercent,
  formatTonnes,
  humanize,
  relativeTime,
} from "@/utils/format";
import type { TwinState } from "@/types";

type PanelTab = "ships" | "docks" | "equipment" | "warehouses" | "alerts";

const TABS = [
  { id: "ships", label: "Ships" },
  { id: "docks", label: "Docks" },
  { id: "equipment", label: "Equipment" },
  { id: "warehouses", label: "Warehouses" },
  { id: "alerts", label: "Alerts" },
];

export default function DigitalTwinPage() {
  const twin = useLiveStore((state) => state.twin);
  const loading = useLiveStore((state) => state.loading);
  const refreshing = useLiveStore((state) => state.refreshing);
  const error = useLiveStore((state) => state.error);
  const lastUpdated = useLiveStore((state) => state.lastUpdated);
  const connection = useLiveStore((state) => state.connection);
  const fetchTwin = useLiveStore((state) => state.fetchTwin);

  const [tab, setTab] = useState<PanelTab>("ships");
  const [selection, setSelection] = useState<MapHighlight | null>(null);

  const counts = useMemo(() => (twin ? mapLayerCounts(twin) : null), [twin]);

  if (loading && !twin) {
    return (
      <div className="space-y-6">
        <PageHeader eyebrow="Digital twin" title="Port map" />
        <LoadingSpinner label="Loading the digital twin state…" />
      </div>
    );
  }

  if (error && !twin) {
    return (
      <div className="space-y-6">
        <PageHeader eyebrow="Digital twin" title="Port map" />
        <Card>
          <ErrorState message={error} onRetry={() => void fetchTwin()} />
        </Card>
      </div>
    );
  }

  if (!twin || !counts) return null;

  const select = (kind: MapHighlight["kind"], id: number) =>
    setSelection((current) =>
      current && current.kind === kind && current.id === id
        ? null
        : { kind, id },
    );

  return (
    <div className="space-y-4">
      <PageHeader
        eyebrow="Digital twin"
        title="2D digital twin"
        description="A live schematic of the port — docks, ships, cranes, container yard, warehouses and dispatch. Positions are illustrative, not GPS data; every state comes from the API and the WebSocket stream."
        actions={
          <>
            <span
              className={cn(
                "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-semibold",
                connection === "connected"
                  ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                  : connection === "offline"
                    ? "border-rose-200 bg-rose-50 text-rose-700"
                    : "border-amber-200 bg-amber-50 text-amber-700",
              )}
            >
              <span
                className={cn(
                  "h-1.5 w-1.5 rounded-full",
                  connection === "connected"
                    ? "bg-emerald-500"
                    : connection === "offline"
                      ? "bg-rose-500"
                      : "bg-amber-500 animate-pulseSoft",
                )}
              />
              WebSocket {connection}
            </span>
            <Button
              variant="outline"
              size="sm"
              icon={<RefreshCw className="h-3.5 w-3.5" />}
              onClick={() => void fetchTwin()}
              loading={refreshing}
            >
              Refresh state
            </Button>
          </>
        }
      />

      <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_360px]">
        <Card className="overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 px-4 py-3">
            <div>
              <p className="flex items-center gap-1.5 text-sm font-semibold text-slate-900">
                <MapIcon className="h-4 w-4 text-accent-700" /> Port overview · 2D digital twin
              </p>
              <p className="mt-0.5 text-[11px] text-slate-500">
                Interactive schematic · click a dock, ship, crane, truck or warehouse
              </p>
            </div>
            <p className="text-[11px] text-slate-500">
              Last updated{" "}
              <span className="font-semibold text-slate-700">
                {lastUpdated ? relativeTime(lastUpdated) : "—"}
              </span>
              <span className="hidden sm:inline">
                {" "}
                · {formatDateTime(lastUpdated)}
              </span>
            </p>
          </div>
          <div className="h-[520px] sm:h-[620px]">
            <PortScene twin={twin} highlight={selection} onSelect={select} />
          </div>
        </Card>

        <div className="space-y-4">
          <Card>
            <CardHeader
              title="Live counts"
              subtitle="From GET /api/digital-twin/state and WebSocket events"
            />
            <div className="grid grid-cols-3 gap-px bg-slate-200">
              {[
                ["Ships", counts.ships],
                ["Docks", counts.docks],
                ["Cranes", counts.cranes],
                ["Vehicles", counts.vehicles],
                ["Warehouses", counts.warehouses],
                ["Alerts", counts.alerts],
              ].map(([label, value]) => (
                <div key={label} className="bg-white px-3 py-3 text-center">
                  <p className="text-lg font-semibold tabular-nums text-slate-900">
                    {value}
                  </p>
                  <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">
                    {label}
                  </p>
                </div>
              ))}
            </div>
          </Card>

          <Card className="flex max-h-[560px] flex-col overflow-hidden">
            <div className="border-b border-slate-200 p-3">
              <Tabs
                tabs={TABS.map((item) => ({
                  ...item,
                  count:
                    item.id === "ships"
                      ? counts.ships
                      : item.id === "docks"
                        ? counts.docks
                        : item.id === "equipment"
                          ? counts.cranes + counts.vehicles
                          : item.id === "warehouses"
                            ? counts.warehouses
                            : counts.alerts,
                }))}
                active={tab}
                onChange={(id) => setTab(id as PanelTab)}
              />
            </div>

            <div className="flex-1 overflow-y-auto">
              {tab === "ships" ? (
                <ul className="divide-y divide-slate-100">
                  {twin.ships
                    .filter((ship) => ship.status !== "DEPARTED")
                    .map((ship) => (
                      <li key={ship.ship_id}>
                        <button
                          type="button"
                          onClick={() => select("ship", ship.ship_id)}
                          className={cn(
                            "flex w-full items-center gap-2 px-4 py-2.5 text-left transition hover:bg-slate-50",
                            selection?.kind === "ship" &&
                              selection.id === ship.ship_id &&
                              "bg-accent-50",
                          )}
                        >
                          <ShipIcon className="h-4 w-4 shrink-0 text-indigo-500" />
                          <span className="min-w-0 flex-1">
                            <span className="block truncate text-xs font-semibold text-slate-800">
                              {ship.ship_name}
                            </span>
                            <span className="block text-[10px] text-slate-500">
                              IMO {ship.imo_number} · {ship.priority} priority
                            </span>
                          </span>
                          <StatusBadge value={ship.status} />
                        </button>
                      </li>
                    ))}
                  {counts.ships === 0 ? (
                    <EmptyState title="No ships in the port" />
                  ) : null}
                </ul>
              ) : null}

              {tab === "docks" ? (
                <ul className="divide-y divide-slate-100">
                  {twin.docks.map((dock) => (
                    <li key={dock.dock_id}>
                      <button
                        type="button"
                        onClick={() => select("dock", dock.dock_id)}
                        className={cn(
                          "flex w-full items-center gap-2 px-4 py-2.5 text-left transition hover:bg-slate-50",
                          selection?.kind === "dock" &&
                            selection.id === dock.dock_id &&
                            "bg-accent-50",
                        )}
                      >
                        <Anchor className="h-4 w-4 shrink-0 text-accent-600" />
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-xs font-semibold text-slate-800">
                            {dock.dock_name}
                          </span>
                          <span className="block truncate text-[10px] text-slate-500">
                            {dock.current_ship?.ship_name ?? "No ship berthed"}
                          </span>
                        </span>
                        <StatusBadge value={dock.status} />
                      </button>
                    </li>
                  ))}
                </ul>
              ) : null}

              {tab === "equipment" ? (
                <ul className="divide-y divide-slate-100">
                  {twin.cranes.map((crane) => (
                    <li key={`crane-${crane.equipment_id}`}>
                      <button
                        type="button"
                        onClick={() => select("crane", crane.equipment_id)}
                        className={cn(
                          "flex w-full items-center gap-2 px-4 py-2.5 text-left transition hover:bg-slate-50",
                          selection?.kind === "crane" &&
                            selection.id === crane.equipment_id &&
                            "bg-accent-50",
                        )}
                      >
                        <Construction className="h-4 w-4 shrink-0 text-cyan-600" />
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-xs font-semibold text-slate-800">
                            {crane.equipment_name}
                          </span>
                          <span className="block text-[10px] text-slate-500">
                            {crane.equipment_code} · health {crane.health_score}%
                          </span>
                        </span>
                        <StatusBadge value={crane.status} />
                      </button>
                    </li>
                  ))}
                  {twin.vehicles.map((vehicle) => (
                    <li key={`vehicle-${vehicle.equipment_id}`}>
                      <button
                        type="button"
                        onClick={() => select("vehicle", vehicle.equipment_id)}
                        className={cn(
                          "flex w-full items-center gap-2 px-4 py-2.5 text-left transition hover:bg-slate-50",
                          selection?.kind === "vehicle" &&
                            selection.id === vehicle.equipment_id &&
                            "bg-accent-50",
                        )}
                      >
                        <Forklift className="h-4 w-4 shrink-0 text-violet-600" />
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-xs font-semibold text-slate-800">
                            {vehicle.equipment_name}
                          </span>
                          <span className="block text-[10px] text-slate-500">
                            {vehicle.vehicle_number} · fuel{" "}
                            {formatPercent(vehicle.fuel_level_percent)}
                          </span>
                        </span>
                        <StatusBadge value={vehicle.status} />
                      </button>
                    </li>
                  ))}
                </ul>
              ) : null}

              {tab === "warehouses" ? (
                <ul className="divide-y divide-slate-100">
                  {twin.warehouses.map((warehouse) => (
                    <li key={warehouse.warehouse_id}>
                      <button
                        type="button"
                        onClick={() => select("warehouse", warehouse.warehouse_id)}
                        className={cn(
                          "flex w-full items-center gap-2 px-4 py-2.5 text-left transition hover:bg-slate-50",
                          selection?.kind === "warehouse" &&
                            selection.id === warehouse.warehouse_id &&
                            "bg-accent-50",
                        )}
                      >
                        <WarehouseIcon className="h-4 w-4 shrink-0 text-emerald-600" />
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-xs font-semibold text-slate-800">
                            {warehouse.warehouse_name}
                          </span>
                          <span className="block text-[10px] text-slate-500">
                            {formatPercent(warehouse.utilization_percent)} utilised
                          </span>
                        </span>
                        <StatusBadge value={warehouse.status} />
                      </button>
                    </li>
                  ))}
                </ul>
              ) : null}

              {tab === "alerts" ? (
                <ul className="divide-y divide-slate-100">
                  {twin.alerts
                    .filter((alert) => alert.status !== "RESOLVED")
                    .map((alert) => (
                      <li key={alert.alert_id}>
                        <button
                          type="button"
                          onClick={() => {
                            if (alert.equipment_id) {
                              const isCrane = twin.cranes.some(
                                (crane) => crane.equipment_id === alert.equipment_id,
                              );
                              select(
                                isCrane ? "crane" : "vehicle",
                                alert.equipment_id,
                              );
                            } else if (alert.ship_id) {
                              select("ship", alert.ship_id);
                            }
                          }}
                          className="flex w-full items-start gap-2 px-4 py-2.5 text-left transition hover:bg-slate-50"
                        >
                          <Bell className="mt-0.5 h-4 w-4 shrink-0 text-rose-500" />
                          <span className="min-w-0 flex-1">
                            <span className="flex items-center gap-1.5">
                              <StatusBadge value={alert.severity} />
                              <span className="text-[10px] text-slate-400">
                                {relativeTime(alert.created_at)}
                              </span>
                            </span>
                            <span className="mt-1 block text-[11px] leading-snug text-slate-600">
                              {alert.message}
                            </span>
                          </span>
                        </button>
                      </li>
                    ))}
                  {counts.alerts === 0 ? (
                    <EmptyState title="No open alerts" />
                  ) : null}
                </ul>
              ) : null}
            </div>
          </Card>

          <Card>
            <CardHeader title="Selected resource" subtitle="Click a marker or list item" />
            <div className="p-4">
              <SelectionDetail twin={twin} selection={selection} />
            </div>
          </Card>
        </div>
      </div>
    </div>
  );
}

function SelectionDetail({
  twin,
  selection,
}: {
  twin: TwinState;
  selection: MapHighlight | null;
}) {
  if (!selection) {
    return (
      <p className="text-xs leading-relaxed text-slate-500">
        Nothing selected. Choose a ship, dock, crane, vehicle or warehouse to see
        its live backend fields here.
      </p>
    );
  }

  if (selection.kind === "ship") {
    const ship = twin.ships.find((item) => item.ship_id === selection.id);
    if (!ship) return <EmptyState title="Ship no longer present" />;
    const dock = twin.docks.find(
      (item) => item.current_ship?.ship_id === ship.ship_id,
    );
    return (
      <div className="space-y-3">
        <div className="flex items-center justify-between gap-2">
          <p className="text-sm font-semibold text-slate-900">{ship.ship_name}</p>
          <StatusBadge value={ship.status} />
        </div>
        <DetailGrid
          items={[
            { label: "IMO", value: ship.imo_number },
            { label: "Type", value: humanize(ship.ship_type) },
            { label: "Priority", value: humanize(ship.priority) },
            { label: "Length", value: `${ship.length_m} m` },
            { label: "Draft", value: `${ship.draft_m} m` },
            { label: "Capacity", value: `${ship.cargo_capacity_teu} TEU` },
            { label: "Arrival", value: formatDateTime(ship.arrival_time) },
            {
              label: "Estimated departure",
              value: formatDateTime(ship.estimated_departure),
            },
            { label: "Berth", value: dock?.dock_name ?? "Not berthed" },
          ]}
        />
        <Link
          to={`/ships?ship=${ship.ship_id}`}
          className="inline-block text-[11px] font-semibold text-accent-700 hover:underline"
        >
          Open ship details →
        </Link>
      </div>
    );
  }

  if (selection.kind === "dock") {
    const dock = twin.docks.find((item) => item.dock_id === selection.id);
    if (!dock) return <EmptyState title="Dock no longer present" />;
    return (
      <div className="space-y-3">
        <div className="flex items-center justify-between gap-2">
          <p className="text-sm font-semibold text-slate-900">{dock.dock_name}</p>
          <StatusBadge value={dock.status} />
        </div>
        <DetailGrid
          items={[
            { label: "Location", value: dock.location_description ?? "—" },
            { label: "Max ship length", value: `${dock.max_ship_length_m} m` },
            { label: "Max depth", value: `${dock.max_depth_m} m` },
            {
              label: "Current ship",
              value: dock.current_ship?.ship_name ?? "None",
            },
          ]}
        />
        <Link
          to="/docks"
          className="inline-block text-[11px] font-semibold text-accent-700 hover:underline"
        >
          Open docks &amp; berths →
        </Link>
      </div>
    );
  }

  if (selection.kind === "warehouse") {
    const warehouse = twin.warehouses.find(
      (item) => item.warehouse_id === selection.id,
    );
    if (!warehouse) return <EmptyState title="Warehouse no longer present" />;
    return (
      <div className="space-y-3">
        <div className="flex items-center justify-between gap-2">
          <p className="text-sm font-semibold text-slate-900">
            {warehouse.warehouse_name}
          </p>
          <StatusBadge value={warehouse.status} />
        </div>
        <DetailGrid
          items={[
            { label: "Total capacity", value: `${warehouse.total_capacity_teu} TEU` },
            {
              label: "Occupied",
              value: `${warehouse.occupied_capacity_teu} TEU`,
            },
            {
              label: "Available",
              value: `${warehouse.available_capacity_teu} TEU`,
            },
            {
              label: "Utilisation",
              value: formatPercent(warehouse.utilization_percent),
            },
            { label: "Location", value: warehouse.location_description ?? "—" },
          ]}
        />
        <Link
          to="/warehouses"
          className="inline-block text-[11px] font-semibold text-accent-700 hover:underline"
        >
          Open warehouses →
        </Link>
      </div>
    );
  }

  const equipment =
    selection.kind === "crane"
      ? twin.cranes.find((item) => item.equipment_id === selection.id)
      : twin.vehicles.find((item) => item.equipment_id === selection.id);

  if (!equipment) return <EmptyState title="Equipment no longer present" />;

  const isCrane = equipment.equipment_type === "CRANE";

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-2">
        <p className="text-sm font-semibold text-slate-900">
          {equipment.equipment_name}
        </p>
        <StatusBadge value={equipment.status} />
      </div>
      <DetailGrid
        items={[
          { label: "Code", value: equipment.equipment_code },
          { label: "Type", value: humanize(equipment.equipment_type) },
          { label: "Health", value: `${equipment.health_score}%` },
          { label: "Location", value: equipment.location_description ?? "—" },
          {
            label: isCrane ? "Lifting capacity" : "Load capacity",
            value: isCrane
              ? formatTonnes(
                  twin.cranes.find((item) => item.equipment_id === equipment.equipment_id)
                    ?.lifting_capacity_tonnes ?? null,
                )
              : formatTonnes(
                  twin.vehicles.find((item) => item.equipment_id === equipment.equipment_id)
                    ?.load_capacity_tonnes ?? null,
                ),
          },
          {
            label: "Fuel",
            value: isCrane
              ? "—"
              : formatPercent(
                  twin.vehicles.find((item) => item.equipment_id === equipment.equipment_id)
                    ?.fuel_level_percent ?? null,
                ),
          },
        ]}
      />
      <Link
        to={isCrane ? "/cranes" : "/vehicles"}
        className="inline-block text-[11px] font-semibold text-accent-700 hover:underline"
      >
        Open {isCrane ? "cranes" : "vehicles & drivers"} →
      </Link>
    </div>
  );
}
