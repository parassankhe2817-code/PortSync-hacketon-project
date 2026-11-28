import { useMemo, useState, type FormEvent } from "react";
import {
  Anchor,
  CalendarPlus,
  CheckCircle2,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Ship as ShipIcon,
  Trash2,
  XCircle,
} from "lucide-react";
import {
  createDock,
  deleteDock,
  listDocks,
  updateDock,
} from "@/api/docks";
import {
  activateBerth,
  cancelBerth,
  completeBerth,
  createBerth,
  listBerths,
} from "@/api/berths";
import { listShips } from "@/api/ships";
import {
  Button,
  ConfirmDialog,
  DataTable,
  Field,
  Input,
  Modal,
  Notice,
  PageHeader,
  Select,
  StatusBadge,
  Tabs,
  type Column,
} from "@/components/ui";
import {
  BERTH_STATUSES,
  DOCK_STATUSES,
} from "@/config/constants";
import { usePermissions } from "@/hooks/usePermissions";
import { usePagedFetch } from "@/hooks/useFetch";
import { useDebouncedValue } from "@/hooks/useDebouncedValue";
import { useLiveRevision } from "@/hooks/useLiveRevision";
import { useToast } from "@/hooks/useToast";
import { errorMessage, getFieldErrors } from "@/utils/errors";
import {
  formatDateTime,
  fromDateTimeInput,
  humanize,
  toDateTimeInput,
} from "@/utils/format";
import type {
  BerthAssignment,
  BerthStatus,
  Dock,
  DockStatus,
  Ship,
} from "@/types";

type TabId = "docks" | "berths";

function defaultWindow(): { start: string; end: string } {
  const start = new Date();
  const end = new Date(start.getTime() + 6 * 60 * 60 * 1000);
  return { start: toDateTimeInput(start.toISOString()), end: toDateTimeInput(end.toISOString()) };
}

