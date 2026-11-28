import { useState, type FormEvent } from "react";
import {
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  Warehouse as WarehouseIcon,
  Eye,
} from "lucide-react";
import {
  createWarehouse,
  deleteWarehouse,
  getWarehouse,
  listWarehouses,
  updateWarehouse,
  listWarehouseIncoming,
  listWarehouseOutgoing,
} from "@/api/warehouses";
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
  ProgressBar,
  Select,
  StatusBadge,
  Tabs,
  type Column,
} from "@/components/ui";
import {
  DEFAULT_PAGE_SIZE,
  WAREHOUSE_STATUSES,
} from "@/config/constants";
import { usePermissions } from "@/hooks/usePermissions";
import { useFetch, usePagedFetch } from "@/hooks/useFetch";
import { useDebouncedValue } from "@/hooks/useDebouncedValue";
import { useLiveRevision } from "@/hooks/useLiveRevision";
import { useToast } from "@/hooks/useToast";
import { errorMessage, getFieldErrors } from "@/utils/errors";
import {
  formatDateTime,
  formatPercent,
  humanize,
} from "@/utils/format";
import { paginationFromMeta } from "@/utils/pagination";
import type { Warehouse, WarehouseDetail, WarehouseStatus } from "@/types";
import type { WarehouseEventPair } from "@/api/warehouses";

