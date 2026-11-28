/* eslint-disable react-refresh/only-export-components */
import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import {
  Circle,
  CircleMarker,
  MapContainer,
  Marker,
  Popup,
  Rectangle,
  Tooltip,
} from "react-leaflet";
import L from "leaflet";
import { CRS } from "leaflet";
import {
  MAP_BOUNDS,
  MAP_CENTER,
  ZONES,
  anchoragePosition,
  dockColor,
  dockLayout,
  equipmentPosition,
  rectBounds,
  shipPositionAtDock,
  unmappedPosition,
  warehouseColor,
  warehouseLayout,
} from "@/config/portLayout";
import { StatusBadge } from "@/components/ui";
import { formatPercent, formatTonnes, humanize } from "@/utils/format";
import type {
  Alert,
  Crane,
  DockWithOccupancy,
  Ship,
  TwinState,
  Vehicle,
  Warehouse,
} from "@/types";

export type MapLayer = "ships" | "docks" | "cranes" | "vehicles" | "warehouses" | "alerts";

export interface MapHighlight {
  kind: "ship" | "dock" | "crane" | "vehicle" | "warehouse";
  id: number;
}

const LAYER_LABELS: Record<MapLayer, string> = {
  ships: "Ships",
  docks: "Docks",
  cranes: "Cranes",
  vehicles: "Vehicles",
  warehouses: "Warehouses",
  alerts: "Alerts",
};

const markerIcon = (letter: string, color: string, square = false) =>
  L.divIcon({
    className: "",
    html: `<div class="ps-marker${square ? " ps-marker--square" : ""}" style="background:${color}">${letter}</div>`,
    iconSize: [22, 22],
    iconAnchor: [11, 11],
  });

const CRANE_ICON = markerIcon("C", "#0891b2", true);
const VEHICLE_ICON = markerIcon("V", "#7c3aed", true);

function shipMarkerColor(status: string): string {
  switch (status) {
    case "EXPECTED":
      return "#94a3b8";
    case "WAITING":
      return "#f59e0b";
    case "DOCKED":
      return "#0ea5e9";
    case "OPERATING":
      return "#10b981";
    case "DEPARTED":
      return "#64748b";
    default:
      return "#94a3b8";
  }
}

interface PlacedShip {
  ship: Ship;
  point: [number, number];
  atDock: boolean;
  dockName?: string;
}

function placeShips(twin: TwinState): PlacedShip[] {
  const placed: PlacedShip[] = [];
  const used = new Set<number>();
  let anchorageIndex = 0;

  for (const dock of twin.docks) {
    if (!dock.current_ship) continue;
    const point = shipPositionAtDock(dock.dock_id);
    const ship = twin.ships.find((item) => item.ship_id === dock.current_ship?.ship_id);
    if (!ship) continue;
    used.add(ship.ship_id);
    placed.push({
      ship,
      point: point ?? unmappedPosition(placed.length),
      atDock: Boolean(point),
      dockName: dock.dock_name,
    });
  }

  for (const ship of twin.ships) {
    if (used.has(ship.ship_id) || ship.status === "DEPARTED") continue;
    const waiting = ship.status === "EXPECTED" || ship.status === "WAITING";
    const point = waiting
      ? anchoragePosition(anchorageIndex++)
      : unmappedPosition(anchorageIndex++);
    placed.push({ ship, point, atDock: false });
  }

  return placed;
}

