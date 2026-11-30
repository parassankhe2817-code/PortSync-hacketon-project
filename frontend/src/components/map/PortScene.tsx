import { useMemo, useState, type ReactNode } from "react";
import { humanize } from "@/utils/format";
import type {
  Container,
  Crane,
  DockWithOccupancy,
  Ship,
  TwinState,
  Vehicle,
  Warehouse,
} from "@/types";

export type MapLayer =
  | "ships"
  | "docks"
  | "cranes"
  | "vehicles"
  | "warehouses"
  | "alerts";

export interface MapHighlight {
  kind: "ship" | "dock" | "crane" | "vehicle" | "warehouse";
  id: number;
}

const SCENE_WIDTH = 1200;
const SCENE_HEIGHT = 620;

const DOCK_GAP = 28;
const DOCK_Y = 208;
const DOCK_HEIGHT = 104;

const YARD_ROWS = 3;
const YARD_BLOCK_W = 26;
const YARD_BLOCK_H = 30;
const YARD_STEP = 30;
const YARD_ROW_Y = [346, 382, 418];
const YARD_LABEL_Y = 336;

const ROAD_Y = 476;

const LAYER_LABELS: Record<MapLayer, string> = {
  ships: "Ships",
  docks: "Docks",
  cranes: "Cranes",
  vehicles: "Vehicles",
  warehouses: "Warehouses",
  alerts: "Alerts",
};

type Tone = "free" | "working" | "occupied" | "delayed" | "idle";

const TONE_COLOR: Record<Tone, string> = {
  free: "#22c55e",
  working: "#f59e0b",
  occupied: "#3b82f6",
  delayed: "#ef4444",
  idle: "#94a3b8",
};

const CONTAINER_COLORS = [
  "#ef4444",
  "#f97316",
  "#f5b301",
  "#84cc16",
  "#22c55e",
  "#14b8a6",
  "#06b6d4",
  "#3b82f6",
  "#8b5cf6",
  "#f43f5e",
];

interface DockBay {
  dock: DockWithOccupancy;
  x: number;
  y: number;
  width: number;
  height: number;
  cx: number;
}

interface PlacedCrane {
  crane: Crane;
  x: number;
  y: number;
}

interface PlacedVehicle {
  vehicle: Vehicle;
  x: number;
  y: number;
}

interface PlacedShip {
  ship: Ship;
  x: number;
  y: number;
}

interface DockShipPosition {
  shipId: number;
  x: number;
  y: number;
}

interface PlacedWarehouse {
  warehouse: Warehouse;
  x: number;
  y: number;
  width: number;
  height: number;
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function truncate(value: string, length: number): string {
  return value.length > length ? `${value.slice(0, length - 1)}…` : value;
}

function equipmentTone(status: string): Tone {
  switch (status) {
    case "AVAILABLE":
      return "free";
    case "BUSY":
      return "working";
    case "MAINTENANCE":
      return "working";
    case "OUT_OF_SERVICE":
      return "delayed";
    default:
      return "idle";
  }
}

function shipTone(status: string): Tone {
  switch (status) {
    case "WAITING":
    case "OPERATING":
      return "working";
    case "DOCKED":
      return "occupied";
    case "EXPECTED":
      return "idle";
    case "DEPARTED":
      return "idle";
    default:
      return "idle";
  }
}

function warehouseTone(utilization: number): Tone {
  if (utilization >= 90) return "delayed";
  if (utilization >= 70) return "working";
  return "free";
}

function dockState(
  dock: DockWithOccupancy,
  ship: Ship | null,
): { tone: Tone; label: string } {
  if (dock.status === "MAINTENANCE") return { tone: "working", label: "Maintenance" };
  if (dock.status === "INACTIVE") return { tone: "delayed", label: "Inactive" };
  if (ship?.status === "OPERATING") return { tone: "working", label: "Working" };
  if (dock.status === "OCCUPIED" || dock.current_ship) {
    return { tone: "occupied", label: "Occupied" };
  }
  return { tone: "free", label: "Free" };
}

function containerColor(container: Container): string {
  return CONTAINER_COLORS[Math.abs(container.container_id * 7) % CONTAINER_COLORS.length];
}

/* ------------------------------------------------------------------ */
/* Small SVG glyphs                                                    */
/* ------------------------------------------------------------------ */

function Selectable({
  active,
  label,
  onSelect,
  children,
}: {
  active: boolean;
  label: string;
  onSelect: () => void;
  children: ReactNode;
}) {
  return (
    <g
      role="button"
      tabIndex={0}
      aria-label={label}
      aria-pressed={active}
      className="ps-scene-hit"
      onClick={onSelect}
      onKeyDown={(event) => {
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          onSelect();
        }
      }}
    >
      {children}
    </g>
  );
}