export default function WarehousesPage() {
  const { canManageAssets } = usePermissions();
  const toast = useToast();
  const revision = useLiveRevision();

  const [search, setSearch] = useState("");
  const debouncedSearch = useDebouncedValue(search);
  const [status, setStatus] = useState("");
  const [page, setPage] = useState(1);
  const [pageSize] = useState(DEFAULT_PAGE_SIZE);
  const [version, setVersion] = useState(0);

  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<Warehouse | null>(null);
  const [detailId, setDetailId] = useState<number | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Warehouse | null>(null);
  const [deleting, setDeleting] = useState(false);

  const {
    data: warehouses,
    meta,
    loading,
    error,
    refetch,
  } = usePagedFetch(
    () =>
      listWarehouses({
        page,
        page_size: pageSize,
        search: debouncedSearch,
        status: status as WarehouseStatus | "",
      }),
    `warehouses-${page}-${pageSize}-${debouncedSearch}-${status}-${revision}-${version}`,
  );

  const pagination = paginationFromMeta(meta, page, pageSize, warehouses?.length ?? 0);

  const afterChange = () => {
    setVersion((value) => value + 1);
    refetch();
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await deleteWarehouse(deleteTarget.warehouse_id);
      toast.success("Warehouse deleted", `${deleteTarget.warehouse_name} was removed.`);
      setDeleteTarget(null);
      afterChange();
    } catch (err) {
      toast.error("Warehouse not deleted", errorMessage(err));
    } finally {
      setDeleting(false);
    }
  };

  const columns: Column<Warehouse>[] = [
    {
      key: "warehouse",
      header: "Warehouse",
      sortValue: (row) => row.warehouse_name,
      render: (row) => (
        <div className="flex items-center gap-2.5">
          <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-50 text-emerald-600">
            <WarehouseIcon className="h-4 w-4" />
          </span>
          <div>
            <p className="font-semibold text-slate-800">{row.warehouse_name}</p>
            <p className="text-[11px] text-slate-500">
              {row.location_description ?? "No location description"}
            </p>
          </div>
        </div>
      ),
    },
    {
      key: "capacity",
      header: "Capacity (TEU)",
      sortValue: (row) => row.total_capacity_teu,
      render: (row) => (
        <span className="text-xs tabular-nums text-slate-600">
          {row.occupied_capacity_teu.toLocaleString()} / {row.total_capacity_teu.toLocaleString()}
        </span>
      ),
    },
    {
      key: "available",
      header: "Available",
      sortValue: (row) => row.available_capacity_teu,
      render: (row) => (
        <span className="text-xs tabular-nums text-slate-600">
          {row.available_capacity_teu.toLocaleString()} TEU
        </span>
      ),
    },
    {
      key: "utilisation",
      header: "Utilisation",
      sortValue: (row) => row.utilization_percent,
      render: (row) => (
        <div className="w-40">
          <ProgressBar
            value={row.utilization_percent}
            tone={
              row.utilization_percent >= 90
                ? "rose"
                : row.utilization_percent >= 70
                  ? "amber"
                  : "accent"
            }
          />
        </div>
      ),
    },
    {
      key: "status",
      header: "Status",
      sortValue: (row) => row.status,
      render: (row) => <StatusBadge value={row.status} />,
    },
    {
      key: "actions",
      header: "",
      className: "text-right",
      render: (row) => (
        <div className="flex justify-end gap-1">
          <button
            type="button"
            className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-800"
            onClick={() => setDetailId(row.warehouse_id)}
            title="View warehouse"
          >
            <Eye className="h-4 w-4" />
          </button>
          {canManageAssets ? (
            <>
              <button
                type="button"
                className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-800"
                onClick={() => {
                  setEditing(row);
                  setFormOpen(true);
                }}
                title="Edit warehouse"
              >
                <Pencil className="h-4 w-4" />
              </button>
              <button
                type="button"
                className="rounded-lg p-1.5 text-rose-500 hover:bg-rose-50"
                onClick={() => setDeleteTarget(row)}
                title="Delete warehouse"
              >
                <Trash2 className="h-4 w-4" />
              </button>
            </>
          ) : null}
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-4">
      <PageHeader
        eyebrow="Assets"
        title="Warehouses"
        description="Total, occupied and available capacity (TEU) are returned by the backend and displayed as-is."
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
            {canManageAssets ? (
              <Button
                size="sm"
                icon={<Plus className="h-4 w-4" />}
                onClick={() => {
                  setEditing(null);
                  setFormOpen(true);
                }}
              >
                Add warehouse
              </Button>
            ) : null}
          </>
        }
      />

      <DataTable
        columns={columns}
        rows={warehouses ?? []}
        rowKey={(row) => row.warehouse_id}
        loading={loading}
        error={error}
        onRetry={refetch}
        onRowClick={(row) => setDetailId(row.warehouse_id)}
        emptyTitle="No warehouses match the filters"
        emptyDescription="Adjust the search or status filter."
        pagination={{
          page,
          pageSize,
          total: pagination.total,
          totalPages: pagination.total_pages,
          onPageChange: setPage,
        }}
        toolbar={
          <div className="flex flex-col gap-2 sm:flex-row">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <Input
                className="pl-9"
                placeholder="Search warehouses by name…"
                value={search}
                onChange={(event) => {
                  setSearch(event.target.value);
                  setPage(1);
                }}
              />
            </div>
            <Select
              aria-label="Status"
              value={status}
              onChange={(event) => {
                setStatus(event.target.value);
                setPage(1);
              }}
              className="sm:w-48"
            >
              <option value="">All statuses</option>
              {WAREHOUSE_STATUSES.map((value) => (
                <option key={value} value={value}>
                  {humanize(value)}
                </option>
              ))}
            </Select>
          </div>
        }
      />

      {formOpen ? (
        <WarehouseFormModal
          warehouse={editing}
          onClose={() => setFormOpen(false)}
          onSaved={() => {
            setFormOpen(false);
            afterChange();
          }}
        />
      ) : null}

      {detailId ? (
        <WarehouseDetailModal
          warehouseId={detailId}
          version={version}
          onClose={() => setDetailId(null)}
        />
      ) : null}

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete warehouse?"
        message={
          <>
            <strong>{deleteTarget?.warehouse_name}</strong> will be deleted. The
            backend refuses when containers, assignments or other records still
            reference it.
          </>
        }
        confirmLabel="Delete warehouse"
        loading={deleting}
        onConfirm={handleDelete}
        onClose={() => setDeleteTarget(null)}
      />
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Form                                                                */
/* ------------------------------------------------------------------ */

function WarehouseFormModal({
  warehouse,
  onClose,
  onSaved,
}: {
  warehouse: Warehouse | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const toast = useToast();
  const [name, setName] = useState(warehouse?.warehouse_name ?? "");
  const [location, setLocation] = useState(warehouse?.location_description ?? "");
  const [total, setTotal] = useState(String(warehouse?.total_capacity_teu ?? ""));
  const [occupied, setOccupied] = useState(
    String(warehouse?.occupied_capacity_teu ?? 0),
  );
  const [status, setStatus] = useState<WarehouseStatus>(warehouse?.status ?? "ACTIVE");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const onSubmit = async (event: FormEvent) => {
    event.preventDefault();
    const next: Record<string, string> = {};
    if (!name.trim()) next.warehouse_name = "Warehouse name is required.";
    if (!total || Number(total) < 0) next.total_capacity_teu = "Total capacity cannot be negative.";
    if (Number(occupied) < 0) next.occupied_capacity_teu = "Occupied capacity cannot be negative.";
    if (Number(occupied) > Number(total)) {
      next.occupied_capacity_teu = "Occupied capacity cannot exceed total capacity.";
    }
    setErrors(next);
    if (Object.keys(next).length > 0) return;

    setSaving(true);
    setFormError(null);
    const payload = {
      warehouse_name: name.trim(),
      location_description: location.trim() || null,
      total_capacity_teu: Number(total),
      occupied_capacity_teu: Number(occupied),
      status,
    };
    try {
      if (warehouse) {
        await updateWarehouse(warehouse.warehouse_id, payload);
        toast.success("Warehouse updated", `${payload.warehouse_name} was saved.`);
      } else {
        await createWarehouse(payload);
        toast.success("Warehouse created", `${payload.warehouse_name} was added.`);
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
      title={warehouse ? `Edit ${warehouse.warehouse_name}` : "Add a warehouse"}
      description="Capacity is measured in TEU. Available capacity is computed by the backend."
      footer={
        <>
          <Button variant="outline" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button type="submit" form="warehouse-form" loading={saving}>
            {warehouse ? "Save warehouse" : "Create warehouse"}
          </Button>
        </>
      }
    >
      <form id="warehouse-form" className="space-y-4" onSubmit={onSubmit} noValidate>
        {formError ? <Notice tone="danger" title="Could not save warehouse">{formError}</Notice> : null}
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Warehouse name" htmlFor="warehouse_name" error={errors.warehouse_name} required>
            <Input
              id="warehouse_name"
              value={name}
              invalid={Boolean(errors.warehouse_name)}
              onChange={(event) => setName(event.target.value)}
            />
          </Field>
          <Field label="Status" htmlFor="warehouse_status">
            <Select
              id="warehouse_status"
              value={status}
              onChange={(event) => setStatus(event.target.value as WarehouseStatus)}
            >
              {WAREHOUSE_STATUSES.map((value) => (
                <option key={value} value={value}>
                  {humanize(value)}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Location description" htmlFor="warehouse_location" className="sm:col-span-2">
            <Input
              id="warehouse_location"
              value={location}
              onChange={(event) => setLocation(event.target.value)}
            />
          </Field>
          <Field
            label="Total capacity (TEU)"
            htmlFor="warehouse_total"
            error={errors.total_capacity_teu}
            required
          >
            <Input
              id="warehouse_total"
              type="number"
              min={0}
              step="1"
              value={total}
              invalid={Boolean(errors.total_capacity_teu)}
              onChange={(event) => setTotal(event.target.value)}
            />
          </Field>
          <Field
            label="Occupied capacity (TEU)"
            htmlFor="warehouse_occupied"
            error={errors.occupied_capacity_teu}
          >
            <Input
              id="warehouse_occupied"
              type="number"
              min={0}
              step="1"
              value={occupied}
              invalid={Boolean(errors.occupied_capacity_teu)}
              onChange={(event) => setOccupied(event.target.value)}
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

function WarehouseDetailModal({
  warehouseId,
  version,
  onClose,
}: {
  warehouseId: number;
  version: number;
  onClose: () => void;
}) {
  const [tab, setTab] = useState("overview");

  const { data: warehouse, loading, error } = useFetch<WarehouseDetail>(
    async () => ({ data: await getWarehouse(warehouseId), meta: {}, message: "" }),
    `warehouse-detail-${warehouseId}-${version}`,
  );

  const { data: incoming } = useFetch<WarehouseEventPair[]>(
    async () => ({
      data: await listWarehouseIncoming(warehouseId),
      meta: {},
      message: "",
    }),
    `warehouse-incoming-${warehouseId}-${version}`,
  );

  const { data: outgoing } = useFetch<WarehouseEventPair[]>(
    async () => ({
      data: await listWarehouseOutgoing(warehouseId),
      meta: {},
      message: "",
    }),
    `warehouse-outgoing-${warehouseId}-${version}`,
  );

  return (
    <Modal
      open
      onClose={onClose}
      title={warehouse ? warehouse.warehouse_name : `Warehouse #${warehouseId}`}
      description="Incoming and outgoing container movements are recorded by the backend."
      size="xl"
      footer={
        <Button variant="outline" onClick={onClose}>
          Close
        </Button>
      }
    >
      {loading && !warehouse ? (
        <p className="py-8 text-center text-sm text-slate-500">Loading warehouse…</p>
      ) : error ? (
        <Notice tone="danger" title="Could not load warehouse">{error}</Notice>
      ) : warehouse ? (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-2">
            <StatusBadge value={warehouse.status} />
            <span className="text-[11px] text-slate-500">
              {warehouse.occupied_capacity_teu} / {warehouse.total_capacity_teu} TEU occupied ·{" "}
              {formatPercent(warehouse.utilization_percent)} utilised
            </span>
          </div>

          <ProgressBar value={warehouse.utilization_percent} tone="accent" />

          <DetailGrid
            items={[
              { label: "Total capacity", value: `${warehouse.total_capacity_teu} TEU` },
              { label: "Occupied", value: `${warehouse.occupied_capacity_teu} TEU` },
              { label: "Available", value: `${warehouse.available_capacity_teu} TEU` },
              { label: "Utilisation", value: formatPercent(warehouse.utilization_percent) },
              { label: "Location", value: warehouse.location_description ?? "—" },
              { label: "Containers stored", value: warehouse.containers.length },
            ]}
          />

          <Tabs
            tabs={[
              { id: "overview", label: "Containers", count: warehouse.containers.length },
              { id: "incoming", label: "Incoming", count: incoming?.length ?? 0 },
              { id: "outgoing", label: "Outgoing", count: outgoing?.length ?? 0 },
            ]}
            active={tab}
            onChange={setTab}
          />

          {tab === "overview" ? (
            warehouse.containers.length === 0 ? (
              <p className="py-6 text-center text-xs text-slate-500">
                No containers are currently stored in this warehouse.
              </p>
            ) : (
              <div className="overflow-x-auto rounded-lg border border-slate-200">
                <table className="min-w-full text-left text-xs">
                  <thead className="bg-slate-50 text-[10px] uppercase tracking-wider text-slate-500">
                    <tr>
                      <th className="px-3 py-2">Container</th>
                      <th className="px-3 py-2">Size / type</th>
                      <th className="px-3 py-2">Weight</th>
                      <th className="px-3 py-2">Priority</th>
                      <th className="px-3 py-2">Location</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {warehouse.containers.map((container) => (
                      <tr key={container.container_id}>
                        <td className="px-3 py-2 font-mono font-semibold text-slate-700">
                          {container.container_number}
                        </td>
                        <td className="px-3 py-2 text-slate-600">
                          {container.container_size} · {humanize(container.container_type)}
                        </td>
                        <td className="px-3 py-2 tabular-nums text-slate-600">
                          {container.weight_tonnes} t
                        </td>
                        <td className="px-3 py-2">
                          <StatusBadge value={container.priority} />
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

          {tab === "incoming" ? (
            <MovementTable
              rows={incoming ?? []}
              empty="No containers have been moved into this warehouse."
            />
          ) : null}

          {tab === "outgoing" ? (
            <MovementTable
              rows={outgoing ?? []}
              empty="No containers have been moved out of this warehouse."
            />
          ) : null}
        </div>
      ) : null}
    </Modal>
  );
}

function MovementTable({
  rows,
  empty,
}: {
  rows: Array<{ event: { event_id: number; event_type: string; event_time: string; remarks: string | null }; container: { container_number: string } }>;
  empty: string;
}) {
  if (rows.length === 0) {
    return <p className="py-6 text-center text-xs text-slate-500">{empty}</p>;
  }
  return (
    <div className="overflow-x-auto rounded-lg border border-slate-200">
      <table className="min-w-full text-left text-xs">
        <thead className="bg-slate-50 text-[10px] uppercase tracking-wider text-slate-500">
          <tr>
            <th className="px-3 py-2">Container</th>
            <th className="px-3 py-2">Event</th>
            <th className="px-3 py-2">Time</th>
            <th className="px-3 py-2">Remarks</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          {rows.map((row) => (
            <tr key={row.event.event_id}>
              <td className="px-3 py-2 font-mono font-semibold text-slate-700">
                {row.container.container_number}
              </td>
              <td className="px-3 py-2">
                <StatusBadge value={row.event.event_type} label={humanize(row.event.event_type)} />
              </td>
              <td className="px-3 py-2 text-slate-600">
                {formatDateTime(row.event.event_time)}
              </td>
              <td className="px-3 py-2 text-slate-600">{row.event.remarks ?? "—"}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
