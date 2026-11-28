import { useEffect, useState, type FormEvent } from "react";
import { useSearchParams } from "react-router-dom";
import {
  CalendarClock,
  Eye,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Ship as ShipIcon,
  Trash2,
} from "lucide-react";
import {
  createShip,
  deleteShip,
  getShip,
  listShips,
  registerShipArrival,
  registerShipDeparture,
  updateShip,
  updateShipStatus,
} from "@/api/ships";
import {
  Button,
  ConfirmDialog,
  DataTable,
  DetailGrid,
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
  PRIORITIES,
  SHIP_STATUSES,
  SHIP_TYPES,
} from "@/config/constants";
import { usePermissions } from "@/hooks/usePermissions";
import { usePagedFetch, useFetch } from "@/hooks/useFetch";
import { useDebouncedValue } from "@/hooks/useDebouncedValue";
import { useLiveRevision } from "@/hooks/useLiveRevision";
import { useToast } from "@/hooks/useToast";
import { getFieldErrors, errorMessage } from "@/utils/errors";
import {
  formatDateTime,
  fromDateTimeInput,
  humanize,
  toDateTimeInput,
} from "@/utils/format";
import { paginationFromMeta } from "@/utils/pagination";
import { DEFAULT_PAGE_SIZE } from "@/config/constants";
import type {
  Ship,
  ShipCreateRequest,
  ShipDetail,
  ShipStatus,
  ShipType,
  Priority,
} from "@/types";

interface ShipFormState {
  ship_name: string;
  imo_number: string;
  ship_type: ShipType;
  length_m: string;
  draft_m: string;
  cargo_capacity_teu: string;
  priority: Priority;
  arrival_time: string;
  estimated_departure: string;
  status: ShipStatus;
}

const EMPTY_FORM: ShipFormState = {
  ship_name: "",
  imo_number: "",
  ship_type: "CONTAINER",
  length_m: "",
  draft_m: "",
  cargo_capacity_teu: "0",
  priority: "NORMAL",
  arrival_time: "",
  estimated_departure: "",
  status: "EXPECTED",
};

