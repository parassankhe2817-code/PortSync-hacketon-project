import { useEffect, useRef, useState } from "react";
import { Link, NavLink, Outlet, useLocation, useNavigate } from "react-router-dom";
import {
  Anchor,
  Bell,
  ChevronsLeft,
  ChevronsRight,
  LogOut,
  Menu,
  UserCircle,
  Wifi,
  WifiOff,
  X,
} from "lucide-react";
import { getAlertSummary, listAlerts } from "@/api/alerts";
import { navigationForRole } from "@/config/navigation";
import { ROLE_LABELS } from "@/config/constants";
import { useAuth } from "@/hooks/useAuth";
import { useWebSocket } from "@/hooks/useWebSocket";
import { useAlertStore } from "@/store/alertStore";
import { useLiveStore } from "@/store/liveStore";
import { useUiStore } from "@/store/uiStore";
import { cn } from "@/utils/cn";
import { initials } from "@/utils/format";
import { ToastViewport } from "@/components/ui";
import type { ConnectionStatus } from "@/types";

const CONNECTION_LABELS: Record<ConnectionStatus, string> = {
  connected: "Live",
  connecting: "Connecting",
  reconnecting: "Reconnecting",
  offline: "Offline",
};

const CONNECTION_DOTS: Record<ConnectionStatus, string> = {
  connected: "bg-emerald-400",
  connecting: "bg-amber-400",
  reconnecting: "bg-amber-400 animate-pulseSoft",
  offline: "bg-rose-400",
};

