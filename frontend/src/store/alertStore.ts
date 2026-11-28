import { create } from "zustand";
import type { Alert, AlertSummary } from "@/types";

interface AlertState {
  openCount: number;
  criticalCount: number;
  recent: Alert[];
  setSummary: (summary: AlertSummary) => void;
  setRecent: (alerts: Alert[]) => void;
  upsert: (alert: Alert) => void;
  remove: (alertId: number) => void;
  reset: () => void;
}

export const useAlertStore = create<AlertState>((set) => ({
  openCount: 0,
  criticalCount: 0,
  recent: [],

  setSummary(summary) {
    set({
      openCount: summary.open,
      criticalCount: summary.critical_open,
    });
  },

  setRecent(alerts) {
    set({ recent: alerts.slice(0, 8) });
  },

  upsert(alert) {
    set((state) => {
      const existing = state.recent.find((a) => a.alert_id === alert.alert_id);
      const recent = existing
        ? state.recent.map((a) => (a.alert_id === alert.alert_id ? alert : a))
        : [alert, ...state.recent].slice(0, 8);

      const wasOpen = existing
        ? existing.status !== "RESOLVED"
        : false;
      const isOpen = alert.status !== "RESOLVED";
      let openCount = state.openCount;
      let criticalCount = state.criticalCount;
      if (!existing && isOpen) {
        openCount += 1;
        if (alert.severity === "CRITICAL") criticalCount += 1;
      } else if (existing && wasOpen && !isOpen) {
        openCount = Math.max(0, openCount - 1);
        if (existing.severity === "CRITICAL") {
          criticalCount = Math.max(0, criticalCount - 1);
        }
      }
      return { recent, openCount, criticalCount };
    });
  },

  remove(alertId) {
    set((state) => {
      const existing = state.recent.find((a) => a.alert_id === alertId);
      return {
        recent: state.recent.filter((a) => a.alert_id !== alertId),
        openCount:
          existing && existing.status !== "RESOLVED"
            ? Math.max(0, state.openCount - 1)
            : state.openCount,
        criticalCount:
          existing &&
          existing.status !== "RESOLVED" &&
          existing.severity === "CRITICAL"
            ? Math.max(0, state.criticalCount - 1)
            : state.criticalCount,
      };
    });
  },

  reset() {
    set({ openCount: 0, criticalCount: 0, recent: [] });
  },
}));