export default function ShipsPage() {
  const { canOperate, canDelete } = usePermissions();
  const toast = useToast();
  const revision = useLiveRevision();
  const [searchParams, setSearchParams] = useSearchParams();

  const [search, setSearch] = useState("");
  const debouncedSearch = useDebouncedValue(search);
  const [status, setStatus] = useState("");
  const [priority, setPriority] = useState("");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(DEFAULT_PAGE_SIZE);
  const [version, setVersion] = useState(0);

  const [formOpen, setFormOpen] = useState(false);
  const [formShip, setFormShip] = useState<Ship | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Ship | null>(null);
  const [deleting, setDeleting] = useState(false);

  const detailId = searchParams.get("ship");

  const { data: ships, meta, loading, error, refetch } = usePagedFetch(
    () =>
      listShips({
        page,
        page_size: pageSize,
        search: debouncedSearch,
        status: status as ShipStatus | "",
        priority: priority as Priority | "",
      }),
    `ships-${page}-${pageSize}-${debouncedSearch}-${status}-${priority}-${revision}-${version}`,
  );

  useEffect(() => {
    setPage(1);
  }, [debouncedSearch, status, priority, pageSize]);

  const pagination = paginationFromMeta(meta, page, pageSize, ships?.length ?? 0);

  const openCreate = () => {
    setFormShip(null);
    setFormOpen(true);
  };

  const openEdit = (ship: Ship) => {
    setFormShip(ship);
    setFormOpen(true);
  };

  const openDetail = (ship: Ship) => {
    const next = new URLSearchParams(searchParams);
    next.set("ship", String(ship.ship_id));
    setSearchParams(next);
  };

  const closeDetail = () => {
    const next = new URLSearchParams(searchParams);
    next.delete("ship");
    setSearchParams(next);
  };

  const afterChange = () => {
    setVersion((value) => value + 1);
    refetch();
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await deleteShip(deleteTarget.ship_id);
      toast.success("Ship deleted", `${deleteTarget.ship_name} was removed.`);
      setDeleteTarget(null);
      afterChange();
    } catch (err) {
      toast.error("Ship not deleted", errorMessage(err));
    } finally {
      setDeleting(false);
    }
  };

  const columns: Column<Ship>[] = [
    {
      key: "ship",
      header: "Ship",
      sortValue: (ship) => ship.ship_name,
      render: (ship) => (
        <div className="flex items-center gap-2.5">
          <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-indigo-50 text-indigo-600">
            <ShipIcon className="h-4 w-4" />
          </span>
          <div>
            <p className="font-semibold text-slate-800">{ship.ship_name}</p>
            <p className="text-[11px] text-slate-500">IMO {ship.imo_number}</p>
          </div>
        </div>
      ),
    },
    {
      key: "ship_type",
      header: "Type",
      sortValue: (ship) => ship.ship_type,
      render: (ship) => (
        <span className="text-xs text-slate-600">{humanize(ship.ship_type)}</span>
      ),
    },
    {
      key: "priority",
      header: "Priority",
      sortValue: (ship) => ship.priority,
      render: (ship) => <StatusBadge value={ship.priority} />,
    },
    {
      key: "status",
      header: "Status",
      sortValue: (ship) => ship.status,
      render: (ship) => <StatusBadge value={ship.status} />,
    },
    {
      key: "dimensions",
      header: "Length / draft",
      sortValue: (ship) => ship.length_m,
      render: (ship) => (
        <span className="text-xs tabular-nums text-slate-600">
          {ship.length_m} m / {ship.draft_m} m
        </span>
      ),
    },
    {
      key: "arrival_time",
      header: "Arrival",
      sortValue: (ship) => ship.arrival_time ?? "",
      render: (ship) => (
        <span className="text-xs text-slate-600">
          {formatDateTime(ship.arrival_time)}
        </span>
      ),
    },
    {
      key: "estimated_departure",
      header: "Est. departure",
      sortValue: (ship) => ship.estimated_departure ?? "",
      render: (ship) => (
        <span className="text-xs text-slate-600">
          {formatDateTime(ship.estimated_departure)}
        </span>
      ),
    },
    {
      key: "actions",
      header: "",
      className: "text-right",
      render: (ship) => (
        <div className="flex justify-end gap-1">
          <button
            type="button"
            onClick={() => openDetail(ship)}
            className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-800"
            title="View ship details"
          >
            <Eye className="h-4 w-4" />
          </button>
          {canOperate ? (
            <button
              type="button"
              onClick={() => openEdit(ship)}
              className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-800"
              title="Edit ship"
            >
              <Pencil className="h-4 w-4" />
            </button>
          ) : null}
          {canDelete ? (
            <button
              type="button"
              onClick={() => setDeleteTarget(ship)}
              className="rounded-lg p-1.5 text-rose-500 hover:bg-rose-50"
              title="Delete ship"
            >
              <Trash2 className="h-4 w-4" />
            </button>
          ) : null}
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-4">
      <PageHeader
        eyebrow="Port operations"
        title="Ship management"
        description="Register vessels, track arrival and departure, and move ships through the berthing workflow."
        actions={
          <>
            <Button
              variant="outline"
              size="sm"
              icon={<RefreshCw className="h-3.5 w-3.5" />}
              onClick={refetch}
              loading={loading}
            >
              Refresh
            </Button>
            {canOperate ? (
              <Button size="sm" icon={<Plus className="h-4 w-4" />} onClick={openCreate}>
                Register ship
              </Button>
            ) : null}
          </>
        }
      />

      <DataTable
        columns={columns}
        rows={ships ?? []}
        rowKey={(ship) => ship.ship_id}
        loading={loading}
        error={error}
        onRetry={refetch}
        onRowClick={openDetail}
        emptyTitle="No ships match the filters"
        emptyDescription="Adjust the search or filters, or register a new ship."
        pagination={{
          page,
          pageSize,
          total: pagination.total,
          totalPages: pagination.total_pages,
          onPageChange: setPage,
        }}
        toolbar={
          <div className="flex flex-col gap-2 lg:flex-row lg:items-center">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <Input
                placeholder="Search by ship name or IMO number…"
                className="pl-9"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
              />
            </div>
            <div className="flex flex-wrap gap-2">
              <Select
                aria-label="Filter by status"
                value={status}
                onChange={(event) => setStatus(event.target.value)}
                className="w-auto"
              >
                <option value="">All statuses</option>
                {SHIP_STATUSES.map((value) => (
                  <option key={value} value={value}>
                    {humanize(value)}
                  </option>
                ))}
              </Select>
              <Select
                aria-label="Filter by priority"
                value={priority}
                onChange={(event) => setPriority(event.target.value)}
                className="w-auto"
              >
                <option value="">All priorities</option>
                {PRIORITIES.map((value) => (
                  <option key={value} value={value}>
                    {humanize(value)}
                  </option>
                ))}
              </Select>
              <Select
                aria-label="Rows per page"
                value={String(pageSize)}
                onChange={(event) => setPageSize(Number(event.target.value))}
                className="w-auto"
              >
                {[10, 20, 50, 100].map((value) => (
                  <option key={value} value={value}>
                    {value} / page
                  </option>
                ))}
              </Select>
            </div>
          </div>
        }
      />

      {formOpen ? (
        <ShipFormModal
          ship={formShip}
          onClose={() => setFormOpen(false)}
          onSaved={() => {
            setFormOpen(false);
            afterChange();
          }}
        />
      ) : null}

      {detailId ? (
        <ShipDetailModal
          shipId={Number(detailId)}
          version={version}
          onClose={closeDetail}
          onEdit={(ship) => {
            closeDetail();
            openEdit(ship);
          }}
          onChanged={afterChange}
          onDelete={(ship) => {
            closeDetail();
            setDeleteTarget(ship);
          }}
        />
      ) : null}

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete ship?"
        message={
          <>
            <strong>{deleteTarget?.ship_name}</strong> will be deleted permanently.
            The backend refuses deletion when containers, operations, berths or
            alerts still reference the ship.
          </>
        }
        confirmLabel="Delete ship"
        loading={deleting}
        onConfirm={handleDelete}
        onClose={() => setDeleteTarget(null)}
      />
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Create / edit                                                       */
/* ------------------------------------------------------------------ */

function ShipFormModal({
  ship,
  onClose,
  onSaved,
}: {
  ship: Ship | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const toast = useToast();
  const [form, setForm] = useState<ShipFormState>(() =>
    ship
      ? {
          ship_name: ship.ship_name,
          imo_number: ship.imo_number,
          ship_type: ship.ship_type,
          length_m: String(ship.length_m),
          draft_m: String(ship.draft_m),
          cargo_capacity_teu: String(ship.cargo_capacity_teu),
          priority: ship.priority,
          arrival_time: toDateTimeInput(ship.arrival_time),
          estimated_departure: toDateTimeInput(ship.estimated_departure),
          status: ship.status,
        }
      : EMPTY_FORM,
  );
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const set = <K extends keyof ShipFormState>(key: K, value: ShipFormState[K]) =>
    setForm((prev) => ({ ...prev, [key]: value }));

  const validate = (): boolean => {
    const errors: Record<string, string> = {};
    if (!form.ship_name.trim()) errors.ship_name = "Ship name is required.";
    if (form.imo_number.trim().length < 3) {
      errors.imo_number = "IMO number must be at least 3 characters.";
    }
    if (!form.length_m || Number(form.length_m) <= 0) {
      errors.length_m = "Length must be greater than zero.";
    }
    if (!form.draft_m || Number(form.draft_m) <= 0) {
      errors.draft_m = "Draft must be greater than zero.";
    }
    if (form.cargo_capacity_teu === "" || Number(form.cargo_capacity_teu) < 0) {
      errors.cargo_capacity_teu = "Capacity cannot be negative.";
    }
    setFieldErrors(errors);
    return Object.keys(errors).length === 0;
  };

  const onSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (!validate()) return;
    setSaving(true);
    setFormError(null);
    const payload: ShipCreateRequest = {
      ship_name: form.ship_name.trim(),
      imo_number: form.imo_number.trim(),
      ship_type: form.ship_type,
      length_m: Number(form.length_m),
      draft_m: Number(form.draft_m),
      cargo_capacity_teu: Number(form.cargo_capacity_teu),
      priority: form.priority,
      arrival_time: fromDateTimeInput(form.arrival_time),
      estimated_departure: fromDateTimeInput(form.estimated_departure),
      status: form.status,
    };
    try {
      if (ship) {
        await updateShip(ship.ship_id, payload);
        toast.success("Ship updated", `${payload.ship_name} was saved.`);
      } else {
        await createShip(payload);
        toast.success("Ship registered", `${payload.ship_name} was added.`);
      }
      onSaved();
    } catch (err) {
      const mapped = getFieldErrors(err);
      if (Object.keys(mapped).length > 0) setFieldErrors(mapped);
      setFormError(errorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open
      onClose={onClose}
      title={ship ? `Edit ${ship.ship_name}` : "Register a ship"}
      description={
        ship
          ? "Changes are validated by the backend. Use the status action to move the ship through the workflow."
          : "New ships start in the status you select here. IMO numbers must be unique."
      }
      size="lg"
      footer={
        <>
          <Button variant="outline" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button type="submit" form="ship-form" loading={saving}>
            {ship ? "Save changes" : "Register ship"}
          </Button>
        </>
      }
    >
      <form id="ship-form" className="space-y-4" onSubmit={onSubmit} noValidate>
        {formError ? <Notice tone="danger" title="Could not save">{formError}</Notice> : null}

        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Ship name" htmlFor="ship_name" error={fieldErrors.ship_name} required>
            <Input
              id="ship_name"
              value={form.ship_name}
              invalid={Boolean(fieldErrors.ship_name)}
              onChange={(event) => set("ship_name", event.target.value)}
            />
          </Field>
          <Field label="IMO number" htmlFor="imo_number" error={fieldErrors.imo_number} required>
            <Input
              id="imo_number"
              value={form.imo_number}
              invalid={Boolean(fieldErrors.imo_number)}
              onChange={(event) => set("imo_number", event.target.value)}
            />
          </Field>
          <Field label="Ship type" htmlFor="ship_type" required>
            <Select
              id="ship_type"
              value={form.ship_type}
              onChange={(event) => set("ship_type", event.target.value as ShipType)}
            >
              {SHIP_TYPES.map((value) => (
                <option key={value} value={value}>
                  {humanize(value)}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Priority" htmlFor="priority" required>
            <Select
              id="priority"
              value={form.priority}
              onChange={(event) => set("priority", event.target.value as Priority)}
            >
              {PRIORITIES.map((value) => (
                <option key={value} value={value}>
                  {humanize(value)}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Length (m)" htmlFor="length_m" error={fieldErrors.length_m} required>
            <Input
              id="length_m"
              type="number"
              min={1}
              step="0.1"
              value={form.length_m}
              invalid={Boolean(fieldErrors.length_m)}
              onChange={(event) => set("length_m", event.target.value)}
            />
          </Field>
          <Field label="Draft (m)" htmlFor="draft_m" error={fieldErrors.draft_m} required>
            <Input
              id="draft_m"
              type="number"
              min={0.1}
              step="0.1"
              value={form.draft_m}
              invalid={Boolean(fieldErrors.draft_m)}
              onChange={(event) => set("draft_m", event.target.value)}
            />
          </Field>
          <Field
            label="Cargo capacity (TEU)"
            htmlFor="cargo_capacity_teu"
            error={fieldErrors.cargo_capacity_teu}
          >
            <Input
              id="cargo_capacity_teu"
              type="number"
              min={0}
              step="1"
              value={form.cargo_capacity_teu}
              invalid={Boolean(fieldErrors.cargo_capacity_teu)}
              onChange={(event) => set("cargo_capacity_teu", event.target.value)}
            />
          </Field>
          {!ship ? (
            <Field label="Initial status" htmlFor="status">
              <Select
                id="status"
                value={form.status}
                onChange={(event) => set("status", event.target.value as ShipStatus)}
              >
                {SHIP_STATUSES.map((value) => (
                  <option key={value} value={value}>
                    {humanize(value)}
                  </option>
                ))}
              </Select>
            </Field>
          ) : null}
          <Field label="Arrival time (UTC)" htmlFor="arrival_time" hint="Optional">
            <Input
              id="arrival_time"
              type="datetime-local"
              value={form.arrival_time}
              onChange={(event) => set("arrival_time", event.target.value)}
            />
          </Field>
          <Field
            label="Estimated departure (UTC)"
            htmlFor="estimated_departure"
            hint="Optional"
          >
            <Input
              id="estimated_departure"
              type="datetime-local"
              value={form.estimated_departure}
              onChange={(event) => set("estimated_departure", event.target.value)}
            />
          </Field>
        </div>
      </form>
    </Modal>
  );
}

/* ------------------------------------------------------------------ */
/* Detail                                                              */
/* ------------------------------------------------------------------ */

function ShipDetailModal({
  shipId,
  version,
  onClose,
  onEdit,
  onChanged,
  onDelete,
}: {
  shipId: number;
  version: number;
  onClose: () => void;
  onEdit: (ship: Ship) => void;
  onChanged: () => void;
  onDelete: (ship: Ship) => void;
}) {
  const { canOperate, canDelete } = usePermissions();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [nextStatus, setNextStatus] = useState<ShipStatus>("WAITING");
  const [tab, setTab] = useState("containers");

  const { data: ship, loading, error, refetch } = useFetch<ShipDetail>(
    async () => ({ data: await getShip(shipId), meta: {}, message: "" }),
    `ship-detail-${shipId}-${version}`,
  );

  const run = async (action: () => Promise<unknown>, success: string) => {
    setBusy(true);
    setActionError(null);
    try {
      await action();
      toast.success(success);
      refetch();
      onChanged();
    } catch (err) {
      setActionError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      open
      onClose={onClose}
      title={ship ? ship.ship_name : `Ship #${shipId}`}
      description={ship ? `IMO ${ship.imo_number} · ${humanize(ship.ship_type)}` : "Loading ship detail…"}
      size="xl"
      footer={
        <>
          <Button variant="outline" onClick={onClose}>
            Close
          </Button>
          {ship && canDelete ? (
            <Button variant="danger" onClick={() => onDelete(ship)} icon={<Trash2 className="h-4 w-4" />}>
              Delete
            </Button>
          ) : null}
          {ship && canOperate ? (
            <Button variant="secondary" onClick={() => onEdit(ship)} icon={<Pencil className="h-4 w-4" />}>
              Edit
            </Button>
          ) : null}
        </>
      }
    >
      {loading && !ship ? (
        <p className="py-8 text-center text-sm text-slate-500">Loading ship detail…</p>
      ) : error ? (
        <Notice tone="danger" title="Could not load ship">{error}</Notice>
      ) : ship ? (
        <div className="space-y-5">
          {actionError ? (
            <Notice tone="danger" title="Action rejected by the backend">
              {actionError}
            </Notice>
          ) : null}

          <div className="flex flex-wrap items-center gap-2">
            <StatusBadge value={ship.status} />
            <StatusBadge value={ship.priority} />
            <span className="text-[11px] text-slate-500">
              Created berth records: {ship.berth_assignments.length}
            </span>
          </div>

          <DetailGrid
            items={[
              { label: "IMO number", value: ship.imo_number },
              { label: "Ship type", value: humanize(ship.ship_type) },
              { label: "Length", value: `${ship.length_m} m` },
              { label: "Draft", value: `${ship.draft_m} m` },
              { label: "Cargo capacity", value: `${ship.cargo_capacity_teu} TEU` },
              { label: "Arrival", value: formatDateTime(ship.arrival_time) },
              { label: "Estimated departure", value: formatDateTime(ship.estimated_departure) },
              { label: "Actual departure", value: formatDateTime(ship.actual_departure) },
            ]}
          />

          {canOperate ? (
            <div className="flex flex-wrap items-end gap-2 rounded-xl border border-slate-200 bg-slate-50 p-3">
              <Field label="Change status" htmlFor="next_status" className="w-44">
                <Select
                  id="next_status"
                  value={nextStatus}
                  onChange={(event) => setNextStatus(event.target.value as ShipStatus)}
                >
                  {SHIP_STATUSES.map((value) => (
                    <option key={value} value={value}>
                      {humanize(value)}
                    </option>
                  ))}
                </Select>
              </Field>
              <Button
                size="sm"
                loading={busy}
                onClick={() =>
                  run(
                    () => updateShipStatus(ship.ship_id, nextStatus),
                    "Ship status updated",
                  )
                }
              >
                Apply status
              </Button>
              <Button
                size="sm"
                variant="outline"
                loading={busy}
                icon={<CalendarClock className="h-3.5 w-3.5" />}
                onClick={() =>
                  run(() => registerShipArrival(ship.ship_id), "Ship arrival recorded")
                }
              >
                Record arrival
              </Button>
              <Button
                size="sm"
                variant="outline"
                loading={busy}
                onClick={() =>
                  run(() => registerShipDeparture(ship.ship_id), "Ship departure recorded")
                }
              >
                Record departure
              </Button>
            </div>
          ) : null}

          <Tabs
            tabs={[
              { id: "containers", label: "Containers", count: ship.containers.length },
              { id: "operations", label: "Operations", count: ship.operations.length },
              { id: "berths", label: "Berths", count: ship.berth_assignments.length },
            ]}
            active={tab}
            onChange={setTab}
          />

          {tab === "containers" ? (
            ship.containers.length === 0 ? (
              <p className="py-6 text-center text-xs text-slate-500">
                No containers are linked to this ship.
              </p>
            ) : (
              <div className="overflow-x-auto rounded-lg border border-slate-200">
                <table className="min-w-full text-left text-xs">
                  <thead className="bg-slate-50 text-[10px] uppercase tracking-wider text-slate-500">
                    <tr>
                      <th className="px-3 py-2">Container</th>
                      <th className="px-3 py-2">Size / type</th>
                      <th className="px-3 py-2">Weight</th>
                      <th className="px-3 py-2">Status</th>
                      <th className="px-3 py-2">Location</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {ship.containers.map((container) => (
                      <tr key={container.container_id}>
                        <td className="px-3 py-2 font-medium text-slate-700">
                          {container.container_number}
                        </td>
                        <td className="px-3 py-2 text-slate-600">
                          {container.container_size} · {humanize(container.container_type)}
                        </td>
                        <td className="px-3 py-2 tabular-nums text-slate-600">
                          {container.weight_tonnes} t
                        </td>
                        <td className="px-3 py-2">
                          <StatusBadge value={container.status} />
                        </td>
                        <td className="px-3 py-2 text-slate-600">
                          {container.current_location ?? "—"}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )
          ) : null}

          {tab === "operations" ? (
            ship.operations.length === 0 ? (
              <p className="py-6 text-center text-xs text-slate-500">
                No port operations are linked to this ship.
              </p>
            ) : (
              <ul className="divide-y divide-slate-100 rounded-lg border border-slate-200">
                {ship.operations.map((operation) => (
                  <li key={operation.operation_id} className="flex flex-wrap items-center gap-2 px-3 py-2.5">
                    <span className="text-xs font-semibold text-slate-700">
                      #{operation.operation_id} · {humanize(operation.operation_type)}
                    </span>
                    <StatusBadge value={operation.status} />
                    {operation.is_delayed ? (
                      <StatusBadge value="DELAYED" label="Delayed" />
                    ) : null}
                    <span className="ml-auto text-[11px] text-slate-500">
                      {formatDateTime(operation.scheduled_start)} →{" "}
                      {formatDateTime(operation.scheduled_end)}
                    </span>
                  </li>
                ))}
              </ul>
            )
          ) : null}

          {tab === "berths" ? (
            ship.berth_assignments.length === 0 ? (
              <p className="py-6 text-center text-xs text-slate-500">
                No berth assignments recorded for this ship.
              </p>
            ) : (
              <ul className="divide-y divide-slate-100 rounded-lg border border-slate-200">
                {ship.berth_assignments.map((berth) => (
                  <li key={berth.berth_assignment_id} className="px-3 py-2.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-xs font-semibold text-slate-700">
                        Berth #{berth.berth_assignment_id} · Dock #{berth.dock_id}
                      </span>
                      <StatusBadge value={berth.status} />
                    </div>
                    <p className="mt-0.5 text-[11px] text-slate-500">
                      Planned {formatDateTime(berth.planned_start)} →{" "}
                      {formatDateTime(berth.planned_end)} · Actual{" "}
                      {formatDateTime(berth.actual_start)} →{" "}
                      {formatDateTime(berth.actual_end)}
                    </p>
                  </li>
                ))}
              </ul>
            )
          ) : null}
        </div>
      ) : null}
    </Modal>
  );
}