export default function AppLayout() {
  useWebSocket();

  const { user, role, logout } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const sidebarCollapsed = useUiStore((state) => state.sidebarCollapsed);
  const toggleSidebar = useUiStore((state) => state.toggleSidebar);
  const mobileNavOpen = useUiStore((state) => state.mobileNavOpen);
  const setMobileNavOpen = useUiStore((state) => state.setMobileNavOpen);
  const openCount = useAlertStore((state) => state.openCount);
  const criticalCount = useAlertStore((state) => state.criticalCount);
  const setSummary = useAlertStore((state) => state.setSummary);
  const setRecent = useAlertStore((state) => state.setRecent);
  const connection = useLiveStore((state) => state.connection);
  const fetchTwin = useLiveStore((state) => state.fetchTwin);
  const resetLive = useLiveStore((state) => state.reset);
  const resetAlerts = useAlertStore((state) => state.reset);

  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement | null>(null);

  const sections = navigationForRole(role);

  useEffect(() => {
    setMobileNavOpen(false);
    setMenuOpen(false);
  }, [location.pathname, setMobileNavOpen]);

  useEffect(() => {
    void fetchTwin();
    getAlertSummary()
      .then(setSummary)
      .catch(() => undefined);
    listAlerts({ status: "OPEN", page_size: 8 })
      .then((result) => setRecent(result.items))
      .catch(() => undefined);
  }, [fetchTwin, setSummary, setRecent]);

  useEffect(() => {
    const onClick = (event: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) {
        setMenuOpen(false);
      }
    };
    document.addEventListener("mousedown", onClick);
    return () => document.removeEventListener("mousedown", onClick);
  }, []);

  const handleLogout = () => {
    logout();
    resetLive();
    resetAlerts();
    navigate("/login", { replace: true });
  };

  const sidebar = (
    <div className="flex h-full flex-col bg-navy-900 text-slate-300">
      <div
        className={cn(
          "flex h-16 shrink-0 items-center gap-2.5 border-b border-white/10 px-4",
          sidebarCollapsed && "lg:justify-center lg:px-2",
        )}
      >
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-accent-600 text-white shadow-lg shadow-accent-900/40">
          <Anchor className="h-5 w-5" />
        </span>
        <div className={cn("min-w-0", sidebarCollapsed && "lg:hidden")}>
          <p className="truncate text-sm font-bold tracking-wide text-white">
            PortSync
          </p>
          <p className="truncate text-[10px] uppercase tracking-[0.16em] text-slate-400">
            Digital Twin of a Port
          </p>
        </div>
        <button
          type="button"
          className="ml-auto rounded-lg p-1.5 text-slate-400 hover:bg-white/10 hover:text-white lg:hidden"
          onClick={() => setMobileNavOpen(false)}
          aria-label="Close navigation"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      <nav className="flex-1 overflow-y-auto px-2 py-4">
        {sections.map((section) => (
          <div key={section.title} className="mb-5">
            <p
              className={cn(
                "px-3 pb-1.5 text-[10px] font-bold uppercase tracking-[0.16em] text-slate-500",
                sidebarCollapsed && "lg:hidden",
              )}
            >
              {section.title}
            </p>
            <ul className="space-y-0.5">
              {section.items.map((item) => {
                const Icon = item.icon;
                return (
                  <li key={item.to}>
                    <NavLink
                      to={item.to}
                      end={item.end}
                      title={item.label}
                      className={({ isActive }) =>
                        cn(
                          "group flex items-center gap-2.5 rounded-lg px-3 py-2 text-[13px] font-medium transition",
                          isActive
                            ? "bg-accent-600/15 text-white shadow-inner ring-1 ring-inset ring-accent-500/30"
                            : "text-slate-400 hover:bg-white/5 hover:text-white",
                          sidebarCollapsed && "lg:justify-center lg:px-0",
                        )
                      }
                    >
                      {({ isActive }) => (
                        <>
                          <Icon
                            className={cn(
                              "h-4 w-4 shrink-0",
                              isActive ? "text-accent-400" : "text-slate-500 group-hover:text-slate-300",
                            )}
                          />
                          <span className={cn("truncate", sidebarCollapsed && "lg:hidden")}>
                            {item.label}
                          </span>
                          {item.to === "/alerts" && openCount > 0 ? (
                            <span
                              className={cn(
                                "ml-auto rounded-full px-1.5 py-0.5 text-[10px] font-bold",
                                criticalCount > 0
                                  ? "bg-rose-500 text-white"
                                  : "bg-amber-400 text-navy-900",
                                sidebarCollapsed && "lg:hidden",
                              )}
                            >
                              {openCount}
                            </span>
                          ) : null}
                        </>
                      )}
                    </NavLink>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </nav>

      <div className="border-t border-white/10 p-3">
        <div
          className={cn(
            "flex items-center gap-2.5 rounded-lg bg-white/5 px-2.5 py-2",
            sidebarCollapsed && "lg:justify-center lg:bg-transparent lg:px-0",
          )}
        >
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-navy-700 text-[11px] font-bold text-accent-300">
            {initials(user?.full_name)}
          </span>
          <div className={cn("min-w-0", sidebarCollapsed && "lg:hidden")}>
            <p className="truncate text-xs font-semibold text-white">
              {user?.full_name}
            </p>
            <p className="truncate text-[10px] text-slate-400">
              {role ? ROLE_LABELS[role] : ""}
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={toggleSidebar}
          className="mt-2 hidden w-full items-center justify-center gap-2 rounded-lg px-2 py-1.5 text-[11px] font-medium text-slate-500 transition hover:bg-white/5 hover:text-slate-300 lg:flex"
        >
          {sidebarCollapsed ? (
            <ChevronsRight className="h-4 w-4" />
          ) : (
            <>
              <ChevronsLeft className="h-4 w-4" /> Collapse
            </>
          )}
        </button>
      </div>
    </div>
  );

  return (
    <div className="flex min-h-screen bg-slate-100">
      <aside
        className={cn(
          "fixed inset-y-0 left-0 z-40 w-64 shrink-0 transition-transform duration-200 lg:static lg:translate-x-0",
          sidebarCollapsed ? "lg:w-16" : "lg:w-64",
          mobileNavOpen ? "translate-x-0" : "-translate-x-full",
        )}
      >
        {sidebar}
      </aside>

      {mobileNavOpen ? (
        <div
          className="fixed inset-0 z-30 bg-slate-950/60 backdrop-blur-sm lg:hidden"
          onClick={() => setMobileNavOpen(false)}
          aria-hidden
        />
      ) : null}

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-20 flex h-16 items-center gap-3 border-b border-slate-200 bg-white/95 px-4 backdrop-blur sm:px-6">
          <button
            type="button"
            className="rounded-lg p-2 text-slate-500 hover:bg-slate-100 hover:text-slate-800 lg:hidden"
            onClick={() => setMobileNavOpen(true)}
            aria-label="Open navigation"
          >
            <Menu className="h-5 w-5" />
          </button>

          <div className="hidden items-center gap-2 text-xs text-slate-500 sm:flex">
            <span className="font-semibold text-slate-700">Port operations</span>
            <span className="text-slate-300">/</span>
            <span className="capitalize">
              {location.pathname === "/"
                ? "Dashboard"
                : location.pathname.split("/")[1]?.replace(/-/g, " ")}
            </span>
          </div>

          <div className="ml-auto flex items-center gap-2 sm:gap-3">
            <span
              className={cn(
                "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-semibold",
                connection === "connected"
                  ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                  : connection === "offline"
                    ? "border-rose-200 bg-rose-50 text-rose-700"
                    : "border-amber-200 bg-amber-50 text-amber-700",
              )}
              title="Native WebSocket connection to the PortSync backend"
            >
              {connection === "offline" ? (
                <WifiOff className="h-3.5 w-3.5" />
              ) : (
                <Wifi className="h-3.5 w-3.5" />
              )}
              <span className={cn("h-1.5 w-1.5 rounded-full", CONNECTION_DOTS[connection])} />
              <span className="hidden sm:inline">{CONNECTION_LABELS[connection]}</span>
            </span>

            <Link
              to="/alerts"
              className="relative rounded-lg p-2 text-slate-500 transition hover:bg-slate-100 hover:text-slate-800"
              aria-label={`Alerts${openCount ? `, ${openCount} open` : ""}`}
            >
              <Bell className="h-5 w-5" />
              {openCount > 0 ? (
                <span
                  className={cn(
                    "absolute -right-0.5 -top-0.5 flex h-4 min-w-[16px] items-center justify-center rounded-full px-1 text-[9px] font-bold text-white",
                    criticalCount > 0 ? "bg-rose-600" : "bg-amber-500",
                  )}
                >
                  {openCount > 99 ? "99+" : openCount}
                </span>
              ) : null}
            </Link>

            <div className="relative" ref={menuRef}>
              <button
                type="button"
                onClick={() => setMenuOpen((open) => !open)}
                className="flex items-center gap-2 rounded-lg px-1.5 py-1 transition hover:bg-slate-100"
                aria-haspopup="menu"
                aria-expanded={menuOpen}
              >
                <span className="flex h-8 w-8 items-center justify-center rounded-full bg-navy-900 text-[11px] font-bold text-accent-300">
                  {initials(user?.full_name)}
                </span>
                <span className="hidden text-left md:block">
                  <span className="block max-w-[140px] truncate text-xs font-semibold text-slate-800">
                    {user?.full_name}
                  </span>
                  <span className="block text-[10px] text-slate-500">
                    {role ? ROLE_LABELS[role] : ""}
                  </span>
                </span>
              </button>

              {menuOpen ? (
                <div
                  role="menu"
                  className="absolute right-0 mt-2 w-52 overflow-hidden rounded-xl border border-slate-200 bg-white shadow-panel"
                >
                  <div className="border-b border-slate-100 px-3 py-2.5">
                    <p className="truncate text-xs font-semibold text-slate-800">
                      {user?.full_name}
                    </p>
                    <p className="truncate text-[11px] text-slate-500">
                      {user?.email}
                    </p>
                  </div>
                  <Link
                    to="/profile"
                    className="flex items-center gap-2 px-3 py-2 text-xs font-medium text-slate-600 hover:bg-slate-50"
                    role="menuitem"
                  >
                    <UserCircle className="h-4 w-4" /> Profile
                  </Link>
                  <button
                    type="button"
                    onClick={handleLogout}
                    className="flex w-full items-center gap-2 px-3 py-2 text-xs font-medium text-rose-600 hover:bg-rose-50"
                    role="menuitem"
                  >
                    <LogOut className="h-4 w-4" /> Sign out
                  </button>
                  <p className="border-t border-slate-100 px-3 py-2 text-[10px] text-slate-400">
                    PortSync · Digital Twin of a Port
                  </p>
                </div>
              ) : null}
            </div>
          </div>
        </header>

        <main className="flex-1 px-4 py-6 sm:px-6 lg:px-8">
          <div className="mx-auto w-full max-w-[1500px] animate-fadeIn">
            <Outlet />
          </div>
        </main>
      </div>

      <ToastViewport />
    </div>
  );
}