export default function DocksPage() {
  const { canManageAssets, canOperate } = usePermissions();
  const toast = useToast();
  const revision = useLiveRevision();
  const [tab, setTab] = useState<TabId>("docks");
  const [version, setVersion] = useState(0);

  const [dockSearch, setDockSearch] = useState("");
  const debouncedDockSearch = useDebouncedValue(dockSearch);
  const [dockStatus, setDockStatus] = useState("");
  const [berthStatus, setBerthStatus] = useState("");

  const [dockFormOpen, setDockFormOpen] = useState(false);
  const [editingDock, setEditingDock] = useState<Dock | null>(null);
  const [deleteDockTarget, setDeleteDockTarget] = useState<Dock | null>(null);
  const [deleting, setDeleting] = useState(false);

  const [assignOpen, setAssignOpen] = useState(false);
  const [assignDock, setAssignDock] = useState<Dock | null>(null);
  const [cancelTarget, setCancelTarget] = useState<BerthAssignment | null>(null);
  const [berthBusy, setBerthBusy] = useState<number | null>(null);

  const {
    data: docks,
    loading: docksLoading,
    error: docksError,
    refetch: refetchDocks,
  } = usePagedFetch(
    () =>
      listDocks({
        page: 1,
        page_size: 100,
        search: debouncedDockSearch,
        status: dockStatus as DockStatus | "",
      }),
    `docks-${debouncedDockSearch}-${dockStatus}-${revision}-${version}`,
  );

  const {
    data: berths,
    loading: berthsLoading,
    error: berthsError,
    refetch: refetchBerths,
  } = usePagedFetch(
    () =>
      listBerths({
        page: 1,
        page_size: 100,
        status: berthStatus as BerthStatus | "",
      }),
    `berths-${berthStatus}-${revision}-${version}`,
  );

  const { data: ships } = usePagedFetch(
    () => listShips({ page: 1, page_size: 100 }),
    `docks-ships-${revision}-${version}`,
  );

  const shipsById = useMemo(() => {
    const map = new Map<number, Ship>();
    (ships ?? []).forEach((ship) => map.set(ship.ship_id, ship));
    return map;
  }, [ships]);

  const docksById = useMemo(() => {
    const map = new Map<number, Dock>();
    (docks ?? []).forEach((dock) => map.set(dock.dock_id, dock));
    return map;
  }, [docks]);

  const activeBerthByDock = useMemo(() => {
    const map = new Map<number, BerthAssignment>();
    (berths ?? [])
      .filter((berth) => berth.status === "ACTIVE")
      .forEach((berth) => map.set(berth.dock_id, berth));
    return map;
  }, [berths]);

  const afterChange = () => {
    setVersion((value) => value + 1);
    refetchDocks();
    refetchBerths();
  };

  const handleDeleteDock = async () => {
    if (!deleteDockTarget) return;
    setDeleting(true);
    try {
      await deleteDock(deleteDockTarget.dock_id);
      toast.success("Dock deleted", `${deleteDockTarget.dock_name} was removed.`);
      setDeleteDockTarget(null);
      afterChange();
    } catch (err) {
      toast.error("Dock not deleted", errorMessage(err));
    } finally {
      setDeleting(false);
    }
  };

  const berthAction = async (
    berth: BerthAssignment,
    action: () => Promise<unknown>,
    success: string,
  ) => {
    setBerthBusy(berth.berth_assignment_id);
    try {
      await action();
      toast.success(success);
      afterChange();
    } catch (err) {
      toast.error("Berth action rejected", errorMessage(err));
    } finally {
      setBerthBusy(null);
    }
  };

  const berthColumns: Column<BerthAssignment>[] = [
    {
      key: "ship",
      header: "Ship",
      sortValue: (berth) => shipsById.get(berth.ship_id)?.ship_name ?? "",
      render: (berth) => (
        <div>
          <p className="font-semibold text-slate-800">
            {shipsById.get(berth.ship_id)?.ship_name ?? `Ship #${berth.ship_id}`}
          </p>
          <p className="text-[11px] text-slate-500">
            IMO {shipsById.get(berth.ship_id)?.imo_number ?? "—"}
          </p>
        </div>
      ),
    },
    {
      key: "dock",
      header: "Dock",
      sortValue: (berth) => docksById.get(berth.dock_id)?.dock_name ?? "",
      render: (berth) => (
        <span className="text-xs font-medium text-slate-700">
          {docksById.get(berth.dock_id)?.dock_name ?? `Dock #${berth.dock_id}`}
        </span>
      ),
    },
    {
      key: "planned",
      header: "Planned window",
      render: (berth) => (
        <span className="text-[11px] text-slate-600">
          {formatDateTime(berth.planned_start)} → {formatDateTime(berth.planned_end)}
        </span>
      ),
    },
    {
      key: "actual",
      header: "Actual window",
      render: (berth) => (
        <span className="text-[11px] text-slate-600">
          {formatDateTime(berth.actual_start)} → {formatDateTime(berth.actual_end)}
        </span>
      ),
    },
    {
      key: "status",
      header: "Status",
      sortValue: (berth) => berth.status,
      render: (berth) => <StatusBadge value={berth.status} />,
    },
    {
      key: "actions",
      header: "",
      className: "text-right",
      render: (berth) => (
        <div className="flex flex-wrap justify-end gap-1">
          {berth.status === "PLANNED" && canOperate ? (
            <Button
              size="sm"
              variant="outline"
              loading={berthBusy === berth.berth_assignment_id}
              onClick={() =>
                berthAction(
                  berth,
                  () => activateBerth(berth.berth_assignment_id),
                  "Berth activated",
                )
              }
            >
              Activate
            </Button>
          ) : null}
          {berth.status === "ACTIVE" && canOperate ? (
            <Button
              size="sm"
              variant="outline"
              icon={<CheckCircle2 className="h-3.5 w-3.5" />}
              loading={berthBusy === berth.berth_assignment_id}
              onClick={() =>
                berthAction(
                  berth,
                  () => completeBerth(berth.berth_assignment_id, "OPERATING"),
                  "Berth completed",
                )
              }
            >
              Complete
            </Button>
          ) : null}
          {(berth.status === "PLANNED" || berth.status === "ACTIVE") && canOperate ? (
            <Button
              size="sm"
              variant="ghost"
              icon={<XCircle className="h-3.5 w-3.5" />}
              onClick={() => setCancelTarget(berth)}
            >
              Cancel
            </Button>
          ) : null}
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-4">
      <PageHeader
        eyebrow="Port operations"
        title="Docks & berths"
        description="Berth windows are validated by the backend against ship length, draft, dock status and overlapping assignments."
        actions={
          <>
            <Button
              variant="outline"
              size="sm"
              icon={<RefreshCw className="h-3.5 w-3.5" />}
              onClick={() => {
                refetchDocks();
                refetchBerths();
              }}
              loading={docksLoading || berthsLoading}
            >
              Refresh
            </Button>
            {canManageAssets ? (
              <Button
                size="sm"
                variant="outline"
                icon={<Plus className="h-4 w-4" />}
                onClick={() => {
                  setEditingDock(null);
                  setDockFormOpen(true);
                }}
              >
                Add dock
              </Button>
            ) : null}
            {canOperate ? (
              <Button
                size="sm"
                icon={<CalendarPlus className="h-4 w-4" />}
                onClick={() => {
                  setAssignDock(null);
                  setAssignOpen(true);
                }}
              >
                Assign ship to dock
              </Button>
            ) : null}
          </>
        }
      />

      <Tabs
        tabs={[
          { id: "docks", label: "Docks", count: docks?.length ?? 0 },
          { id: "berths", label: "Berth assignments", count: berths?.length ?? 0 },
        ]}
        active={tab}
        onChange={(id) => setTab(id as TabId)}
      />

      {tab === "docks" ? (
        <>
          <div className="flex flex-col gap-2 sm:flex-row">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <Input
                placeholder="Search docks by name or location…"
                className="pl-9"
                value={dockSearch}
                onChange={(event) => setDockSearch(event.target.value)}
              />
            </div>
            <Select
              aria-label="Filter docks by status"
              value={dockStatus}
              onChange={(event) => setDockStatus(event.target.value)}
              className="sm:w-52"
            >
              <option value="">All dock statuses</option>
              {DOCK_STATUSES.map((value) => (
                <option key={value} value={value}>
                  {humanize(value)}
                </option>
              ))}
            </Select>
          </div>

          {docksError ? (
            <Notice tone="danger" title="Could not load docks">
              {docksError}
            </Notice>
          ) : null}

          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {(docks ?? []).map((dock) => (
              <div
                key={dock.dock_id}
                className="flex flex-col rounded-xl border border-slate-200 bg-white p-4 shadow-card"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-accent-50 text-accent-700">
                      <Anchor className="h-5 w-5" />
                    </span>
                    <div>
                      <p className="text-sm font-semibold text-slate-900">
                        {dock.dock_name}
                      </p>
                      <p className="text-[11px] text-slate-500">
                        {dock.location_description ?? "No location description"}
                      </p>
                    </div>
                  </div>
                  <StatusBadge value={dock.status} />
                </div>

                <dl className="mt-3 grid grid-cols-2 gap-2 text-[11px]">
                  <div className="rounded-lg bg-slate-50 px-2.5 py-1.5">
                    <dt className="text-slate-500">Max ship length</dt>
                    <dd className="font-semibold text-slate-800">
                      {dock.max_ship_length_m} m
                    </dd>
                  </div>
                  <div className="rounded-lg bg-slate-50 px-2.5 py-1.5">
                    <dt className="text-slate-500">Max depth</dt>
                    <dd className="font-semibold text-slate-800">
                      {dock.max_depth_m} m
                    </dd>
                  </div>
                </dl>

                <div className="mt-3 flex-1 rounded-lg border border-slate-200 px-2.5 py-2">
                  <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                    Current ship
                  </p>
                  <p className="mt-0.5 flex items-center gap-1.5 text-xs font-medium text-slate-700">
                    <ShipIcon className="h-3.5 w-3.5 text-indigo-500" />
                    {activeBerthByDock.get(dock.dock_id)
                      ? shipsById.get(
                          activeBerthByDock.get(dock.dock_id)?.ship_id ?? 0,
                        )?.ship_name ?? "Active berth assigned"
                      : dock.status === "AVAILABLE"
                        ? "None — available"
                        : "No active berth"}
                  </p>
                </div>

                <div className="mt-3 flex flex-wrap gap-1.5">
                  {canOperate ? (
                    <Button
                      size="sm"
                      variant="outline"
                      icon={<CalendarPlus className="h-3.5 w-3.5" />}
                      onClick={() => {
                        setAssignDock(dock);
                        setAssignOpen(true);
                      }}
                    >
                      Assign ship
                    </Button>
                  ) : null}
                  {canManageAssets ? (
                    <>
                      <Button
                        size="sm"
                        variant="ghost"
                        icon={<Pencil className="h-3.5 w-3.5" />}
                        onClick={() => {
                          setEditingDock(dock);
                          setDockFormOpen(true);
                        }}
                      >
                        Edit
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        className="text-rose-600 hover:bg-rose-50"
                        icon={<Trash2 className="h-3.5 w-3.5" />}
                        onClick={() => setDeleteDockTarget(dock)}
                      >
                        Delete
                      </Button>
                    </>
                  ) : null}
                </div>
              </div>
            ))}
            {!docksLoading && (docks ?? []).length === 0 ? (
              <div className="col-span-full rounded-xl border border-dashed border-slate-300 bg-white px-6 py-10 text-center text-sm text-slate-500">
                No docks match the current filters.
              </div>
            ) : null}
          </div>
        </>
      ) : (
        <DataTable
          columns={berthColumns}
          rows={berths ?? []}
          rowKey={(berth) => berth.berth_assignment_id}
          loading={berthsLoading}
          error={berthsError}
          onRetry={refetchBerths}
          emptyTitle="No berth assignments"
          emptyDescription="Assign a ship to a dock to create the first berth window."
          toolbar={
            <div className="flex flex-wrap items-center gap-2">
              <Select
                aria-label="Filter berths by status"
                value={berthStatus}
                onChange={(event) => setBerthStatus(event.target.value)}
                className="w-56"
              >
                <option value="">All berth statuses</option>
                {BERTH_STATUSES.map((value) => (
                  <option key={value} value={value}>
                    {humanize(value)}
                  </option>
                ))}
              </Select>
              <p className="text-[11px] text-slate-500">
                Showing the latest {berths?.length ?? 0} berth records (backend
                pagination is capped at 100 per request).
              </p>
            </div>
          }
        />
      )}

      {dockFormOpen ? (
        <DockFormModal
          dock={editingDock}
          onClose={() => setDockFormOpen(false)}
          onSaved={() => {
            setDockFormOpen(false);
            afterChange();
          }}
        />
      ) : null}

      {assignOpen ? (
        <AssignBerthModal
          dock={assignDock}
          docks={docks ?? []}
          ships={ships ?? []}
          onClose={() => setAssignOpen(false)}
          onSaved={() => {
            setAssignOpen(false);
            afterChange();
          }}
        />
      ) : null}

      <ConfirmDialog
        open={Boolean(deleteDockTarget)}
        title="Delete dock?"
        message={
          <>
            <strong>{deleteDockTarget?.dock_name}</strong> will be deleted. The
            backend refuses deletion if berths or cranes still reference the dock.
          </>
        }
        confirmLabel="Delete dock"
        loading={deleting}
        onConfirm={handleDeleteDock}
        onClose={() => setDeleteDockTarget(null)}
      />

      <ConfirmDialog
        open={Boolean(cancelTarget)}
        title="Cancel berth assignment?"
        message="The berth window will be marked CANCELLED. This cannot be undone from the UI."
        confirmLabel="Cancel berth"
        loading={berthBusy !== null}
        onConfirm={async () => {
          if (!cancelTarget) return;
          await berthAction(
            cancelTarget,
            () => cancelBerth(cancelTarget.berth_assignment_id),
            "Berth cancelled",
          );
          setCancelTarget(null);
        }}
        onClose={() => setCancelTarget(null)}
      />
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Dock form                                                           */
/* ------------------------------------------------------------------ */

function DockFormModal({
  dock,
  onClose,
  onSaved,
}: {
  dock: Dock | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const toast = useToast();
  const [name, setName] = useState(dock?.dock_name ?? "");
  const [location, setLocation] = useState(dock?.location_description ?? "");
  const [maxLength, setMaxLength] = useState(String(dock?.max_ship_length_m ?? ""));
  const [maxDepth, setMaxDepth] = useState(String(dock?.max_depth_m ?? ""));
  const [status, setStatus] = useState<DockStatus>(dock?.status ?? "AVAILABLE");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const onSubmit = async (event: FormEvent) => {
    event.preventDefault();
    const next: Record<string, string> = {};
    if (!name.trim()) next.dock_name = "Dock name is required.";
    if (!maxLength || Number(maxLength) <= 0) {
      next.max_ship_length_m = "Max ship length must be greater than zero.";
    }
    if (!maxDepth || Number(maxDepth) <= 0) {
      next.max_depth_m = "Max depth must be greater than zero.";
    }
    setErrors(next);
    if (Object.keys(next).length > 0) return;

    setSaving(true);
    setFormError(null);
    const payload = {
      dock_name: name.trim(),
      location_description: location.trim() || null,
      max_ship_length_m: Number(maxLength),
      max_depth_m: Number(maxDepth),
      status,
    };
    try {
      if (dock) {
        await updateDock(dock.dock_id, payload);
        toast.success("Dock updated", `${payload.dock_name} was saved.`);
      } else {
        await createDock(payload);
        toast.success("Dock created", `${payload.dock_name} was added.`);
      }
      onSaved();
    } catch (err) {
      const mapped = getFieldErrors(err);
      if (Object.keys(mapped).length > 0) setErrors(mapped);
      setFormError(errorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open
      onClose={onClose}
      title={dock ? `Edit ${dock.dock_name}` : "Add a dock"}
      description="Dock dimensions are used by the backend to validate berth requests."
      footer={
        <>
          <Button variant="outline" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button type="submit" form="dock-form" loading={saving}>
            {dock ? "Save dock" : "Create dock"}
          </Button>
        </>
      }
    >
      <form id="dock-form" className="space-y-4" onSubmit={onSubmit} noValidate>
        {formError ? <Notice tone="danger" title="Could not save dock">{formError}</Notice> : null}
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Dock name" htmlFor="dock_name" error={errors.dock_name} required>
            <Input
              id="dock_name"
              value={name}
              invalid={Boolean(errors.dock_name)}
              onChange={(event) => setName(event.target.value)}
            />
          </Field>
          <Field label="Status" htmlFor="dock_status">
            <Select
              id="dock_status"
              value={status}
              onChange={(event) => setStatus(event.target.value as DockStatus)}
            >
              {DOCK_STATUSES.map((value) => (
                <option key={value} value={value}>
                  {humanize(value)}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Location description" htmlFor="dock_location" className="sm:col-span-2">
            <Input
              id="dock_location"
              value={location}
              onChange={(event) => setLocation(event.target.value)}
            />
          </Field>
          <Field
            label="Max ship length (m)"
            htmlFor="max_length"
            error={errors.max_ship_length_m}
            required
          >
            <Input
              id="max_length"
              type="number"
              min={1}
              step="0.1"
              value={maxLength}
              invalid={Boolean(errors.max_ship_length_m)}
              onChange={(event) => setMaxLength(event.target.value)}
            />
          </Field>
          <Field label="Max depth (m)" htmlFor="max_depth" error={errors.max_depth_m} required>
            <Input
              id="max_depth"
              type="number"
              min={0.1}
              step="0.1"
              value={maxDepth}
              invalid={Boolean(errors.max_depth_m)}
              onChange={(event) => setMaxDepth(event.target.value)}
            />
          </Field>
        </div>
      </form>
    </Modal>
  );
}

/* ------------------------------------------------------------------ */
/* Assign ship to dock                                                 */
/* ------------------------------------------------------------------ */

function AssignBerthModal({
  dock,
  docks,
  ships,
  onClose,
  onSaved,
}: {
  dock: Dock | null;
  docks: Dock[];
  ships: Ship[];
  onClose: () => void;
  onSaved: () => void;
}) {
  const toast = useToast();
  const windowDefaults = defaultWindow();
  const availableShips = ships.filter((ship) => ship.status !== "DEPARTED");
  const [shipId, setShipId] = useState(
    String(availableShips[0]?.ship_id ?? ""),
  );
  const [dockId, setDockId] = useState(
    String(dock?.dock_id ?? docks.find((item) => item.status === "AVAILABLE")?.dock_id ?? ""),
  );
  const [plannedStart, setPlannedStart] = useState(windowDefaults.start);
  const [plannedEnd, setPlannedEnd] = useState(windowDefaults.end);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const onSubmit = async (event: FormEvent) => {
    event.preventDefault();
    const next: Record<string, string> = {};
    if (!shipId) next.ship_id = "Select a ship.";
    if (!dockId) next.dock_id = "Select a dock.";
    const start = fromDateTimeInput(plannedStart);
    const end = fromDateTimeInput(plannedEnd);
    if (!start) next.planned_start = "Planned start is required.";
    if (!end) next.planned_end = "Planned end is required.";
    if (start && end && new Date(end) <= new Date(start)) {
      next.planned_end = "Planned end must be after planned start.";
    }
    setErrors(next);
    if (Object.keys(next).length > 0) return;

    setSaving(true);
    setFormError(null);
    try {
      await createBerth({
        ship_id: Number(shipId),
        dock_id: Number(dockId),
        planned_start: start as string,
        planned_end: end as string,
      });
      toast.success(
        "Berth created",
        `Ship #${shipId} is planned at dock #${dockId}. Activate the berth to occupy the dock.`,
      );
      onSaved();
    } catch (err) {
      const mapped = getFieldErrors(err);
      if (Object.keys(mapped).length > 0) setErrors(mapped);
      setFormError(errorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open
      onClose={onClose}
      title="Assign a ship to a dock"
      description="The backend checks ship length, draft, dock status and overlapping berth windows."
      size="lg"
      footer={
        <>
          <Button variant="outline" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button type="submit" form="berth-form" loading={saving}>
            Create berth assignment
          </Button>
        </>
      }
    >
      <form id="berth-form" className="space-y-4" onSubmit={onSubmit} noValidate>
        {formError ? (
          <Notice tone="danger" title="Berth rejected by the backend">
            {formError}
          </Notice>
        ) : null}
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Ship" htmlFor="ship_id" error={errors.ship_id} required>
            <Select
              id="ship_id"
              value={shipId}
              invalid={Boolean(errors.ship_id)}
              onChange={(event) => setShipId(event.target.value)}
            >
              <option value="">Select a ship…</option>
              {availableShips.map((ship) => (
                <option key={ship.ship_id} value={ship.ship_id}>
                  {ship.ship_name} · {ship.length_m} m · {humanize(ship.status)}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Dock" htmlFor="dock_id" error={errors.dock_id} required>
            <Select
              id="dock_id"
              value={dockId}
              invalid={Boolean(errors.dock_id)}
              onChange={(event) => setDockId(event.target.value)}
            >
              <option value="">Select a dock…</option>
              {docks.map((item) => (
                <option key={item.dock_id} value={item.dock_id}>
                  {item.dock_name} · {humanize(item.status)}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Planned start (UTC)" htmlFor="planned_start" error={errors.planned_start} required>
            <Input
              id="planned_start"
              type="datetime-local"
              value={plannedStart}
              invalid={Boolean(errors.planned_start)}
              onChange={(event) => setPlannedStart(event.target.value)}
            />
          </Field>
          <Field label="Planned end (UTC)" htmlFor="planned_end" error={errors.planned_end} required>
            <Input
              id="planned_end"
              type="datetime-local"
              value={plannedEnd}
              invalid={Boolean(errors.planned_end)}
              onChange={(event) => setPlannedEnd(event.target.value)}
            />
          </Field>
        </div>
      </form>
    </Modal>
  );
}