export default function PortMap({
  twin,
  highlight,
}: {
  twin: TwinState;
  highlight: MapHighlight | null;
}) {
  const [layers, setLayers] = useState<Record<MapLayer, boolean>>({
    ships: true,
    docks: true,
    cranes: true,
    vehicles: true,
    warehouses: true,
    alerts: true,
  });

  const placedShips = useMemo(() => placeShips(twin), [twin]);

  const openAlerts = useMemo(
    () => twin.alerts.filter((alert) => alert.status !== "RESOLVED"),
    [twin.alerts],
  );

  const alertPositions = useMemo(() => {
    const points: Array<{ alert: Alert; point: [number, number] }> = [];
    for (const alert of openAlerts) {
      if (alert.equipment_id) {
        const equipment = [...twin.cranes, ...twin.vehicles].find(
          (item) => item.equipment_id === alert.equipment_id,
        );
        const point = equipment
          ? equipmentPosition(equipment.equipment_id) ?? unmappedPosition(0)
          : null;
        if (point) points.push({ alert, point });
      } else if (alert.ship_id) {
        const placed = placedShips.find((item) => item.ship.ship_id === alert.ship_id);
        if (placed) points.push({ alert, point: placed.point });
      }
    }
    return points;
  }, [openAlerts, twin.cranes, twin.vehicles, placedShips]);

  const toggle = (layer: MapLayer) =>
    setLayers((prev) => ({ ...prev, [layer]: !prev[layer] }));

  return (
    <div className="flex h-full flex-col">
      <div className="flex flex-wrap items-center gap-1.5 border-b border-slate-200 bg-white px-3 py-2">
        {(Object.keys(LAYER_LABELS) as MapLayer[]).map((layer) => (
          <button
            key={layer}
            type="button"
            onClick={() => toggle(layer)}
            aria-pressed={layers[layer]}
            className={
              layers[layer]
                ? "rounded-full border border-accent-300 bg-accent-50 px-2.5 py-1 text-[11px] font-semibold text-accent-800"
                : "rounded-full border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-400"
            }
          >
            {LAYER_LABELS[layer]}
            {layer === "alerts" && openAlerts.length > 0 ? (
              <span className="ml-1 rounded-full bg-rose-500 px-1.5 text-[9px] text-white">
                {openAlerts.length}
              </span>
            ) : null}
          </button>
        ))}
        <span className="ml-auto hidden text-[10px] text-slate-400 md:block">
          Illustrative port layout · positions are not GPS data
        </span>
      </div>

      <div className="relative min-h-[420px] flex-1">
        <MapContainer
          crs={CRS.Simple}
          center={MAP_CENTER}
          zoom={4}
          minZoom={2.5}
          maxZoom={6}
          zoomSnap={0.25}
          bounds={MAP_BOUNDS}
          maxBounds={[
            [-10, -10],
            [110, 190],
          ]}
          className="h-full w-full"
          attributionControl={false}
        >
          {ZONES.map((zone) => (
            <Rectangle
              key={zone.id}
              bounds={zone.bounds}
              pathOptions={{
                color: zone.color,
                weight: 1,
                opacity: 0.7,
                fillColor: zone.color,
                fillOpacity: 0.16,
                dashArray: zone.id === "unmapped" ? "4 4" : undefined,
              }}
            >
              <Tooltip permanent direction="center" className="ps-label">
                {zone.label}
              </Tooltip>
            </Rectangle>
          ))}

          {layers.warehouses &&
            twin.warehouses.map((warehouse, index) => {
              const layout = warehouseLayout(warehouse.warehouse_id);
              const bounds = layout
                ? rectBounds(layout)
                : ([
                    [
                      unmappedPosition(index)[0] - 3,
                      unmappedPosition(index)[1] - 4,
                    ],
                    [
                      unmappedPosition(index)[0] + 3,
                      unmappedPosition(index)[1] + 4,
                    ],
                  ] as [[number, number], [number, number]]);
              const color = warehouseColor(warehouse.utilization_percent);
              return (
                <Rectangle
                  key={`warehouse-${warehouse.warehouse_id}`}
                  bounds={bounds}
                  pathOptions={{
                    color,
                    weight:
                      highlight?.kind === "warehouse" &&
                      highlight.id === warehouse.warehouse_id
                        ? 4
                        : 1.5,
                    fillColor: color,
                    fillOpacity: 0.35,
                  }}
                >
                  <Tooltip permanent direction="center" className="ps-label">
                    {warehouse.warehouse_name} · {warehouse.utilization_percent.toFixed(0)}%
                  </Tooltip>
                  <Popup>
                    <WarehousePopup warehouse={warehouse} />
                  </Popup>
                </Rectangle>
              );
            })}

          {layers.docks &&
            twin.docks.map((dock, index) => {
              const layout = dockLayout(dock.dock_id);
              const bounds = layout
                ? rectBounds(layout)
                : ([
                    [
                      unmappedPosition(index)[0] - 3,
                      unmappedPosition(index)[1] - 5,
                    ],
                    [
                      unmappedPosition(index)[0] + 3,
                      unmappedPosition(index)[1] + 5,
                    ],
                  ] as [[number, number], [number, number]]);
              const color = dockColor(dock.status);
              return (
                <Rectangle
                  key={`dock-${dock.dock_id}`}
                  bounds={bounds}
                  pathOptions={{
                    color,
                    weight:
                      highlight?.kind === "dock" && highlight.id === dock.dock_id
                        ? 4
                        : 2,
                    fillColor: color,
                    fillOpacity: 0.45,
                  }}
                >
                  <Tooltip permanent direction="top" className="ps-label">
                    {dock.dock_name}
                  </Tooltip>
                  <Popup>
                    <DockPopup dock={dock} />
                  </Popup>
                </Rectangle>
              );
            })}

          {layers.ships &&
            placedShips.map(({ ship, point, atDock, dockName }) => (
              <CircleMarker
                key={`ship-${ship.ship_id}`}
                center={point}
                radius={
                  highlight?.kind === "ship" && highlight.id === ship.ship_id ? 11 : 8
                }
                pathOptions={{
                  color: "#f8fafc",
                  weight: 2,
                  fillColor: shipMarkerColor(ship.status),
                  fillOpacity: 1,
                }}
              >
                <Tooltip direction="top">
                  {ship.ship_name} · {humanize(ship.status)}
                  {atDock ? ` · ${dockName}` : ""}
                </Tooltip>
                <Popup>
                  <ShipPopup ship={ship} atDock={atDock} dockName={dockName} />
                </Popup>
              </CircleMarker>
            ))}

          {layers.cranes &&
            twin.cranes.map((crane, index) => {
              const point = equipmentPosition(crane.equipment_id) ?? unmappedPosition(index);
              return (
                <Marker key={`crane-${crane.equipment_id}`} position={point} icon={CRANE_ICON}>
                  <Tooltip direction="top">
                    {crane.equipment_code} · {humanize(crane.status)}
                  </Tooltip>
                  <Popup>
                    <EquipmentPopup equipment={crane} kind="Crane" />
                  </Popup>
                </Marker>
              );
            })}

          {layers.vehicles &&
            twin.vehicles.map((vehicle, index) => {
              const point = equipmentPosition(vehicle.equipment_id) ?? unmappedPosition(index);
              return (
                <Marker key={`vehicle-${vehicle.equipment_id}`} position={point} icon={VEHICLE_ICON}>
                  <Tooltip direction="top">
                    {vehicle.vehicle_number} · {humanize(vehicle.status)}
                  </Tooltip>
                  <Popup>
                    <EquipmentPopup equipment={vehicle} kind="Vehicle" />
                  </Popup>
                </Marker>
              );
            })}

          {layers.alerts &&
            alertPositions.map(({ alert, point }) => (
              <Circle
                key={`alert-${alert.alert_id}`}
                center={point}
                radius={5}
                pathOptions={{
                  color: alert.severity === "CRITICAL" ? "#ef4444" : "#f59e0b",
                  weight: 3,
                  fill: false,
                  className: "ps-alert-ring",
                }}
              >
                <Popup>
                  <div className="space-y-1">
                    <p className="text-[11px] font-bold uppercase tracking-wide text-rose-600">
                      {alert.severity} alert
                    </p>
                    <p className="max-w-[220px] font-medium text-slate-800">
                      {alert.message}
                    </p>
                    <p className="text-[11px] text-slate-500">
                      {humanize(alert.alert_type)} · {humanize(alert.status)}
                    </p>
                  </div>
                </Popup>
              </Circle>
            ))}
        </MapContainer>

        <div className="pointer-events-none absolute bottom-3 left-3 z-[400] rounded-lg bg-navy-950/85 px-3 py-2 text-[10px] leading-relaxed text-slate-300 shadow-lg ring-1 ring-white/10">
          <p className="mb-1 text-[10px] font-bold uppercase tracking-wider text-accent-300">
            Legend
          </p>
          <div className="grid grid-cols-2 gap-x-3 gap-y-1">
            <LegendDot color="#10b981" label="Available / operating" />
            <LegendDot color="#0ea5e9" label="Busy / docked" />
            <LegendDot color="#f59e0b" label="Waiting / maintenance" />
            <LegendDot color="#ef4444" label="Alert / out of service" />
          </div>
          <p className="mt-1.5 text-[9px] text-slate-400">
            C = crane · V = vehicle · ships are circles
          </p>
        </div>
      </div>
    </div>
  );
}

