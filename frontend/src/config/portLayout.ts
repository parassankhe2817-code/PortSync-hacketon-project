/**
 * Illustrative port layout for the Leaflet CRS.Simple digital twin.
 *
 * The backend has no latitude/longitude fields. These are hand-placed positions
 * on a simple 100 x 180 canvas and are NOT GPS data. Unknown resources are
 * placed in the clearly marked "Unmapped resources" zone.
 */

export type MapPoint = [number, number];
export type MapBounds = [MapPoint, MapPoint];

export interface RectLayout {
  center: MapPoint;
  size: [number, number];
}

export const MAP_BOUNDS: MapBounds = [
  [0, 0],
  [100, 180],
];

export const MAP_CENTER: MapPoint = [50, 90];

export interface ZoneLayout {
  id: string;
  label: string;
  bounds: MapBounds;
  color: string;
}

export const ZONES: ZoneLayout[] = [
  {
    id: "water",
    label: "Harbour water / anchorage",
    bounds: [
      [78, 6],
      [98, 174],
    ],
    color: "#0e7490",
  },
  {
    id: "apron",
    label: "Quay apron",
    bounds: [
      [58, 10],
      [76, 172],
    ],
    color: "#334155",
  },
  {
    id: "yard",
    label: "Container yard",
    bounds: [
      [18, 10],
      [56, 132],
    ],
    color: "#1e293b",
  },
  {
    id: "vehicle-yard",
    label: "Vehicle yard",
    bounds: [
      [58, 138],
      [76, 174],
    ],
    color: "#1f2937",
  },
  {
    id: "gate",
    label: "Gate / road dispatch",
    bounds: [
      [6, 142],
      [18, 176],
    ],
    color: "#164e63",
  },
  {
    id: "unmapped",
    label: "Unmapped resources",
    bounds: [
      [4, 4],
      [16, 40],
    ],
    color: "#7c2d12",
  },
];

export const DOCK_LAYOUT: Record<number, RectLayout> = {
  1: { center: [68, 40], size: [10, 34] },
  2: { center: [68, 88], size: [10, 34] },
  3: { center: [68, 136], size: [10, 34] },
};

export const WAREHOUSE_LAYOUT: Record<number, RectLayout> = {
  1: { center: [40, 40], size: [18, 36] },
  2: { center: [40, 92], size: [18, 36] },
  3: { center: [40, 144], size: [18, 36] },
};

export const EQUIPMENT_LAYOUT: Record<number, MapPoint> = {
  1: [60, 40],
  2: [60, 88],
  3: [70, 148],
  4: [70, 158],
  5: [60, 136],
  6: [70, 166],
};

export const ANCHORAGE_SLOTS: MapPoint[] = [
  [88, 22],
  [88, 46],
  [88, 70],
  [88, 94],
  [88, 118],
  [88, 142],
  [88, 166],
];

export const UNMAPPED_SLOTS: MapPoint[] = [
  [8, 8],
  [8, 14],
  [8, 20],
  [8, 26],
  [8, 32],
  [12, 8],
  [12, 14],
  [12, 20],
  [12, 26],
  [12, 32],
];

export function rectBounds(layout: RectLayout): MapBounds {
  const [y, x] = layout.center;
  const [height, width] = layout.size;
  return [
    [y - height / 2, x - width / 2],
    [y + height / 2, x + width / 2],
  ];
}

export function dockLayout(dockId: number): RectLayout | null {
  return DOCK_LAYOUT[dockId] ?? null;
}

export function warehouseLayout(warehouseId: number): RectLayout | null {
  return WAREHOUSE_LAYOUT[warehouseId] ?? null;
}

export function equipmentPosition(equipmentId: number): MapPoint | null {
  return EQUIPMENT_LAYOUT[equipmentId] ?? null;
}

export function anchoragePosition(index: number): MapPoint {
  return ANCHORAGE_SLOTS[index % ANCHORAGE_SLOTS.length];
}

export function unmappedPosition(index: number): MapPoint {
  return UNMAPPED_SLOTS[index % UNMAPPED_SLOTS.length];
}

export function shipPositionAtDock(dockId: number): MapPoint | null {
  const layout = dockLayout(dockId);
  if (!layout) return null;
  return [layout.center[0] - 7, layout.center[1]];
}

/** CSS colour for a dock status, used by the map rectangle. */
export function dockColor(status: string): string {
  switch (status) {
    case "AVAILABLE":
      return "#10b981";
    case "OCCUPIED":
      return "#0ea5e9";
    case "MAINTENANCE":
      return "#f59e0b";
    default:
      return "#64748b";
  }
}

/** CSS colour for equipment status, used by map markers. */
export function equipmentColor(status: string): string {
  switch (status) {
    case "AVAILABLE":
      return "#10b981";
    case "BUSY":
      return "#0ea5e9";
    case "MAINTENANCE":
      return "#f59e0b";
    default:
      return "#ef4444";
  }
}

/** CSS colour for warehouse utilisation. */
export function warehouseColor(utilization: number): string {
  if (utilization >= 90) return "#ef4444";
  if (utilization >= 70) return "#f59e0b";
  return "#10b981";
}
