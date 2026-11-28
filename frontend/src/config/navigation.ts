import {
  Anchor,
  Bell,
  ClipboardList,
  Construction,
  Container,
  FlaskConical,
  Forklift,
  LayoutDashboard,
  Map,
  Route,
  ShieldCheck,
  Ship,
  Sparkles,
  Truck,
  UserCircle,
  Warehouse,
  Wrench,
  type LucideIcon,
} from "lucide-react";
import type { Role } from "@/types";

export interface NavItem {
  label: string;
  to: string;
  icon: LucideIcon;
  end?: boolean;
  adminOnly?: boolean;
}

export interface NavSection {
  title: string;
  items: NavItem[];
}

export const NAV_SECTIONS: NavSection[] = [
  {
    title: "Overview",
    items: [
      { label: "Dashboard", to: "/", icon: LayoutDashboard, end: true },
      { label: "Digital Twin", to: "/map", icon: Map },
    ],
  },
  {
    title: "Port operations",
    items: [
      { label: "Ships", to: "/ships", icon: Ship },
      { label: "Docks & Berths", to: "/docks", icon: Anchor },
      { label: "Operations", to: "/operations", icon: ClipboardList },
      { label: "Resource Allocation", to: "/assignments", icon: Route },
      { label: "Dispatch", to: "/dispatch", icon: Truck },
    ],
  },
  {
    title: "Assets",
    items: [
      { label: "Containers", to: "/containers", icon: Container },
      { label: "Cranes", to: "/cranes", icon: Construction },
      { label: "Vehicles & Drivers", to: "/vehicles", icon: Forklift },
      { label: "Warehouses", to: "/warehouses", icon: Warehouse },
      { label: "Maintenance", to: "/maintenance", icon: Wrench },
    ],
  },
  {
    title: "Intelligence",
    items: [
      { label: "Recommendations", to: "/recommendations", icon: Sparkles },
      { label: "What-if Simulation", to: "/simulations", icon: FlaskConical },
    ],
  },
  {
    title: "System",
    items: [
      { label: "Alerts", to: "/alerts", icon: Bell },
      { label: "User Management", to: "/users", icon: ShieldCheck, adminOnly: true },
      { label: "Profile", to: "/profile", icon: UserCircle },
    ],
  },
];

export function navigationForRole(role: Role | null | undefined): NavSection[] {
  return NAV_SECTIONS.map((section) => ({
    ...section,
    items: section.items.filter(
      (item) => !item.adminOnly || role === "ADMIN",
    ),
  })).filter((section) => section.items.length > 0);
}