function LegendDot({ color, label }: { color: string; label: string }) {
  return (
    <span className="flex items-center gap-1.5">
      <span
        className="h-2 w-2 rounded-full"
        style={{ backgroundColor: color }}
        aria-hidden
      />
      {label}
    </span>
  );
}

function DockPopup({ dock }: { dock: DockWithOccupancy }) {
  return (
    <div className="space-y-1.5">
      <p className="text-sm font-semibold text-slate-900">{dock.dock_name}</p>
      <StatusBadge value={dock.status} />
      <p className="text-[11px] text-slate-600">
        {dock.location_description ?? "No location description"}
      </p>
      <p className="text-[11px] text-slate-600">
        Max length {dock.max_ship_length_m} m · Max depth {dock.max_depth_m} m
      </p>
      <p className="text-[11px] text-slate-600">
        Current ship:{" "}
        <span className="font-semibold">
          {dock.current_ship?.ship_name ?? "None"}
        </span>
      </p>
      <Link
        to="/docks"
        className="inline-block text-[11px] font-semibold text-accent-700 hover:underline"
      >
        Open docks &amp; berths →
      </Link>
    </div>
  );
}

function ShipPopup({
  ship,
  atDock,
  dockName,
}: {
  ship: Ship;
  atDock: boolean;
  dockName?: string;
}) {
  return (
    <div className="space-y-1.5">
      <p className="text-sm font-semibold text-slate-900">{ship.ship_name}</p>
      <StatusBadge value={ship.status} />
      <p className="text-[11px] text-slate-600">IMO {ship.imo_number}</p>
      <p className="text-[11px] text-slate-600">
        {ship.length_m} m · draft {ship.draft_m} m · {ship.cargo_capacity_teu} TEU
      </p>
      <p className="text-[11px] text-slate-600">
        {atDock && dockName ? `At ${dockName}` : "In anchorage / waiting area"}
      </p>
      <Link
        to={`/ships?ship=${ship.ship_id}`}
        className="inline-block text-[11px] font-semibold text-accent-700 hover:underline"
      >
        Open ship details →
      </Link>
    </div>
  );
}

