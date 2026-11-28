import { create } from "zustand";
import { getTwinState } from "@/api/twin";
import type {
  Alert,
  ConnectionStatus,
  Container,
  Crane,
  DockWithOccupancy,
  PortSyncEvent,
  Ship,
  TwinState,
  Vehicle,
  Warehouse,
} from "@/types";
import { humanize } from "@/utils/format";
import { errorMessage } from "@/utils/errors";
import { useAlertStore } from "./alertStore";
import { useUiStore } from "./uiStore";

interface LiveState {
  twin: TwinState | null;
  loading: boolean;
  refreshing: boolean;
  error: string | null;
  lastUpdated: string | null;
  connection: ConnectionStatus;
  lastEvent: PortSyncEvent | null;
  revision: number;
  fetchTwin: () => Promise<void>;
  setConnection: (status: ConnectionStatus) => void;
  applyEvent: (event: PortSyncEvent) => void;
  reset: () => void;
}

let refreshTimer: number | undefined;

function scheduleRefresh(): void {
  if (refreshTimer) window.clearTimeout(refreshTimer);
  refreshTimer = window.setTimeout(() => {
    void useLiveStore.getState().fetchTwin();
  }, 600);
}

function asRecord(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  return value as Record<string, unknown>;
}

function idOf(record: Record<string, unknown>, key: string): number | null {
  const value = record[key];
  return typeof value === "number" ? value : null;
}

function upsertShip(list: Ship[], patch: Partial<Ship>): Ship[] {
  if (patch.ship_id === undefined) return list;
  const exists = list.some((item) => item.ship_id === patch.ship_id);
  if (!exists) return [...list, patch as Ship];
  return list.map((item) =>
    item.ship_id === patch.ship_id ? { ...item, ...patch } : item,
  );
}

function upsertDock(
  list: DockWithOccupancy[],
  patch: Partial<DockWithOccupancy>,
): DockWithOccupancy[] {
  if (patch.dock_id === undefined) return list;
  const exists = list.some((item) => item.dock_id === patch.dock_id);
  if (!exists) return [...list, patch as DockWithOccupancy];
  return list.map((item) =>
    item.dock_id === patch.dock_id ? { ...item, ...patch } : item,
  );
}

function upsertCrane(list: Crane[], patch: Partial<Crane>): Crane[] {
  if (patch.equipment_id === undefined) return list;
  return list.map((item) =>
    item.equipment_id === patch.equipment_id ? { ...item, ...patch } : item,
  );
}

function upsertVehicle(list: Vehicle[], patch: Partial<Vehicle>): Vehicle[] {
  if (patch.equipment_id === undefined) return list;
  return list.map((item) =>
    item.equipment_id === patch.equipment_id ? { ...item, ...patch } : item,
  );
}

function upsertContainer(list: Container[], patch: Partial<Container>): Container[] {
  if (patch.container_id === undefined) return list;
  const exists = list.some((item) => item.container_id === patch.container_id);
  if (!exists) return [...list, patch as Container];
  return list.map((item) =>
    item.container_id === patch.container_id ? { ...item, ...patch } : item,
  );
}

function upsertWarehouse(
  list: Warehouse[],
  patch: Partial<Warehouse>,
): Warehouse[] {
  if (patch.warehouse_id === undefined) return list;
  const exists = list.some((item) => item.warehouse_id === patch.warehouse_id);
  if (!exists) return [...list, patch as Warehouse];
  return list.map((item) =>
    item.warehouse_id === patch.warehouse_id ? { ...item, ...patch } : item,
  );
}

function upsertAlert(list: Alert[], patch: Partial<Alert>): Alert[] {
  if (patch.alert_id === undefined) return list;
  const exists = list.some((item) => item.alert_id === patch.alert_id);
  if (!exists) return [patch as Alert, ...list];
  return list.map((item) =>
    item.alert_id === patch.alert_id ? { ...item, ...patch } : item,
  );
}

