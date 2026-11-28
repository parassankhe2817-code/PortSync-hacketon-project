import { useMemo, useState, type FormEvent } from "react";
import {
  Eye,
  Play,
  Plus,
  RefreshCw,
  Square,
  XCircle,
} from "lucide-react";
import {
  cancelOperation,
  completeOperation,
  createOperation,
  getOperation,
  listOperations,
  startOperation,
  updateOperation,
} from "@/api/operations";
import { listAssignments } from "@/api/assignments";
import { listShips } from "@/api/ships";
import { listContainers } from "@/api/containers";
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
  Textarea,
  type Column as ColumnType,
} from "@/components/ui";
import {
  DEFAULT_PAGE_SIZE,
  OPERATION_STATUSES,
  OPERATION_TYPES,
} from "@/config/constants";
import { usePermissions } from "@/hooks/usePermissions";
import { useFetch, usePagedFetch } from "@/hooks/useFetch";
import { useLiveRevision } from "@/hooks/useLiveRevision";
import { useToast } from "@/hooks/useToast";
import { errorMessage, getFieldErrors } from "@/utils/errors";
import {
  formatDateTime,
  fromDateTimeInput,
  humanize,
  toDateTimeInput,
} from "@/utils/format";
import { paginationFromMeta } from "@/utils/pagination";
import type {
  Container,
  OperationCreateRequest,
  OperationStatus,
  OperationType,
  PortOperation,
  Ship,
} from "@/types";

