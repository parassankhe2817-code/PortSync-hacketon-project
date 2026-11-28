import { create } from "zustand";
import type { ToastMessage, ToastVariant } from "@/types";

interface ToastInput {
  title: string;
  description?: string;
  variant?: ToastVariant;
}

interface UiState {
  sidebarCollapsed: boolean;
  mobileNavOpen: boolean;
  toasts: ToastMessage[];
  toggleSidebar: () => void;
  setSidebarCollapsed: (value: boolean) => void;
  setMobileNavOpen: (value: boolean) => void;
  pushToast: (input: ToastInput) => string;
  dismissToast: (id: string) => void;
}

function makeId(): string {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) {
    return crypto.randomUUID();
  }
  return `${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

export const useUiStore = create<UiState>((set, get) => ({
  sidebarCollapsed: false,
  mobileNavOpen: false,
  toasts: [],

  toggleSidebar() {
    set((state) => ({ sidebarCollapsed: !state.sidebarCollapsed }));
  },

  setSidebarCollapsed(value) {
    set({ sidebarCollapsed: value });
  },

  setMobileNavOpen(value) {
    set({ mobileNavOpen: value });
  },

  pushToast(input) {
    const id = makeId();
    const toast: ToastMessage = {
      id,
      title: input.title,
      description: input.description,
      variant: input.variant ?? "info",
    };
    set((state) => ({ toasts: [...state.toasts, toast].slice(-5) }));
    window.setTimeout(() => get().dismissToast(id), 6000);
    return id;
  },

  dismissToast(id) {
    set((state) => ({ toasts: state.toasts.filter((t) => t.id !== id) }));
  },
}));