export const useLiveStore = create<LiveState>((set, get) => ({
  twin: null,
  loading: false,
  refreshing: false,
  error: null,
  lastUpdated: null,
  connection: "offline",
  lastEvent: null,
  revision: 0,

  async fetchTwin() {
    const hasTwin = get().twin !== null;
    set(hasTwin ? { refreshing: true } : { loading: true, error: null });
    try {
      const twin = await getTwinState();
      set({
        twin,
        loading: false,
        refreshing: false,
        error: null,
        lastUpdated: twin.generated_at,
      });
    } catch (error) {
      set({
        loading: false,
        refreshing: false,
        error: errorMessage(error),
      });
    }
  },

  setConnection(status) {
    set({ connection: status });
  },

  applyEvent(event) {
    const timestamp = event.timestamp ?? new Date().toISOString();
    const record = asRecord(event.data);

    if (event.entity === "alert" && record) {
      const alertPatch = record as unknown as Partial<Alert>;
      if (event.event === "alert.created") {
        const alert = alertPatch as Alert;
        useAlertStore.getState().upsert(alert);
        const variant =
          alert.severity === "CRITICAL"
            ? "error"
            : alert.severity === "WARNING"
              ? "warning"
              : "info";
        useUiStore.getState().pushToast({
          title: `${humanize(alert.severity)} alert`,
          description: alert.message,
          variant,
        });
      } else if (event.event === "alert.resolved") {
        useAlertStore.getState().upsert(alertPatch as Alert);
      } else {
        useAlertStore.getState().upsert(alertPatch as Alert);
      }
    }

    if (event.event === "simulation.applied") {
      useUiStore.getState().pushToast({
        title: "Simulation applied",
        description:
          "The approved corrective action was applied to operational data.",
        variant: "success",
      });
    }

    set((state) => {
      const twin = state.twin;
      const base = {
        lastEvent: event,
        lastUpdated: timestamp,
        revision: state.revision + 1,
      };
      if (!twin || !record) {
        return base;
      }

      let ships = twin.ships;
      let docks = twin.docks;
      let cranes = twin.cranes;
      let vehicles = twin.vehicles;
      let containers = twin.containers;
      let warehouses = twin.warehouses;
      let alerts = twin.alerts;
      const eventId = event.id;

      switch (event.entity) {
        case "ship": {
          if (event.event.endsWith("deleted")) {
            ships = ships.filter((ship) => ship.ship_id !== eventId);
          } else {
            ships = upsertShip(ships, record as unknown as Partial<Ship>);
          }
          break;
        }
        case "dock": {
          if (event.event.endsWith("deleted")) {
            docks = docks.filter((dock) => dock.dock_id !== eventId);
          } else {
            docks = upsertDock(
              docks,
              record as unknown as Partial<DockWithOccupancy>,
            );
          }
          break;
        }
        case "equipment": {
          const patch = record as unknown as Partial<Crane & Vehicle>;
          if (event.event.endsWith("deleted")) {
            const equipmentId = idOf(record, "equipment_id");
            cranes = cranes.filter((c) => c.equipment_id !== equipmentId);
            vehicles = vehicles.filter((v) => v.equipment_id !== equipmentId);
          } else {
            cranes = upsertCrane(cranes, patch);
            vehicles = upsertVehicle(vehicles, patch);
          }
          break;
        }
        case "container": {
          if (event.event.endsWith("deleted")) {
            containers = containers.filter((c) => c.container_id !== eventId);
          } else {
            containers = upsertContainer(
              containers,
              record as unknown as Partial<Container>,
            );
          }
          break;
        }
        case "warehouse": {
          if (event.event.endsWith("deleted")) {
            warehouses = warehouses.filter((w) => w.warehouse_id !== eventId);
          } else {
            warehouses = upsertWarehouse(
              warehouses,
              record as unknown as Partial<Warehouse>,
            );
          }
          break;
        }
        case "alert": {
          if (event.event === "alert.resolved") {
            alerts = alerts.map((a) =>
              a.alert_id === eventId ? { ...a, status: "RESOLVED" } : a,
            );
          } else {
            alerts = upsertAlert(alerts, record as unknown as Partial<Alert>);
          }
          break;
        }
        default:
          break;
      }

      return {
        ...base,
        twin: {
          ...twin,
          ships,
          docks,
          cranes,
          vehicles,
          containers,
          warehouses,
          alerts,
          counts: {
            ...twin.counts,
            ships: ships.length,
            docks: docks.length,
            cranes: cranes.length,
            vehicles: vehicles.length,
            containers: containers.length,
            warehouses: warehouses.length,
            open_alerts: alerts.filter((a) => a.status !== "RESOLVED").length,
          },
        },
      };
    });

    // Computed fields (progress, dock occupancy, availability) are refreshed
    // from the authoritative twin endpoint after a burst of events.
    scheduleRefresh();
  },

  reset() {
    if (refreshTimer) window.clearTimeout(refreshTimer);
    set({
      twin: null,
      loading: false,
      refreshing: false,
      error: null,
      lastUpdated: null,
      connection: "offline",
      lastEvent: null,
      revision: 0,
    });
  },
}));