function StatusPill({
  x,
  y,
  width,
  title,
  subtitle,
  tone,
}: {
  x: number;
  y: number;
  width: number;
  title: string;
  subtitle?: string;
  tone: Tone;
}) {
  const height = subtitle ? 34 : 24;
  return (
    <g>
      <rect
        x={x - width / 2}
        y={y - height / 2}
        width={width}
        height={height}
        rx="9"
        fill="#0b1424"
        fillOpacity="0.92"
        stroke={TONE_COLOR[tone]}
        strokeWidth="1.6"
      />
      <text
        x={x}
        y={subtitle ? y - 1 : y + 4}
        textAnchor="middle"
        fontSize="13"
        fontWeight="700"
        fill="#f8fafc"
        fontFamily="inherit"
        pointerEvents="none"
      >
        {title}
      </text>
      {subtitle ? (
        <text
          x={x}
          y={y + 12}
          textAnchor="middle"
          fontSize="10.5"
          fontWeight="600"
          fill={TONE_COLOR[tone]}
          fontFamily="inherit"
          pointerEvents="none"
        >
          {subtitle}
        </text>
      ) : null}
    </g>
  );
}

function ShipGlyph({
  x,
  y,
  length,
  tone,
  status,
}: {
  x: number;
  y: number;
  length: number;
  tone: string;
  status: string;
}) {
  const l = length;
  const h = Math.max(24, l * 0.24);
  const bridgeWidth = clamp(l * 0.16, 22, 34);
  const bridgeX = x - l / 2 + 16;

  return (
    <g>
      <path
        d={`M ${x - l / 2 + 6} ${y + h * 0.64} q ${l * 0.2} 7 ${l * 0.4} 0`}
        stroke="#e0f2fe"
        strokeOpacity="0.4"
        strokeWidth="2"
        fill="none"
        strokeLinecap="round"
      />
      <path
        d={`M ${x - l / 2 - 26} ${y + h * 0.34} q 20 -6 40 0`}
        stroke="#e0f2fe"
        strokeOpacity="0.22"
        strokeWidth="2"
        fill="none"
        strokeLinecap="round"
      />
      {/* hull */}
      <path
        d={`M ${x - l / 2} ${y} L ${x - l / 2 + 8} ${y + h * 0.56} L ${x + l / 2 - 18} ${
          y + h * 0.56
        } L ${x + l / 2 + 4} ${y - 2} Z`}
        fill="#0f3f6b"
        stroke="#082742"
        strokeWidth="1.5"
      />
      <path
        d={`M ${x - l / 2 + 10} ${y + h * 0.4} L ${x + l / 2 - 20} ${y + h * 0.4}`}
        stroke="#e2e8f0"
        strokeOpacity="0.32"
        strokeWidth="2"
      />
      {/* deck */}
      <rect
        x={x - l / 2 + 8}
        y={y - 9}
        width={l - 26}
        height="8"
        rx="2"
        fill="#dbe5f0"
        stroke="#94a3b8"
        strokeWidth="1"
      />
      {/* bridge */}
      <rect
        x={bridgeX}
        y={y - 36}
        width={bridgeWidth}
        height="28"
        rx="2"
        fill="#f1f5f9"
        stroke="#cbd5e1"
      />
      <rect
        x={bridgeX + 4}
        y={y - 31}
        width={bridgeWidth - 8}
        height="7"
        rx="1"
        fill="#1e3a8a"
        fillOpacity="0.85"
      />
      <rect x={bridgeX + 5} y={y - 44} width="9" height="10" rx="1" fill={tone} />
      {/* deck containers */}
      <g>
        {[0, 1, 2, 3].map((index) => {
          const colors = CONTAINER_COLORS;
          const color = colors[(index * 3 + 2) % colors.length];
          return (
            <rect
              key={index}
              x={x - 34 + index * 25}
              y={y - 23}
              width="23"
              height="12"
              rx="1"
              fill={color}
              stroke="#0b1424"
              strokeOpacity="0.45"
            />
          );
        })}
        {[0, 1].map((index) => (
          <rect
            key={`top-${index}`}
            x={x - 20 + index * 25}
            y={y - 36}
            width="23"
            height="12"
            rx="1"
            fill={CONTAINER_COLORS[(index * 4 + 6) % CONTAINER_COLORS.length]}
            stroke="#0b1424"
            strokeOpacity="0.45"
          />
        ))}
      </g>
      {/* bow accent */}
      <path
        d={`M ${x + l / 2 - 20} ${y - 6} L ${x + l / 2 + 2} ${y - 2}`}
        stroke={tone}
        strokeWidth="3"
        strokeLinecap="round"
      >
        <title>{humanize(status)}</title>
      </path>
    </g>
  );
}

function CraneGlyph({ x, baseY, tone }: { x: number; baseY: number; tone: Tone }) {
  return (
    <g>
      <ellipse cx={x} cy={baseY + 2} rx="42" ry="6" fill="#0b1424" opacity="0.32" />
      <rect x={x - 32} y={baseY - 64} width="8" height="64" rx="2" fill="#d99e00" stroke="#8a6300" />
      <rect x={x + 24} y={baseY - 64} width="8" height="64" rx="2" fill="#d99e00" stroke="#8a6300" />
      <path
        d={`M ${x - 28} ${baseY - 58} L ${x + 28} ${baseY - 12} M ${x + 28} ${
          baseY - 58
        } L ${x - 28} ${baseY - 12}`}
        stroke="#8a6300"
        strokeWidth="2"
        opacity="0.7"
      />
      <rect
        x={x - 58}
        y={baseY - 76}
        width="96"
        height="9"
        rx="3"
        fill="#f5b301"
        stroke="#a16207"
      />
      <rect x={x - 48} y={baseY - 67} width="4" height="12" fill="#a16207" />
      <rect x={x - 20} y={baseY - 66} width="14" height="7" rx="1" fill="#0b1424" />
      <line
        x1={x - 13}
        y1={baseY - 59}
        x2={x - 13}
        y2={baseY - 24}
        stroke="#e2e8f0"
        strokeWidth="1.5"
      />
      <rect x={x - 18} y={baseY - 24} width="10" height="6" fill="#e2e8f0" />
      <rect x={x + 14} y={baseY - 34} width="16" height="12" rx="2" fill="#0b1424" />
      <circle cx={x - 10} cy={baseY - 80} r="5" fill={TONE_COLOR[tone]} stroke="#ffffff" strokeWidth="1.5" />
    </g>
  );
}