function EquipmentPopup({
  equipment,
  kind,
}: {
  equipment: Crane | Vehicle;
  kind: "Crane" | "Vehicle";
}) {
  const isCrane = equipment.equipment_type === "CRANE";
  return (
    <div className="space-y-1.5">
      <p className="text-sm font-semibold text-slate-900">
        {equipment.equipment_name}
      </p>
      <StatusBadge value={equipment.status} />
      <p className="text-[11px] text-slate-600">
        {equipment.equipment_code} · health {equipment.health_score}%
      </p>
      <p className="text-[11px] text-slate-600">
        {equipment.location_description ?? "No location description"}
      </p>
      {isCrane ? (
        <p className="text-[11px] text-slate-600">
          Lifting capacity {(equipment as Crane).lifting_capacity_tonnes} t ·{" "}
          {humanize((equipment as Crane).crane_kind)}
        </p>
      ) : (
        <p className="text-[11px] text-slate-600">
          {formatTonnes((equipment as Vehicle).load_capacity_tonnes)} · fuel{" "}
          {formatPercent((equipment as Vehicle).fuel_level_percent)}
        </p>
      )}
      <Link
        to={isCrane ? "/cranes" : "/vehicles"}
        className="inline-block text-[11px] font-semibold text-accent-700 hover:underline"
      >
        Open {kind.toLowerCase()} page →
      </Link>
    </div>
  );
}

function WarehousePopup({ warehouse }: { warehouse: Warehouse }) {
  return (
    <div className="space-y-1.5">
      <p className="text-sm font-semibold text-slate-900">
        {warehouse.warehouse_name}
      </p>
      <StatusBadge value={warehouse.status} />
      <p className="text-[11px] text-slate-600">
        {warehouse.occupied_capacity_teu} / {warehouse.total_capacity_teu} TEU
        occupied
      </p>
      <p className="text-[11px] text-slate-600">
        {warehouse.available_capacity_teu} TEU available ·{" "}
        {formatPercent(warehouse.utilization_percent)}
      </p>
      <Link
        to="/warehouses"
        className="inline-block text-[11px] font-semibold text-accent-700 hover:underline"
      >
        Open warehouses →
      </Link>
    </div>
  );
}

/** Small helper used by the digital twin page legend counts. */
export function mapLayerCounts(twin: TwinState): Record<MapLayer, number> {
  return {
    ships: twin.ships.filter((ship) => ship.status !== "DEPARTED").length,
    docks: twin.docks.length,
    cranes: twin.cranes.length,
    vehicles: twin.vehicles.length,
    warehouses: twin.warehouses.length,
    alerts: twin.alerts.filter((alert) => alert.status !== "RESOLVED").length,
  };
}
