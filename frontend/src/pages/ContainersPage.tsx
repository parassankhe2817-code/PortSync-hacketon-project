import { useMemo, useState, type FormEvent } from "react";
import {
  ArrowRightLeft,
  Eye,
  PackageCheck,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  Warehouse as WarehouseIcon,
} from "lucide-react";
import {
  assignContainerWarehouse,
  createContainer,
  deleteContainer,
  getContainer,
  listContainers,
  listReadyForDispatch,
  moveContainer,
  removeContainerWarehouse,
  updateContainer,
} from "@/api/containers";
import { listShips } from "@/api/ships";
import { listWarehouses } from "@/api/warehouses";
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
  Textarea,
  type Column,
} from "@/components/ui";
import {
  CONTAINER_SIZES,
  CONTAINER_STATUSES,
  CONTAINER_TYPES,
  DEFAULT_PAGE_SIZE,
  PRIORITIES,
} from "@/config/constants";
import { usePermissions } from "@/hooks/usePermissions";
import { useFetch, usePagedFetch } from "@/hooks/useFetch";
import { useDebouncedValue } from "@/hooks/useDebouncedValue";
import { useLiveRevision } from "@/hooks/useLiveRevision";
import { useToast } from "@/hooks/useToast";
import { errorMessage, getFieldErrors } from "@/utils/errors";
import {
  formatDateTime,
  formatTonnes,
  humanize,
} from "@/utils/format";
import { paginationFromMeta } from "@/utils/pagination";
import type {
  Container,
  ContainerCreateRequest,
  ContainerDetail,
  ContainerEventType,
  ContainerSize,
  ContainerStatus,
  ContainerType,
  Priority,
  Ship,
  Warehouse,
} from "@/types";

type TabId = "containers" | "ready";

const EVENT_TYPES: ContainerEventType[] = [
  "ARRIVED",
  "UNLOADED",
  "MOVED",
  "STORED",
  "LOADED",
  "DISPATCHED",
  "DELIVERED",
  "INSPECTED",
  "STATUS_CHANGED",
];