function TruckGlyph({ x, y, tone }: { x: number; y: number; tone: Tone }) {
  const color = TONE_COLOR[tone];
  return (
    <g>
      <ellipse cx={x} cy={y + 19} rx="30" ry="4" fill="#0b1424" opacity="0.35" />
      <rect x={x - 28} y={y - 6} width="38" height="18" rx="2" fill="#64748b" stroke="#334155" />
      <rect x={x - 24} y={y - 2} width="30" height="4" fill={color} opacity="0.9" />
      <rect x={x + 12} y={y - 12} width="18" height="24" rx="3" fill={color} stroke="#1e293b" />
      <rect x={x + 15} y={y - 8} width="10" height="6" rx="1" fill="#dbeafe" opacity="0.9" />
      <circle cx={x - 16} cy={y + 14} r="5" fill="#0b1424" stroke="#94a3b8" strokeWidth="1.5" />
      <circle cx={x + 4} cy={y + 14} r="5" fill="#0b1424" stroke="#94a3b8" strokeWidth="1.5" />
      <circle cx={x + 22} cy={y + 14} r="5" fill="#0b1424" stroke="#94a3b8" strokeWidth="1.5" />
    </g>
  );
}

function WarehouseGlyph({
  x,
  y,
  width,
  height,
  name,
  utilization,
  tone,
  active,
}: {
  x: number;
  y: number;
  width: number;
  height: number;
  name: string;
  utilization: number;
  tone: Tone;
  active: boolean;
}) {
  const depth = 18;
  return (
    <g>
      <ellipse
        cx={x + width / 2}
        cy={y + height + 8}
        rx={width * 0.55}
        ry="9"
        fill="#0b1424"
        opacity="0.3"
      />
      <path
        d={`M ${x} ${y} L ${x + depth} ${y - depth} L ${x + width + depth} ${
          y - depth
        } L ${x + width} ${y} Z`}
        fill="#41628a"
        stroke="#2f4a6b"
      />
      <rect
        x={x}
        y={y}
        width={width}
        height={height}
        rx="4"
        fill="url(#ps-warehouse-wall)"
        stroke={active ? "#38bdf8" : "#7f8fa4"}
        strokeWidth={active ? 3 : 1.5}
      />
      <rect x={x} y={y} width={width} height="6" fill="#94a3b8" opacity="0.55" />
      {[0.24, 0.5, 0.76].map((position) => (
        <rect
          key={position}
          x={x + width * position - 13}
          y={y + height - 22}
          width="26"
          height="20"
          rx="2"
          fill="#8fa3b8"
          opacity="0.5"
          stroke="#6b7f93"
        />
      ))}
      <StatusPill
        x={x + width / 2}
        y={y + height / 2 - 3}
        width={width - 30}
        title={truncate(name, 20)}
        subtitle={`${Math.round(utilization)}% utilised`}
        tone={tone}
      />
    </g>
  );
}

function ContainerBlock({
  x,
  y,
  color,
  title,
}: {
  x: number;
  y: number;
  color: string;
  title: string;
}) {
  return (
    <g>
      <title>{title}</title>
      <rect
        x={x}
        y={y}
        width={YARD_BLOCK_W}
        height={YARD_BLOCK_H}
        rx="2"
        fill={color}
        stroke="#0b1424"
        strokeOpacity="0.55"
      />
      <rect x={x} y={y} width={YARD_BLOCK_W} height="5" rx="2" fill="#ffffff" opacity="0.28" />
      <line
        x1={x + 8.5}
        y1={y + 5}
        x2={x + 8.5}
        y2={y + YARD_BLOCK_H - 1}
        stroke="#0b1424"
        strokeOpacity="0.2"
      />
      <line
        x1={x + 17.5}
        y1={y + 5}
        x2={x + 17.5}
        y2={y + YARD_BLOCK_H - 1}
        stroke="#0b1424"
        strokeOpacity="0.2"
      />
    </g>
  );
}

/* ------------------------------------------------------------------ */
/* Scene                                                               */
/* ------------------------------------------------------------------ */