export default function OperationsPage() {
  const { canOperate } = usePermissions();
  const toast = useToast();
  const revision = useLiveRevision();

  const [searchShip, setSearchShip] = useState("");
  const [status, setStatus] = useState("");
  const [type, setType] = useState("");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(DEFAULT_PAGE_SIZE);
  const [version, setVersion] = useState(0);

  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<PortOperation | null>(null);
  const [detailId, setDetailId] = useState<number | null>(null);
  const [cancelTarget, setCancelTarget] = useState<PortOperation | null>(null);
  const [busy, setBusy] = useState<number | null>(null);

  const {
    data: operations,
    meta,
    loading,
    error,
    refetch,
  } = usePagedFetch(
    () =>
      listOperations({
        page,
        page_size: pageSize,
        status: status as OperationStatus | "",
        ship_id: searchShip ? Number(searchShip) : undefined,
        operation_type: type as OperationType | "",
      }),
    `operations-${page}-${pageSize}-${status}-${searchShip}-${type}-${revision}-${version}`,
  );

  const { data: ships } = usePagedFetch(
    () => listShips({ page: 1, page_size: 100 }),
    `operations-ships-${revision}`,
  );
  const { data: containers } = usePagedFetch(
    () => listContainers({ page: 1, page_size: 100 }),
    `operations-containers-${revision}`,
  );

  const shipsById = useMemo(() => {
    const map = new Map<number, Ship>();
    (ships ?? []).forEach((ship) => map.set(ship.ship_id, ship));
    return map;
  }, [ships]);
  const containersById = useMemo(() => {
    const map = new Map<number, Container>();
    (containers ?? []).forEach((container) => map.set(container.container_id, container));
    return map;
  }, [containers]);

  const pagination = paginationFromMeta(meta, page, pageSize, operations?.length ?? 0);

  const afterChange = () => {
    setVersion((value) => value + 1);
    refetch();
  };

  const run = async (
    operation: PortOperation,
    action: () => Promise<unknown>,
    success: string,
  ) => {
    setBusy(operation.operation_id);
    try {
      await action();
      toast.success(success);
      afterChange();
    } catch (err) {
      toast.error("Operation action rejected", errorMessage(err));
    } finally {
      setBusy(null);
    }
  };

  const columns: ColumnType<PortOperation>[] = [
    {
      key: "operation",
      header: "Operation",
      sortValue: (row) => row.operation_id,
      render: (row) => (
        <div>
          <p className="font-semibold text-slate-800">
            #{row.operation_id} · {humanize(row.operation_type)}
          </p>
          <p className="text-[11px] text-slate-500">
            {shipsById.get(row.ship_id)?.ship_name ?? `Ship #${row.ship_id}`}
          </p>
        </div>
      ),
    },
    {
      key: "container",
      header: "Container",
      render: (row) => (
        <span className="font-mono text-[11px] text-slate-600">
          {row.container_id
            ? containersById.get(row.container_id)?.container_number ?? `#${row.container_id}`
            : "—"}
        </span>
      ),
    },
    {
      key: "progress",
      header: "Progress",
      sortValue: (row) => row.progress_percent,
      render: (row) => (
        <div className="w-28">
          <ProgressBar value={row.progress_percent} tone="accent" />
        </div>
      ),
    },
    {
      key: "status",
      header: "Status",
      sortValue: (row) => row.status,
      render: (row) => (
        <div className="flex flex-col gap-1">
          <StatusBadge value={row.status} />
          {row.is_delayed ? <StatusBadge value="DELAYED" label="Delayed" /> : null}
        </div>
      ),
    },
    {
      key: "window",
      header: "Scheduled window",
      render: (row) => (
        <span className="text-[11px] text-slate-600">
          {formatDateTime(row.scheduled_start)} → {formatDateTime(row.scheduled_end)}
        </span>
      ),
    },
    {
      key: "actual",
      header: "Actual",
      render: (row) => (
        <span className="text-[11px] text-slate-600">
          {formatDateTime(row.actual_start)} → {formatDateTime(row.actual_end)}
        </span>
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
            onClick={() => setDetailId(row.operation_id)}
            title="View operation"
          >
            <Eye className="h-4 w-4" />
          </button>
          {canOperate && (row.status === "PENDING" || row.status === "DELAYED") ? (
            <button
              type="button"
              className="rounded-lg p-1.5 text-emerald-600 hover:bg-emerald-50"
              onClick={() => void run(row, () => startOperation(row.operation_id), "Operation started")}
              disabled={busy === row.operation_id}
              title="Start operation"
            >
              <Play className="h-4 w-4" />
            </button>
          ) : null}
          {canOperate && (row.status === "IN_PROGRESS" || row.status === "DELAYED") ? (
            <button
              type="button"
              className="rounded-lg p-1.5 text-sky-600 hover:bg-sky-50"
              onClick={() =>
                void run(row, () => completeOperation(row.operation_id), "Operation completed")
              }
              disabled={busy === row.operation_id}
              title="Complete operation"
            >
              <Square className="h-4 w-4" />
            </button>
          ) : null}
          {canOperate && row.status !== "COMPLETED" && row.status !== "CANCELLED" ? (
            <button
              type="button"
              className="rounded-lg p-1.5 text-rose-600 hover:bg-rose-50"
              onClick={() => setCancelTarget(row)}
              title="Cancel operation"
            >
              <XCircle className="h-4 w-4" />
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
        title="Port operations"
        description="Progress percentage and delayed status are computed by the backend and displayed as-is."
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
              <Button
                size="sm"
                icon={<Plus className="h-4 w-4" />}
                onClick={() => {
                  setEditing(null);
                  setFormOpen(true);
                }}
              >
                New operation
              </Button>
            ) : null}
          </>
        }
      />

      <DataTable
        columns={columns}
        rows={operations ?? []}
        rowKey={(row) => row.operation_id}
        loading={loading}
        error={error}
        onRetry={refetch}
        onRowClick={(row) => setDetailId(row.operation_id)}
        emptyTitle="No operations match the filters"
        emptyDescription="Adjust the filters or create an operation for a ship."
        pagination={{
          page,
          pageSize,
          total: pagination.total,
          totalPages: pagination.total_pages,
          onPageChange: setPage,
        }}
        toolbar={
          <div className="flex flex-col gap-2 lg:flex-row lg:items-center">
            <Select
              aria-label="Ship filter"
              value={searchShip}
              onChange={(event) => {
                setSearchShip(event.target.value);
                setPage(1);
              }}
              className="lg:w-56"
            >
              <option value="">All ships</option>
              {(ships ?? []).map((ship) => (
                <option key={ship.ship_id} value={ship.ship_id}>
                  {ship.ship_name}
                </option>
              ))}
            </Select>
            <Select
              aria-label="Status"
              value={status}
              onChange={(event) => {
                setStatus(event.target.value);
                setPage(1);
              }}
              className="lg:w-44"
            >
              <option value="">All statuses</option>
              {OPERATION_STATUSES.map((value) => (
                <option key={value} value={value}>
                  {humanize(value)}
                </option>
              ))}
            </Select>
            <Select
              aria-label="Operation type"
              value={type}
              onChange={(event) => {
                setType(event.target.value);
                setPage(1);
              }}
              className="lg:w-44"
            >
              <option value="">All types</option>
              {OPERATION_TYPES.map((value) => (
                <option key={value} value={value}>
                  {humanize(value)}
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
              className="lg:w-32"
            >
              {[10, 20, 50, 100].map((value) => (
                <option key={value} value={value}>
                  {value} / page
                </option>
              ))}
            </Select>
          </div>
        }
      />

      {formOpen ? (
        <OperationFormModal
          operation={editing}
          ships={ships ?? []}
          containers={containers ?? []}
          onClose={() => setFormOpen(false)}
          onSaved={() => {
            setFormOpen(false);
            afterChange();
          }}
        />
      ) : null}

      {detailId ? (
        <OperationDetailModal
          operationId={detailId}
          version={version}
          shipsById={shipsById}
          containersById={containersById}
          onClose={() => setDetailId(null)}
          onChanged={afterChange}
        />
      ) : null}

      <ConfirmDialog
        open={Boolean(cancelTarget)}
        title="Cancel operation?"
        message={
          <>
            Operation #{cancelTarget?.operation_id} will be marked CANCELLED. This
            cannot be undone from the UI.
          </>
        }
        confirmLabel="Cancel operation"
        loading={busy !== null}
        onConfirm={async () => {
          if (!cancelTarget) return;
          await run(
            cancelTarget,
            () => cancelOperation(cancelTarget.operation_id),
            "Operation cancelled",
          );
          setCancelTarget(null);
        }}
        onClose={() => setCancelTarget(null)}
      />
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Form                                                                */
/* ------------------------------------------------------------------ */

function OperationFormModal({
  operation,
  ships,
  containers,
  onClose,
  onSaved,
}: {
  operation: PortOperation | null;
  ships: Ship[];
  containers: Container[];
  onClose: () => void;
  onSaved: () => void;
}) {
  const toast = useToast();
  const [shipId, setShipId] = useState(String(operation?.ship_id ?? ""));
  const [containerId, setContainerId] = useState(String(operation?.container_id ?? ""));
  const [type, setType] = useState<OperationType>(operation?.operation_type ?? "UNLOADING");
  const [description, setDescription] = useState(operation?.description ?? "");
  const [start, setStart] = useState(toDateTimeInput(operation?.scheduled_start));
  const [end, setEnd] = useState(toDateTimeInput(operation?.scheduled_end));
  const [status, setStatus] = useState<OperationStatus>(operation?.status ?? "PENDING");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const onSubmit = async (event: FormEvent) => {
    event.preventDefault();
    const next: Record<string, string> = {};
    if (!shipId) next.ship_id = "Select a ship.";
    if (start && end && new Date(end) <= new Date(start)) {
      next.scheduled_end = "Scheduled end must be after scheduled start.";
    }
    setErrors(next);
    if (Object.keys(next).length > 0) return;

    setSaving(true);
    setFormError(null);
    const payload: OperationCreateRequest = {
      ship_id: Number(shipId),
      container_id: containerId ? Number(containerId) : null,
      operation_type: type,
      description: description.trim() || null,
      scheduled_start: fromDateTimeInput(start),
      scheduled_end: fromDateTimeInput(end),
      status,
    };
    try {
      if (operation) {
        const { ship_id: _ignored, ...updatePayload } = payload;
        void _ignored;
        await updateOperation(operation.operation_id, updatePayload);
        toast.success("Operation updated", `Operation #${operation.operation_id} was saved.`);
      } else {
        await createOperation(payload);
        toast.success("Operation created", "The new operation was registered.");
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
      title={operation ? `Edit operation #${operation.operation_id}` : "Create a port operation"}
      description="Scheduled windows are validated by the backend against each other."
      size="lg"
      footer={
        <>
          <Button variant="outline" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button type="submit" form="operation-form" loading={saving}>
            {operation ? "Save operation" : "Create operation"}
          </Button>
        </>
      }
    >
      <form id="operation-form" className="space-y-4" onSubmit={onSubmit} noValidate>
        {formError ? <Notice tone="danger" title="Could not save operation">{formError}</Notice> : null}
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Ship" htmlFor="operation_ship" error={errors.ship_id} required>
            <Select
              id="operation_ship"
              value={shipId}
              disabled={Boolean(operation)}
              invalid={Boolean(errors.ship_id)}
              onChange={(event) => setShipId(event.target.value)}
            >
              <option value="">Select a ship…</option>
              {ships.map((ship) => (
                <option key={ship.ship_id} value={ship.ship_id}>
                  {ship.ship_name}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Operation type" htmlFor="operation_type" required>
            <Select
              id="operation_type"
              value={type}
              onChange={(event) => setType(event.target.value as OperationType)}
            >
              {OPERATION_TYPES.map((value) => (
                <option key={value} value={value}>
                  {humanize(value)}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Container (optional)" htmlFor="operation_container">
            <Select
              id="operation_container"
              value={containerId}
              onChange={(event) => setContainerId(event.target.value)}
            >
              <option value="">No container</option>
              {containers.map((container) => (
                <option key={container.container_id} value={container.container_id}>
                  {container.container_number}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Status" htmlFor="operation_status">
            <Select
              id="operation_status"
              value={status}
              onChange={(event) => setStatus(event.target.value as OperationStatus)}
            >
              {OPERATION_STATUSES.map((value) => (
                <option key={value} value={value}>
                  {humanize(value)}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Scheduled start (UTC)" htmlFor="operation_start">
            <Input
              id="operation_start"
              type="datetime-local"
              value={start}
              onChange={(event) => setStart(event.target.value)}
            />
          </Field>
          <Field label="Scheduled end (UTC)" htmlFor="operation_end" error={errors.scheduled_end}>
            <Input
              id="operation_end"
              type="datetime-local"
              value={end}
              invalid={Boolean(errors.scheduled_end)}
              onChange={(event) => setEnd(event.target.value)}
            />
          </Field>
          <Field label="Description" htmlFor="operation_description" className="sm:col-span-2">
            <Textarea
              id="operation_description"
              value={description}
              onChange={(event) => setDescription(event.target.value)}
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

function OperationDetailModal({
  operationId,
  version,
  shipsById,
  containersById,
  onClose,
  onChanged,
}: {
  operationId: number;
  version: number;
  shipsById: Map<number, Ship>;
  containersById: Map<number, Container>;
  onClose: () => void;
  onChanged: () => void;
}) {
  const { data: operation, loading, error } = useFetch<PortOperation>(
    async () => ({ data: await getOperation(operationId), meta: {}, message: "" }),
    `operation-detail-${operationId}-${version}`,
  );

  const { data: assignments } = usePagedFetch(
    () => listAssignments({ page: 1, page_size: 100, operation_id: operationId }),
    `operation-assignments-${operationId}-${version}`,
  );

  return (
    <Modal
      open
      onClose={onClose}
      title={operation ? `Operation #${operation.operation_id}` : `Operation #${operationId}`}
      description={
        operation ? `${humanize(operation.operation_type)} · ${shipsById.get(operation.ship_id)?.ship_name ?? ""}` : "Loading operation…"
      }
      size="lg"
      footer={
        <Button variant="outline" onClick={onClose}>
          Close
        </Button>
      }
    >
      {loading && !operation ? (
        <p className="py-8 text-center text-sm text-slate-500">Loading operation…</p>
      ) : error ? (
        <Notice tone="danger" title="Could not load operation">{error}</Notice>
      ) : operation ? (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-2">
            <StatusBadge value={operation.status} />
            {operation.is_delayed ? <StatusBadge value="DELAYED" label="Delayed" /> : null}
            <span className="text-[11px] text-slate-500">
              Progress {operation.progress_percent}%
            </span>
          </div>

          <DetailGrid
            items={[
              {
                label: "Ship",
                value: shipsById.get(operation.ship_id)?.ship_name ?? `#${operation.ship_id}`,
              },
              {
                label: "Container",
                value: operation.container_id
                  ? containersById.get(operation.container_id)?.container_number ?? `#${operation.container_id}`
                  : "—",
              },
              { label: "Type", value: humanize(operation.operation_type) },
              { label: "Description", value: operation.description ?? "—" },
              { label: "Scheduled start", value: formatDateTime(operation.scheduled_start) },
              { label: "Scheduled end", value: formatDateTime(operation.scheduled_end) },
              { label: "Actual start", value: formatDateTime(operation.actual_start) },
              { label: "Actual end", value: formatDateTime(operation.actual_end) },
            ]}
          />

          <ProgressBar value={operation.progress_percent} tone="accent" />

          <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
            Assigned resources
          </p>
          {(assignments ?? []).length === 0 ? (
            <p className="rounded-lg border border-dashed border-slate-300 px-3 py-6 text-center text-xs text-slate-500">
              No resource assignments for this operation yet.
            </p>
          ) : (
            <ul className="divide-y divide-slate-100 rounded-lg border border-slate-200">
              {(assignments ?? []).map((assignment) => (
                <li key={assignment.assignment_id} className="px-3 py-2.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-xs font-semibold text-slate-700">
                      {assignment.equipment?.equipment_name ?? `Equipment #${assignment.equipment_id}`}
                    </span>
                    <StatusBadge value={assignment.status} />
                    {assignment.driver ? (
                      <span className="text-[11px] text-slate-500">
                        Driver: {assignment.driver.driver_name}
                      </span>
                    ) : null}
                  </div>
                  <p className="mt-0.5 text-[11px] text-slate-500">
                    Score {assignment.allocation_score ?? "—"} · assigned{" "}
                    {formatDateTime(assignment.assigned_at)}
                  </p>
                </li>
              ))}
            </ul>
          )}
        </div>
      ) : null}
    </Modal>
  );
  void onChanged;
}