export default function ContainersPage() {
  const { canOperate, canDelete } = usePermissions();
  const toast = useToast();
  const revision = useLiveRevision();
  const [tab, setTab] = useState<TabId>("containers");

  const [search, setSearch] = useState("");
  const debouncedSearch = useDebouncedValue(search);
  const [status, setStatus] = useState("");
  const [priority, setPriority] = useState("");
  const [type, setType] = useState("");
  const [shipId, setShipId] = useState("");
  const [warehouseId, setWarehouseId] = useState("");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(DEFAULT_PAGE_SIZE);
  const [readyPage, setReadyPage] = useState(1);
  const [version, setVersion] = useState(0);

  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<Container | null>(null);
  const [detailId, setDetailId] = useState<number | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Container | null>(null);
  const [deleting, setDeleting] = useState(false);

  const { data: ships } = usePagedFetch(
    () => listShips({ page: 1, page_size: 100 }),
    `containers-ships-${revision}`,
  );
  const { data: warehouses } = usePagedFetch(
    () => listWarehouses({ page: 1, page_size: 100 }),
    `containers-warehouses-${revision}`,
  );

  const shipsById = useMemo(() => {
    const map = new Map<number, Ship>();
    (ships ?? []).forEach((ship) => map.set(ship.ship_id, ship));
    return map;
  }, [ships]);
  const warehousesById = useMemo(() => {
    const map = new Map<number, Warehouse>();
    (warehouses ?? []).forEach((warehouse) => map.set(warehouse.warehouse_id, warehouse));
    return map;
  }, [warehouses]);

  const {
    data: containers,
    meta,
    loading,
    error,
    refetch,
  } = usePagedFetch(
    () =>
      listContainers({
        page,
        page_size: pageSize,
        search: debouncedSearch,
        status: status as ContainerStatus | "",
        priority: priority as Priority | "",
        container_type: type as ContainerType | "",
        ship_id: shipId ? Number(shipId) : undefined,
        warehouse_id: warehouseId ? Number(warehouseId) : undefined,
      }),
    `containers-${page}-${pageSize}-${debouncedSearch}-${status}-${priority}-${type}-${shipId}-${warehouseId}-${revision}-${version}`,
  );

  const {
    data: ready,
    meta: readyMeta,
    loading: readyLoading,
    error: readyError,
    refetch: refetchReady,
  } = usePagedFetch(
    () => listReadyForDispatch(readyPage, pageSize),
    `containers-ready-${readyPage}-${pageSize}-${revision}-${version}`,
  );

  const pagination = paginationFromMeta(meta, page, pageSize, containers?.length ?? 0);
  const readyPagination = paginationFromMeta(
    readyMeta,
    readyPage,
    pageSize,
    ready?.length ?? 0,
  );

  const afterChange = () => {
    setVersion((value) => value + 1);
    refetch();
    refetchReady();
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await deleteContainer(deleteTarget.container_id);
      toast.success("Container deleted", `${deleteTarget.container_number} was removed.`);
      setDeleteTarget(null);
      afterChange();
    } catch (err) {
      toast.error("Container not deleted", errorMessage(err));
    } finally {
      setDeleting(false);
    }
  };

  const columns: Column<Container>[] = [
    {
      key: "container_number",
      header: "Container",
      sortValue: (row) => row.container_number,
      render: (row) => (
        <div>
          <p className="font-mono text-xs font-semibold text-slate-800">
            {row.container_number}
          </p>
          <p className="text-[11px] text-slate-500">
            {row.container_size} · {humanize(row.container_type)}
          </p>
        </div>
      ),
    },
    {
      key: "ship",
      header: "Ship",
      render: (row) => (
        <span className="text-xs text-slate-600">
          {row.ship_id ? shipsById.get(row.ship_id)?.ship_name ?? `#${row.ship_id}` : "—"}
        </span>
      ),
    },
    {
      key: "warehouse",
      header: "Warehouse",
      render: (row) => (
        <span className="text-xs text-slate-600">
          {row.warehouse_id
            ? warehousesById.get(row.warehouse_id)?.warehouse_name ?? `#${row.warehouse_id}`
            : "—"}
        </span>
      ),
    },
    {
      key: "weight",
      header: "Weight",
      sortValue: (row) => row.weight_tonnes,
      render: (row) => (
        <span className="text-xs tabular-nums text-slate-600">
          {formatTonnes(row.weight_tonnes)}
        </span>
      ),
    },
    {
      key: "priority",
      header: "Priority",
      sortValue: (row) => row.priority,
      render: (row) => <StatusBadge value={row.priority} />,
    },
    {
      key: "status",
      header: "Status",
      sortValue: (row) => row.status,
      render: (row) => <StatusBadge value={row.status} />,
    },
    {
      key: "location",
      header: "Location",
      render: (row) => (
        <span className="text-xs text-slate-600">{row.current_location ?? "—"}</span>
      ),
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
            onClick={() => setDetailId(row.container_id)}
            title="View container"
          >
            <Eye className="h-4 w-4" />
          </button>
          {canOperate ? (
            <button
              type="button"
              className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-800"
              onClick={() => {
                setEditing(row);
                setFormOpen(true);
              }}
              title="Edit container"
            >
              <Pencil className="h-4 w-4" />
            </button>
          ) : null}
          {canDelete ? (
            <button
              type="button"
              className="rounded-lg p-1.5 text-rose-500 hover:bg-rose-50"
              onClick={() => setDeleteTarget(row)}
              title="Delete container"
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
        eyebrow="Assets"
        title="Containers"
        description="Track containers from vessel discharge through yard and warehouse storage to road dispatch."
        actions={
          <>
            <Button
              variant="outline"
              size="sm"
              icon={<RefreshCw className="h-3.5 w-3.5" />}
              onClick={() => {
                refetch();
                refetchReady();
              }}
              loading={loading || readyLoading}
            >
              Refresh
            </Button>
            {canOperate ? (
              <Button
                size="sm"
                icon={<Plus className="h-4 w-4" />}
                onClick={() => {
                  setEditing(null);
                  setFormOpen(true);
                }}
              >
                Add container
              </Button>
            ) : null}
          </>
        }
      />

      <Tabs
        tabs={[
          { id: "containers", label: "All containers", count: pagination.total },
          { id: "ready", label: "Ready for dispatch", count: readyPagination.total },
        ]}
        active={tab}
        onChange={(id) => setTab(id as TabId)}
      />

      {tab === "containers" ? (
        <DataTable
          columns={columns}
          rows={containers ?? []}
          rowKey={(row) => row.container_id}
          loading={loading}
          error={error}
          onRetry={refetch}
          onRowClick={(row) => setDetailId(row.container_id)}
          emptyTitle="No containers match the filters"
          emptyDescription="Adjust the search or filters, or add a container."
          pagination={{
            page,
            pageSize,
            total: pagination.total,
            totalPages: pagination.total_pages,
            onPageChange: setPage,
          }}
          toolbar={
            <div className="space-y-2">
              <div className="relative">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <Input
                  className="pl-9"
                  placeholder="Search by container number, ship or warehouse…"
                  value={search}
                  onChange={(event) => {
                    setSearch(event.target.value);
                    setPage(1);
                  }}
                />
              </div>
              <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-6">
                <Select
                  aria-label="Status"
                  value={status}
                  onChange={(event) => {
                    setStatus(event.target.value);
                    setPage(1);
                  }}
                >
                  <option value="">All statuses</option>
                  {CONTAINER_STATUSES.map((value) => (
                    <option key={value} value={value}>
                      {humanize(value)}
                    </option>
                  ))}
                </Select>
                <Select
                  aria-label="Priority"
                  value={priority}
                  onChange={(event) => {
                    setPriority(event.target.value);
                    setPage(1);
                  }}
                >
                  <option value="">All priorities</option>
                  {PRIORITIES.map((value) => (
                    <option key={value} value={value}>
                      {humanize(value)}
                    </option>
                  ))}
                </Select>
                <Select
                  aria-label="Container type"
                  value={type}
                  onChange={(event) => {
                    setType(event.target.value);
                    setPage(1);
                  }}
                >
                  <option value="">All types</option>
                  {CONTAINER_TYPES.map((value) => (
                    <option key={value} value={value}>
                      {humanize(value)}
                    </option>
                  ))}
                </Select>
                <Select
                  aria-label="Ship"
                  value={shipId}
                  onChange={(event) => {
                    setShipId(event.target.value);
                    setPage(1);
                  }}
                >
                  <option value="">All ships</option>
                  {(ships ?? []).map((ship) => (
                    <option key={ship.ship_id} value={ship.ship_id}>
                      {ship.ship_name}
                    </option>
                  ))}
                </Select>
                <Select
                  aria-label="Warehouse"
                  value={warehouseId}
                  onChange={(event) => {
                    setWarehouseId(event.target.value);
                    setPage(1);
                  }}
                >
                  <option value="">All warehouses</option>
                  {(warehouses ?? []).map((warehouse) => (
                    <option key={warehouse.warehouse_id} value={warehouse.warehouse_id}>
                      {warehouse.warehouse_name}
                    </option>
                  ))}
                </Select>
                <Select
                  aria-label="Rows per page"
                  value={String(pageSize)}
                  onChange={(event) => {
                    setPageSize(Number(event.target.value));
                    setPage(1);
                  }}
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
      ) : (
        <div className="space-y-3">
          <Notice tone="info" title="Backend-selected containers">
            This list comes from GET /api/containers/ready-for-dispatch. Create the
            actual road dispatch on the Dispatch page.
          </Notice>
          <DataTable
            columns={[
              {
                key: "container_number",
                header: "Container",
                render: (row) => (
                  <span className="font-mono text-xs font-semibold text-slate-800">
                    {row.container_number}
                  </span>
                ),
              },
              {
                key: "type",
                header: "Size / type",
                render: (row) => (
                  <span className="text-xs text-slate-600">
                    {row.container_size} · {humanize(row.container_type)}
                  </span>
                ),
              },
              {
                key: "weight",
                header: "Weight",
                render: (row) => (
                  <span className="text-xs tabular-nums text-slate-600">
                    {formatTonnes(row.weight_tonnes)}
                  </span>
                ),
              },
              {
                key: "priority",
                header: "Priority",
                render: (row) => <StatusBadge value={row.priority} />,
              },
              {
                key: "location",
                header: "Location",
                render: (row) => (
                  <span className="text-xs text-slate-600">
                    {row.current_location ?? "—"}
                  </span>
                ),
              },
              {
                key: "status",
                header: "Status",
                render: (row) => <StatusBadge value={row.status} />,
              },
            ]}
            rows={ready ?? []}
            rowKey={(row) => row.container_id}
            loading={readyLoading}
            error={readyError}
            onRetry={refetchReady}
            emptyTitle="No containers ready for dispatch"
            emptyDescription="The backend reports no containers currently eligible for road dispatch."
            pagination={{
              page: readyPage,
              pageSize,
              total: readyPagination.total,
              totalPages: readyPagination.total_pages,
              onPageChange: setReadyPage,
            }}
          />
        </div>
      )}

      {formOpen ? (
        <ContainerFormModal
          container={editing}
          ships={ships ?? []}
          warehouses={warehouses ?? []}
          onClose={() => setFormOpen(false)}
          onSaved={() => {
            setFormOpen(false);
            afterChange();
          }}
        />
      ) : null}

      {detailId ? (
        <ContainerDetailModal
          containerId={detailId}
          version={version}
          ships={ships ?? []}
          warehouses={warehouses ?? []}
          onClose={() => setDetailId(null)}
          onChanged={afterChange}
          onDelete={(container) => {
            setDetailId(null);
            setDeleteTarget(container);
          }}
        />
      ) : null}

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete container?"
        message={
          <>
            <strong>{deleteTarget?.container_number}</strong> will be deleted. The
            backend refuses deletion when the container is referenced by a dispatch
            or other records.
          </>
        }
        confirmLabel="Delete container"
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

function ContainerFormModal({
  container,
  ships,
  warehouses,
  onClose,
  onSaved,
}: {
  container: Container | null;
  ships: Ship[];
  warehouses: Warehouse[];
  onClose: () => void;
  onSaved: () => void;
}) {
  const toast = useToast();
  const [number, setNumber] = useState(container?.container_number ?? "");
  const [shipId, setShipId] = useState(String(container?.ship_id ?? ""));
  const [warehouseId, setWarehouseId] = useState(String(container?.warehouse_id ?? ""));
  const [size, setSize] = useState<ContainerSize>(container?.container_size ?? "20FT");
  const [type, setType] = useState<ContainerType>(container?.container_type ?? "GENERAL");
  const [weight, setWeight] = useState(String(container?.weight_tonnes ?? ""));
  const [priority, setPriority] = useState<Priority>(container?.priority ?? "NORMAL");
  const [location, setLocation] = useState(container?.current_location ?? "");
  const [status, setStatus] = useState<ContainerStatus>(container?.status ?? "ON_SHIP");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const onSubmit = async (event: FormEvent) => {
    event.preventDefault();
    const next: Record<string, string> = {};
    if (!container && number.trim().length < 4) {
      next.container_number = "Container number must be at least 4 characters.";
    }
    if (!weight || Number(weight) <= 0) {
      next.weight_tonnes = "Weight must be greater than zero.";
    }
    setErrors(next);
    if (Object.keys(next).length > 0) return;

    setSaving(true);
    setFormError(null);
    const payload: ContainerCreateRequest = {
      container_number: number.trim(),
      ship_id: shipId ? Number(shipId) : null,
      warehouse_id: warehouseId ? Number(warehouseId) : null,
      container_size: size,
      container_type: type,
      weight_tonnes: Number(weight),
      priority,
      current_location: location.trim() || null,
      status,
    };
    try {
      if (container) {
        await updateContainer(container.container_id, {
          ship_id: payload.ship_id,
          warehouse_id: payload.warehouse_id,
          container_size: payload.container_size,
          container_type: payload.container_type,
          weight_tonnes: payload.weight_tonnes,
          priority: payload.priority,
          current_location: payload.current_location,
          status: payload.status,
        });
        toast.success("Container updated", `${payload.container_number} was saved.`);
      } else {
        await createContainer(payload);
        toast.success("Container created", `${payload.container_number} was added.`);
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
      title={container ? `Edit ${container.container_number}` : "Add a container"}
      description="Container numbers must be unique. Warehouse capacity is validated by the backend."
      size="lg"
      footer={
        <>
          <Button variant="outline" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button type="submit" form="container-form" loading={saving}>
            {container ? "Save container" : "Create container"}
          </Button>
        </>
      }
    >
      <form id="container-form" className="space-y-4" onSubmit={onSubmit} noValidate>
        {formError ? <Notice tone="danger" title="Could not save container">{formError}</Notice> : null}
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Container number" htmlFor="container_number" error={errors.container_number} required>
            <Input
              id="container_number"
              className="font-mono"
              value={number}
              disabled={Boolean(container)}
              invalid={Boolean(errors.container_number)}
              onChange={(event) => setNumber(event.target.value)}
            />
          </Field>
          <Field label="Weight (tonnes)" htmlFor="weight" error={errors.weight_tonnes} required>
            <Input
              id="weight"
              type="number"
              min={0.1}
              step="0.1"
              value={weight}
              invalid={Boolean(errors.weight_tonnes)}
              onChange={(event) => setWeight(event.target.value)}
            />
          </Field>
          <Field label="Ship" htmlFor="container_ship">
            <Select id="container_ship" value={shipId} onChange={(event) => setShipId(event.target.value)}>
              <option value="">No ship</option>
              {ships.map((ship) => (
                <option key={ship.ship_id} value={ship.ship_id}>
                  {ship.ship_name}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Warehouse" htmlFor="container_warehouse">
            <Select
              id="container_warehouse"
              value={warehouseId}
              onChange={(event) => setWarehouseId(event.target.value)}
            >
              <option value="">No warehouse</option>
              {warehouses.map((warehouse) => (
                <option key={warehouse.warehouse_id} value={warehouse.warehouse_id}>
                  {warehouse.warehouse_name} ({warehouse.available_capacity_teu} TEU free)
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Size" htmlFor="container_size">
            <Select
              id="container_size"
              value={size}
              onChange={(event) => setSize(event.target.value as ContainerSize)}
            >
              {CONTAINER_SIZES.map((value) => (
                <option key={value} value={value}>
                  {value}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Type" htmlFor="container_type">
            <Select
              id="container_type"
              value={type}
              onChange={(event) => setType(event.target.value as ContainerType)}
            >
              {CONTAINER_TYPES.map((value) => (
                <option key={value} value={value}>
                  {humanize(value)}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Priority" htmlFor="container_priority">
            <Select
              id="container_priority"
              value={priority}
              onChange={(event) => setPriority(event.target.value as Priority)}
            >
              {PRIORITIES.map((value) => (
                <option key={value} value={value}>
                  {humanize(value)}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Status" htmlFor="container_status">
            <Select
              id="container_status"
              value={status}
              onChange={(event) => setStatus(event.target.value as ContainerStatus)}
            >
              {CONTAINER_STATUSES.map((value) => (
                <option key={value} value={value}>
                  {humanize(value)}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Current location" htmlFor="container_location" className="sm:col-span-2">
            <Input
              id="container_location"
              value={location}
              onChange={(event) => setLocation(event.target.value)}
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

function ContainerDetailModal({
  containerId,
  version,
  ships,
  warehouses,
  onClose,
  onChanged,
  onDelete,
}: {
  containerId: number;
  version: number;
  ships: Ship[];
  warehouses: Warehouse[];
  onClose: () => void;
  onChanged: () => void;
  onDelete: (container: Container) => void;
}) {
  const { canOperate, canDelete } = usePermissions();
  const toast = useToast();
  const [tab, setTab] = useState("overview");
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  const { data: container, loading, error, refetch } = useFetch<ContainerDetail>(
    async () => ({ data: await getContainer(containerId), meta: {}, message: "" }),
    `container-detail-${containerId}-${version}`,
  );

  const [moveStatus, setMoveStatus] = useState<ContainerStatus>("IN_YARD");
  const [moveLocation, setMoveLocation] = useState("");
  const [moveEvent, setMoveEvent] = useState<ContainerEventType>("MOVED");
  const [moveRemarks, setMoveRemarks] = useState("");
  const [warehouseId, setWarehouseId] = useState("");
  const [warehouseRemarks, setWarehouseRemarks] = useState("");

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

  const shipsById = useMemo(() => {
    const map = new Map<number, Ship>();
    ships.forEach((ship) => map.set(ship.ship_id, ship));
    return map;
  }, [ships]);

  return (
    <Modal
      open
      onClose={onClose}
      title={container ? container.container_number : `Container #${containerId}`}
      description="Movement history is recorded by the backend as container events."
      size="xl"
      footer={
        <>
          <Button variant="outline" onClick={onClose}>
            Close
          </Button>
          {container && canDelete ? (
            <Button variant="danger" icon={<Trash2 className="h-4 w-4" />} onClick={() => onDelete(container)}>
              Delete
            </Button>
          ) : null}
        </>
      }
    >
      {loading && !container ? (
        <p className="py-8 text-center text-sm text-slate-500">Loading container…</p>
      ) : error ? (
        <Notice tone="danger" title="Could not load container">{error}</Notice>
      ) : container ? (
        <div className="space-y-4">
          {actionError ? (
            <Notice tone="danger" title="Action rejected by the backend">{actionError}</Notice>
          ) : null}

          <div className="flex flex-wrap items-center gap-2">
            <StatusBadge value={container.status} />
            <StatusBadge value={container.priority} />
            <span className="text-[11px] text-slate-500">
              {container.container_size} · {humanize(container.container_type)} ·{" "}
              {formatTonnes(container.weight_tonnes)} · {container.teu} TEU
            </span>
          </div>

          <Tabs
            tabs={[
              { id: "overview", label: "Overview", count: container.events.length },
              { id: "move", label: "Move" },
              { id: "warehouse", label: "Warehouse" },
            ]}
            active={tab}
            onChange={setTab}
          />

          {tab === "overview" ? (
            <div className="space-y-4">
              <DetailGrid
                items={[
                  {
                    label: "Ship",
                    value: container.ship_id
                      ? shipsById.get(container.ship_id)?.ship_name ?? `#${container.ship_id}`
                      : "—",
                  },
                  {
                    label: "Warehouse",
                    value: container.warehouse_id
                      ? warehouses.find((w) => w.warehouse_id === container.warehouse_id)
                          ?.warehouse_name ?? `#${container.warehouse_id}`
                      : "—",
                  },
                  { label: "Current location", value: container.current_location ?? "—" },
                  { label: "Created", value: formatDateTime(container.created_at) },
                ]}
              />

              <div className="overflow-x-auto rounded-lg border border-slate-200">
                <table className="min-w-full text-left text-xs">
                  <thead className="bg-slate-50 text-[10px] uppercase tracking-wider text-slate-500">
                    <tr>
                      <th className="px-3 py-2">Event</th>
                      <th className="px-3 py-2">From</th>
                      <th className="px-3 py-2">To</th>
                      <th className="px-3 py-2">Time</th>
                      <th className="px-3 py-2">Remarks</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {container.events.length === 0 ? (
                      <tr>
                        <td colSpan={5} className="px-3 py-6 text-center text-slate-500">
                          No movement events recorded.
                        </td>
                      </tr>
                    ) : (
                      container.events.map((event) => (
                        <tr key={event.event_id}>
                          <td className="px-3 py-2">
                            <StatusBadge value={event.event_type} label={humanize(event.event_type)} />
                          </td>
                          <td className="px-3 py-2 text-slate-600">
                            {event.previous_location ?? "—"}
                          </td>
                          <td className="px-3 py-2 text-slate-600">
                            {event.new_location ?? "—"}
                          </td>
                          <td className="px-3 py-2 text-slate-600">
                            {formatDateTime(event.event_time)}
                          </td>
                          <td className="px-3 py-2 text-slate-600">
                            {event.remarks ?? "—"}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          ) : null}

          {tab === "move" ? (
            canOperate ? (
              <div className="space-y-3 rounded-xl border border-slate-200 bg-slate-50 p-4">
                <div className="grid gap-3 sm:grid-cols-2">
                  <Field label="New status" htmlFor="move_status">
                    <Select
                      id="move_status"
                      value={moveStatus}
                      onChange={(event) => setMoveStatus(event.target.value as ContainerStatus)}
                    >
                      {CONTAINER_STATUSES.map((value) => (
                        <option key={value} value={value}>
                          {humanize(value)}
                        </option>
                      ))}
                    </Select>
                  </Field>
                  <Field label="Event type" htmlFor="move_event">
                    <Select
                      id="move_event"
                      value={moveEvent}
                      onChange={(event) => setMoveEvent(event.target.value as ContainerEventType)}
                    >
                      {EVENT_TYPES.map((value) => (
                        <option key={value} value={value}>
                          {humanize(value)}
                        </option>
                      ))}
                    </Select>
                  </Field>
                  <Field label="New location" htmlFor="move_location" className="sm:col-span-2">
                    <Input
                      id="move_location"
                      placeholder="e.g. Yard block B / Gate 2"
                      value={moveLocation}
                      onChange={(event) => setMoveLocation(event.target.value)}
                    />
                  </Field>
                  <Field label="Remarks" htmlFor="move_remarks" className="sm:col-span-2">
                    <Textarea
                      id="move_remarks"
                      value={moveRemarks}
                      onChange={(event) => setMoveRemarks(event.target.value)}
                    />
                  </Field>
                </div>
                <Button
                  loading={busy}
                  icon={<ArrowRightLeft className="h-4 w-4" />}
                  onClick={() =>
                    run(
                      () =>
                        moveContainer(container.container_id, {
                          status: moveStatus,
                          current_location: moveLocation.trim() || null,
                          event_type: moveEvent,
                          remarks: moveRemarks.trim() || null,
                        }),
                      "Container moved",
                    )
                  }
                >
                  Record movement
                </Button>
              </div>
            ) : (
              <Notice tone="info" title="Read-only">
                Your role cannot move containers.
              </Notice>
            )
          ) : null}

          {tab === "warehouse" ? (
            canOperate ? (
              <div className="space-y-4">
                <div className="space-y-3 rounded-xl border border-slate-200 bg-slate-50 p-4">
                  <Field label="Assign to warehouse" htmlFor="assign_warehouse">
                    <Select
                      id="assign_warehouse"
                      value={warehouseId}
                      onChange={(event) => setWarehouseId(event.target.value)}
                    >
                      <option value="">Select a warehouse…</option>
                      {warehouses.map((warehouse) => (
                        <option key={warehouse.warehouse_id} value={warehouse.warehouse_id}>
                          {warehouse.warehouse_name} · {warehouse.available_capacity_teu} TEU free
                        </option>
                      ))}
                    </Select>
                  </Field>
                  <Field label="Remarks" htmlFor="warehouse_remarks">
                    <Input
                      id="warehouse_remarks"
                      value={warehouseRemarks}
                      onChange={(event) => setWarehouseRemarks(event.target.value)}
                    />
                  </Field>
                  <div className="flex flex-wrap gap-2">
                    <Button
                      loading={busy}
                      disabled={!warehouseId}
                      icon={<WarehouseIcon className="h-4 w-4" />}
                      onClick={() =>
                        run(
                          () =>
                            assignContainerWarehouse(container.container_id, {
                              warehouse_id: Number(warehouseId),
                              remarks: warehouseRemarks.trim() || null,
                            }),
                          "Container assigned to warehouse",
                        )
                      }
                    >
                      Assign warehouse
                    </Button>
                    <Button
                      variant="outline"
                      loading={busy}
                      onClick={() =>
                        run(
                          () => removeContainerWarehouse(container.container_id),
                          "Container removed from warehouse",
                        )
                      }
                    >
                      Remove from warehouse
                    </Button>
                  </div>
                </div>
                <p className="text-[11px] leading-relaxed text-slate-500">
                  Warehouse capacity is enforced by the backend. If the target
                  warehouse has insufficient free TEU, the request is rejected and
                  the message appears above.
                </p>
              </div>
            ) : (
              <Notice tone="info" title="Read-only">
                Your role cannot change warehouse assignments.
              </Notice>
            )
          ) : null}

          {tab === "overview" && !canOperate ? (
            <p className="flex items-center gap-1.5 text-[11px] text-slate-400">
              <PackageCheck className="h-3.5 w-3.5" /> Read-only view for your role.
            </p>
          ) : null}
        </div>
      ) : null}
    </Modal>
  );
}