export function PortScene({
  twin,
  highlight,
  onSelect,
}: {
  twin: TwinState;
  highlight: MapHighlight | null;
  onSelect: (kind: MapHighlight["kind"], id: number) => void;
}) {
  const [layers, setLayers] = useState<Record<MapLayer, boolean>>({
    ships: true,
    docks: true,
    cranes: true,
    vehicles: true,
    warehouses: true,
    alerts: true,
  });

  const openAlerts = useMemo(
    () => twin.alerts.filter((alert) => alert.status !== "RESOLVED"),
    [twin.alerts],
  );

  const bays = useMemo<DockBay[]>(() => {
    const count = twin.docks.length;
    if (count === 0) return [];
    const width = Math.min(300, (1136 - DOCK_GAP * (count - 1)) / count);
    const total = width * count + DOCK_GAP * (count - 1);
    const start = (SCENE_WIDTH - total) / 2;
    return twin.docks.map((dock, index) => {
      const x = start + index * (width + DOCK_GAP);
      return {
        dock,
        x,
        y: DOCK_Y,
        width,
        height: DOCK_HEIGHT,
        cx: x + width / 2,
      };
    });
  }, [twin.docks]);

  const dockShips = useMemo<DockShipPosition[]>(() => {
    const positions: DockShipPosition[] = [];
    for (const bay of bays) {
      const current = bay.dock.current_ship;
      if (!current) continue;
      positions.push({
        shipId: current.ship_id,
        x: bay.cx,
        y: bay.y + bay.height * 0.6,
      });
    }
    return positions;
  }, [bays]);

  const waitingShips = useMemo<PlacedShip[]>(() => {
    const waiting = twin.ships
      .filter((ship) => ship.status === "WAITING" || ship.status === "EXPECTED")
      .slice(0, 3);
    return waiting.map((ship, index) => ({
      ship,
      x: 600 - ((waiting.length - 1) * 200) / 2 + index * 200,
      y: 118,
    }));
  }, [twin.ships]);

  const cranes = useMemo<PlacedCrane[]>(() => {
    if (bays.length === 0) return [];
    const usedPerBay = new Map<number, number>();
    return twin.cranes.map((crane, index) => {
      let bayIndex = crane.dock_id
        ? bays.findIndex((bay) => bay.dock.dock_id === crane.dock_id)
        : -1;
      if (bayIndex < 0) bayIndex = index % bays.length;
      const used = usedPerBay.get(bayIndex) ?? 0;
      usedPerBay.set(bayIndex, used + 1);
      const bay = bays[bayIndex];
      return {
        crane,
        x: Math.min(bay.x + 54 + used * 82, bay.x + bay.width - 34),
        y: bay.y + bay.height - 10,
      };
    });
  }, [bays, twin.cranes]);

  const trucks = useMemo<PlacedVehicle[]>(() => {
    const shown = twin.vehicles.slice(0, 8);
    const count = shown.length;
    return shown.map((vehicle, index) => ({
      vehicle,
      x: count === 1 ? 600 : 240 + (index * 720) / Math.max(count - 1, 1),
      y: ROAD_Y,
    }));
  }, [twin.vehicles]);

  const warehouses = useMemo<PlacedWarehouse[]>(() => {
    const shown = twin.warehouses.slice(0, 3);
    const count = shown.length;
    if (count === 0) return [];
    const gap = 26;
    const width = Math.min(300, (716 - gap * (count - 1)) / count);
    return shown.map((warehouse, index) => ({
      warehouse,
      x: 44 + index * (width + gap),
      y: 540,
      width,
      height: 64,
    }));
  }, [twin.warehouses]);

  const yardBlocks = useMemo(() => {
    const shown = twin.containers.slice(0, 54);
    if (shown.length === 0) return [];
    const rows = clamp(Math.ceil(shown.length / 18), 1, YARD_ROWS);
    const perRow = Math.ceil(shown.length / rows);
    const blocks: Array<{ container: Container; x: number; y: number }> = [];
    for (let row = 0; row < rows; row += 1) {
      const rowItems = shown.slice(row * perRow, (row + 1) * perRow);
      const rowWidth = rowItems.length * YARD_STEP - (YARD_STEP - YARD_BLOCK_W);
      const startX = (SCENE_WIDTH - rowWidth) / 2;
      rowItems.forEach((container, column) => {
        blocks.push({
          container,
          x: startX + column * YARD_STEP,
          y: YARD_ROW_Y[row],
        });
      });
    }
    return blocks;
  }, [twin.containers]);

  const alertRings = useMemo(() => {
    const rings: Array<{ key: string; x: number; y: number; color: string; message: string }> = [];
    for (const alert of openAlerts) {
      if (rings.length >= 10) break;
      const color = alert.severity === "CRITICAL" ? "#ef4444" : "#f59e0b";
      if (alert.equipment_id) {
        const crane = cranes.find((item) => item.crane.equipment_id === alert.equipment_id);
        if (crane) {
          rings.push({ key: `alert-${alert.alert_id}`, x: crane.x - 10, y: crane.y - 80, color, message: alert.message });
          continue;
        }
        const truck = trucks.find((item) => item.vehicle.equipment_id === alert.equipment_id);
        if (truck) {
          rings.push({ key: `alert-${alert.alert_id}`, x: truck.x, y: truck.y, color, message: alert.message });
          continue;
        }
      }
      if (alert.ship_id) {
        const waiting = waitingShips.find((item) => item.ship.ship_id === alert.ship_id);
        if (waiting) {
          rings.push({ key: `alert-${alert.alert_id}`, x: waiting.x, y: waiting.y - 14, color, message: alert.message });
          continue;
        }
        const docked = dockShips.find((item) => item.shipId === alert.ship_id);
        if (docked) {
          rings.push({ key: `alert-${alert.alert_id}`, x: docked.x, y: docked.y - 12, color, message: alert.message });
        }
      }
    }
    return rings;
  }, [openAlerts, cranes, trucks, waitingShips, dockShips]);

  const toggle = (layer: MapLayer) =>
    setLayers((previous) => ({ ...previous, [layer]: !previous[layer] }));

  const isSelected = (kind: MapHighlight["kind"], id: number) =>
    highlight?.kind === kind && highlight.id === id;

  const targetBay =
    bays.find((bay) => !bay.dock.current_ship) ??
    bays.find((bay) => bay.dock.status === "AVAILABLE");
  const leadShip = waitingShips[0];

  return (
    <div className="flex h-full flex-col">
      <style>{`
        .ps-scene-hit { cursor: pointer; transition: filter 140ms ease; }
        .ps-scene-hit:hover { filter: brightness(1.1); }
        .ps-scene-hit:focus { outline: none; }
        .ps-scene-hit:focus-visible { filter: brightness(1.18) drop-shadow(0 0 4px rgba(56,189,248,0.9)); }
        .ps-scene-route { animation: ps-scene-dash 1.5s linear infinite; }
        .ps-scene-bob { animation: ps-scene-bob 5s ease-in-out infinite; }
        @keyframes ps-scene-dash { to { stroke-dashoffset: -34; } }
        @keyframes ps-scene-bob { 0%,100% { transform: translateY(0); } 50% { transform: translateY(-3px); } }
        @media (prefers-reduced-motion: reduce) {
          .ps-scene-route, .ps-scene-bob { animation: none; }
        }
      `}</style>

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
          2D schematic · positions are illustrative
        </span>
      </div>

      <div className="relative min-h-[420px] flex-1 overflow-hidden bg-[#0b1424]">
        <svg
          viewBox={`0 0 ${SCENE_WIDTH} ${SCENE_HEIGHT}`}
          className="h-full w-full"
          role="img"
          aria-label="2D digital twin of the port showing docks, ships, cranes, container yard, warehouses and dispatch"
          preserveAspectRatio="xMidYMid meet"
        >
          <defs>
            <linearGradient id="ps-sea" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#135d9c" />
              <stop offset="55%" stopColor="#0e4f88" />
              <stop offset="100%" stopColor="#0a3d6b" />
            </linearGradient>
            <linearGradient id="ps-quay" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#5b6572" />
              <stop offset="100%" stopColor="#454d59" />
            </linearGradient>
            <linearGradient id="ps-bay" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#626c7a" />
              <stop offset="100%" stopColor="#4a525e" />
            </linearGradient>
            <linearGradient id="ps-water" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#12578a" />
              <stop offset="100%" stopColor="#0a3357" />
            </linearGradient>
            <linearGradient id="ps-warehouse-wall" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#e2e9f1" />
              <stop offset="100%" stopColor="#b9c6d4" />
            </linearGradient>
            <pattern
              id="ps-free-berth"
              width="12"
              height="12"
              patternUnits="userSpaceOnUse"
              patternTransform="rotate(35)"
            >
              <rect width="12" height="12" fill="#163a26" />
              <line
                x1="0"
                y1="0"
                x2="0"
                y2="12"
                stroke="#22c55e"
                strokeOpacity="0.22"
                strokeWidth="3"
              />
            </pattern>
            <marker
              id="ps-arrow"
              viewBox="0 0 10 10"
              refX="8"
              refY="5"
              markerWidth="7"
              markerHeight="7"
              orient="auto-start-reverse"
            >
              <path d="M 0 0 L 10 5 L 0 10 z" fill="#e2e8f0" />
            </marker>
          </defs>

          {/* Sea */}
          <rect x="0" y="0" width={SCENE_WIDTH} height="196" fill="url(#ps-sea)" />
          <g stroke="#bfdbfe" strokeOpacity="0.14" strokeWidth="2" fill="none" strokeLinecap="round">
            <path d="M 40 44 q 16 -7 32 0 t 32 0 t 32 0" />
            <path d="M 210 92 q 16 -7 32 0 t 32 0" />
            <path d="M 960 52 q 16 -7 32 0 t 32 0 t 32 0" />
            <path d="M 860 128 q 16 -7 32 0 t 32 0" />
            <path d="M 120 152 q 16 -7 32 0 t 32 0 t 32 0" />
            <path d="M 520 172 q 16 -7 32 0 t 32 0" />
            <path d="M 760 26 q 16 -7 32 0 t 32 0" />
          </g>
          <rect x="0" y="188" width={SCENE_WIDTH} height="8" fill="#0a2f52" />
          <rect x="0" y="194" width={SCENE_WIDTH} height="4" fill="#94a3b8" opacity="0.35" />

          {/* Quay, yard, road and ground bands */}
          <rect x="0" y="196" width={SCENE_WIDTH} height="124" fill="url(#ps-quay)" />
          <g stroke="#8091a5" strokeOpacity="0.18" strokeWidth="1">
            <line x1="0" y1="214" x2={SCENE_WIDTH} y2="214" />
            <line x1="0" y1="300" x2={SCENE_WIDTH} y2="300" />
          </g>
          <rect x="0" y="320" width={SCENE_WIDTH} height="136" fill="#242a32" />
          <g stroke="#3b4552" strokeOpacity="0.55" strokeWidth="1">
            <line x1="0" y1="336" x2={SCENE_WIDTH} y2="336" strokeDasharray="6 8" />
            <line x1="0" y1="452" x2={SCENE_WIDTH} y2="452" strokeDasharray="6 8" />
          </g>
          <rect x="0" y="456" width={SCENE_WIDTH} height="56" fill="#262b32" />
          <line x1="0" y1="456" x2={SCENE_WIDTH} y2="456" stroke="#94a3b8" strokeOpacity="0.4" strokeWidth="2" />
          <line
            x1="0"
            y1="484"
            x2={SCENE_WIDTH}
            y2="484"
            stroke="#e2e8f0"
            strokeOpacity="0.45"
            strokeWidth="2"
            strokeDasharray="18 14"
          />
          <line x1="0" y1="511" x2={SCENE_WIDTH} y2="511" stroke="#94a3b8" strokeOpacity="0.4" strokeWidth="2" />
          <rect x="0" y="512" width={SCENE_WIDTH} height="108" fill="#414a56" />
          <rect x="0" y="512" width={SCENE_WIDTH} height="6" fill="#64748b" opacity="0.6" />

          {/* Container yard */}
          <text
            x="142"
            y={YARD_LABEL_Y}
            fontSize="10.5"
            fontWeight="700"
            letterSpacing="1.4"
            fill="#94a3b8"
            fontFamily="inherit"
          >
            CONTAINER YARD · {twin.containers.length} TRACKED
          </text>
          <g stroke="#3b4552" strokeOpacity="0.4" strokeWidth="1">
            {YARD_ROW_Y.map((rowY) => (
              <line
                key={`row-line-${rowY}`}
                x1="120"
                y1={rowY + YARD_BLOCK_H + 4}
                x2={SCENE_WIDTH - 120}
                y2={rowY + YARD_BLOCK_H + 4}
                strokeDasharray="2 10"
              />
            ))}
            {Array.from({ length: 16 }).map((_, index) => (
              <line
                key={`bay-line-${index}`}
                x1={140 + index * 60}
                y1="342"
                x2={140 + index * 60}
                y2="448"
                strokeOpacity="0.16"
              />
            ))}
          </g>
          <g>
            {yardBlocks.map(({ container, x, y }) => (
              <ContainerBlock
                key={`container-${container.container_id}`}
                x={x}
                y={y}
                color={containerColor(container)}
                title={`${container.container_number} · ${humanize(container.status)}`}
              />
            ))}
          </g>
          {twin.containers.length === 0 ? (
            <text
              x={SCENE_WIDTH / 2}
              y="396"
              textAnchor="middle"
              fontSize="12"
              fontWeight="600"
              fill="#64748b"
              fontFamily="inherit"
            >
              No containers tracked in the yard
            </text>
          ) : null}
          {twin.containers.length > 54 ? (
            <text
              x={SCENE_WIDTH - 150}
              y={YARD_LABEL_Y}
              fontSize="10.5"
              fontWeight="600"
              fill="#94a3b8"
              textAnchor="end"
              fontFamily="inherit"
            >
              +{twin.containers.length - 54} more
            </text>
          ) : null}

          {/* Road vehicles */}
          {layers.vehicles
            ? trucks.map(({ vehicle, x, y }) => (
                <Selectable
                  key={`vehicle-${vehicle.equipment_id}`}
                  active={isSelected("vehicle", vehicle.equipment_id)}
                  label={`${vehicle.equipment_name}, ${humanize(vehicle.status)}`}
                  onSelect={() => onSelect("vehicle", vehicle.equipment_id)}
                >
                  <title>
                    {vehicle.vehicle_number} · {humanize(vehicle.status)} · fuel{" "}
                    {Math.round(vehicle.fuel_level_percent)}%
                  </title>
                  {isSelected("vehicle", vehicle.equipment_id) ? (
                    <ellipse cx={x} cy={y + 2} rx="38" ry="24" fill="#38bdf8" opacity="0.18" />
                  ) : null}
                  <TruckGlyph x={x} y={y} tone={equipmentTone(vehicle.status)} />
                </Selectable>
              ))
            : null}

          {/* Warehouses */}
          {layers.warehouses
            ? warehouses.map(({ warehouse, x, y, width, height }) => (
                <Selectable
                  key={`warehouse-${warehouse.warehouse_id}`}
                  active={isSelected("warehouse", warehouse.warehouse_id)}
                  label={`${warehouse.warehouse_name}, ${Math.round(warehouse.utilization_percent)}% utilised`}
                  onSelect={() => onSelect("warehouse", warehouse.warehouse_id)}
                >
                  <WarehouseGlyph
                    x={x}
                    y={y}
                    width={width}
                    height={height}
                    name={warehouse.warehouse_name}
                    utilization={warehouse.utilization_percent}
                    tone={warehouseTone(warehouse.utilization_percent)}
                    active={isSelected("warehouse", warehouse.warehouse_id)}
                  />
                </Selectable>
              ))
            : null}

          {/* Rail / road dispatch */}
          <g>
            <rect x="800" y="530" width="364" height="82" rx="8" fill="#333b47" stroke="#4b5563" />
            {Array.from({ length: 11 }).map((_, index) => (
              <rect
                key={`sleeper-${index}`}
                x={812 + index * 32}
                y={574}
                width="24"
                height="6"
                rx="1"
                fill="#232932"
              />
            ))}
            <line x1="804" y1="580" x2="1160" y2="580" stroke="#cbd5e1" strokeWidth="2.5" />
            <line x1="804" y1="600" x2="1160" y2="600" stroke="#cbd5e1" strokeWidth="2.5" />
            <g>
              <rect x="838" y="560" width="76" height="26" rx="4" fill="#1d4ed8" stroke="#1e3a8a" />
              <rect x="846" y="565" width="30" height="10" rx="2" fill="#dbeafe" opacity="0.9" />
              <rect x="880" y="563" width="10" height="18" rx="1" fill="#93c5fd" opacity="0.6" />
              {[0, 1].map((index) => (
                <g key={`car-${index}`}>
                  <rect x={922 + index * 78} y="564" width="72" height="22" rx="3" fill="#334155" stroke="#1e293b" />
                  {[0, 1, 2].map((slot) => (
                    <rect
                      key={slot}
                      x={926 + index * 78 + slot * 23}
                      y="566"
                      width="21"
                      height="18"
                      rx="1"
                      fill={CONTAINER_COLORS[(index * 3 + slot) % CONTAINER_COLORS.length]}
                      stroke="#0b1424"
                      strokeOpacity="0.4"
                    />
                  ))}
                </g>
              ))}
              {[0, 1, 2].map((index) => (
                <circle
                  key={`wheel-${index}`}
                  cx={856 + index * 40}
                  cy={588}
                  r="4"
                  fill="#0b1424"
                  stroke="#94a3b8"
                  strokeWidth="1.2"
                />
              ))}
            </g>
            <StatusPill
              x={982}
              y={548}
              width={268}
              title="Rail / Road dispatch"
              subtitle={`${twin.active_dispatches.length} active dispatch${
                twin.active_dispatches.length === 1 ? "" : "es"
              }`}
              tone={twin.active_dispatches.some((dispatch) => dispatch.is_delayed) ? "delayed" : "free"}
            />
          </g>

          {/* Docks */}
          {bays.length === 0 ? (
            <g>
              <rect x="140" y={DOCK_Y} width="920" height={DOCK_HEIGHT} rx="10" fill="url(#ps-bay)" stroke="#6b7280" />
              <text
                x={SCENE_WIDTH / 2}
                y={DOCK_Y + DOCK_HEIGHT / 2 + 5}
                textAnchor="middle"
                fontSize="16"
                fontWeight="600"
                fill="#cbd5e1"
                fontFamily="inherit"
              >
                No docks configured
              </text>
            </g>
          ) : null}

          {layers.docks
            ? bays.map((bay) => {
                const ship = bay.dock.current_ship
                  ? twin.ships.find((item) => item.ship_id === bay.dock.current_ship?.ship_id) ?? null
                  : null;
                const state = dockState(bay.dock, ship);
                const active = isSelected("dock", bay.dock.dock_id);
                return (
                  <Selectable
                    key={`dock-${bay.dock.dock_id}`}
                    active={active}
                    label={`${bay.dock.dock_name}, ${state.label}`}
                    onSelect={() => onSelect("dock", bay.dock.dock_id)}
                  >
                    <rect
                      x={bay.x}
                      y={bay.y}
                      width={bay.width}
                      height={bay.height}
                      rx="10"
                      fill="url(#ps-bay)"
                      stroke={active ? "#38bdf8" : "#6b7280"}
                      strokeWidth={active ? 3 : 1.5}
                    />
                    <rect
                      x={bay.x + 8}
                      y={bay.y + 8}
                      width={bay.width - 16}
                      height={bay.height - 16}
                      rx="6"
                      fill={
                        state.tone === "free"
                          ? "url(#ps-free-berth)"
                          : state.tone === "delayed"
                            ? "#3b1d1d"
                            : state.tone === "working" && !ship
                              ? "#3f2d12"
                              : "url(#ps-water)"
                      }
                      stroke={TONE_COLOR[state.tone]}
                      strokeWidth="1.5"
                      strokeDasharray={state.tone === "free" ? "6 5" : undefined}
                      strokeOpacity={state.tone === "free" ? 0.8 : 0.5}
                    />
                    {ship ? (
                      <g className="ps-scene-bob">
                        <ShipGlyph
                          x={bay.cx - 6}
                          y={bay.y + bay.height * 0.52}
                          length={clamp(bay.width * 0.62, 130, 190)}
                          tone={TONE_COLOR[shipTone(ship.status)]}
                          status={ship.status}
                        />
                      </g>
                    ) : null}
                  </Selectable>
                );
              })
            : null}

          {/* Cranes */}
          {layers.cranes
            ? cranes.map(({ crane, x, y }) => {
                const active = isSelected("crane", crane.equipment_id);
                return (
                  <Selectable
                    key={`crane-${crane.equipment_id}`}
                    active={active}
                    label={`${crane.equipment_name}, ${humanize(crane.status)}`}
                    onSelect={() => onSelect("crane", crane.equipment_id)}
                  >
                    <title>
                      {crane.equipment_code} · {humanize(crane.status)} · health {crane.health_score}%
                    </title>
                    {active ? (
                      <rect x={x - 56} y={y - 86} width="100" height="96" rx="8" fill="#38bdf8" opacity="0.16" />
                    ) : null}
                    <CraneGlyph x={x} baseY={y} tone={equipmentTone(crane.status)} />
                  </Selectable>
                );
              })
            : null}

          {/* Waiting ships in the harbour */}
          {layers.ships
            ? waitingShips.map(({ ship, x, y }) => {
                const active = isSelected("ship", ship.ship_id);
                const width = clamp(ship.ship_name.length * 6.6 + 30, 130, 200);
                return (
                  <Selectable
                    key={`waiting-ship-${ship.ship_id}`}
                    active={active}
                    label={`${ship.ship_name}, ${humanize(ship.status)} in anchorage`}
                    onSelect={() => onSelect("ship", ship.ship_id)}
                  >
                    <title>
                      {ship.ship_name} · {humanize(ship.status)} · IMO {ship.imo_number}
                    </title>
                    <g className="ps-scene-bob">
                      {active ? (
                        <ellipse cx={x} cy={y + 4} rx="112" ry="42" fill="#38bdf8" opacity="0.18" />
                      ) : null}
                      <ShipGlyph
                        x={x}
                        y={y}
                        length={178}
                        tone={TONE_COLOR[shipTone(ship.status)]}
                        status={ship.status}
                      />
                    </g>
                    <StatusPill
                      x={x}
                      y={y - 78}
                      width={width}
                      title={truncate(ship.ship_name, 22)}
                      subtitle="Waiting ship"
                      tone="working"
                    />
                  </Selectable>
                );
              })
            : null}

          {/* Dashed route from the waiting ship to a free berth */}
          {layers.ships && layers.docks && leadShip && targetBay ? (
            <path
              d={`M ${leadShip.x + 84} ${leadShip.y - 26} Q ${(leadShip.x + 84 + targetBay.cx) / 2} ${
                Math.min(leadShip.y, targetBay.y) - 74
              } ${targetBay.cx} ${targetBay.y + 4}`}
              fill="none"
              stroke="#e2e8f0"
              strokeWidth="2.2"
              strokeDasharray="9 7"
              strokeLinecap="round"
              markerEnd="url(#ps-arrow)"
              className="ps-scene-route"
              opacity="0.85"
            />
          ) : null}

          {/* Dock labels */}
          {layers.docks
            ? bays.map((bay) => {
                const ship = bay.dock.current_ship
                  ? twin.ships.find((item) => item.ship_id === bay.dock.current_ship?.ship_id) ?? null
                  : null;
                const state = dockState(bay.dock, ship);
                const width = clamp(bay.dock.dock_name.length * 8.6 + 62, 148, bay.width - 16);
                return (
                  <g key={`dock-label-${bay.dock.dock_id}`} pointerEvents="none">
                    <StatusPill
                      x={bay.cx}
                      y={bay.y - 30}
                      width={width}
                      title={truncate(bay.dock.dock_name, 22)}
                      subtitle={`(${state.label})`}
                      tone={state.tone}
                    />
                  </g>
                );
              })
            : null}

          {/* Open alert rings */}
          {layers.alerts
            ? alertRings.map((ring) => (
                <g key={ring.key}>
                  <circle
                    cx={ring.x}
                    cy={ring.y}
                    r="30"
                    fill="none"
                    stroke={ring.color}
                    strokeWidth="3"
                    className="ps-alert-ring"
                  >
                    <title>{ring.message}</title>
                  </circle>
                </g>
              ))
            : null}

          {openAlerts.length > 0 && layers.alerts ? (
            <g>
              <rect x="16" y="16" width="150" height="30" rx="8" fill="#0b1424" fillOpacity="0.85" stroke="#ef4444" strokeOpacity="0.7" />
              <circle cx="34" cy="31" r="5" fill="#ef4444" />
              <text x="46" y="35" fontSize="11" fontWeight="700" fill="#fecaca" fontFamily="inherit">
                {openAlerts.length} open alert{openAlerts.length === 1 ? "" : "s"}
              </text>
            </g>
          ) : null}
        </svg>

        <div className="pointer-events-none absolute right-3 top-3 rounded-xl border border-white/10 bg-navy-950/85 px-3 py-2 shadow-lg backdrop-blur">
          <p className="mb-1 text-[9px] font-bold uppercase tracking-wider text-slate-400">
            Legend
          </p>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[10px] font-semibold text-slate-200">
            {(
              [
                ["free", "Available"],
                ["working", "Working"],
                ["occupied", "Occupied"],
                ["delayed", "Delayed"],
              ] as Array<[Tone, string]>
            ).map(([tone, label]) => (
              <span key={tone} className="flex items-center gap-1.5">
                <span
                  className="h-2 w-2 rounded-full"
                  style={{ backgroundColor: TONE_COLOR[tone] }}
                  aria-hidden
                />
                {label}
              </span>
            ))}
          </div>
        </div>

        <div className="pointer-events-none absolute bottom-3 left-3 rounded-lg border border-white/10 bg-navy-950/80 px-2.5 py-1.5 text-[10px] text-slate-300">
          2D schematic · live twin data · not GPS positions
        </div>
      </div>
    </div>
  );
}
