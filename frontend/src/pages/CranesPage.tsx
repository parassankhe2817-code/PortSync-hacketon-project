import { useMemo, useState, type FormEvent } from "react";
import {
  ClipboardCheck,
  Construction,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  Wrench,
} from "lucide-react";
import {
  assignCrane,
  createCrane,
  deleteCrane,
  listCranes,
  updateCrane,
} from "@/api/cranes";
import { getCraneUtilization } from "@/api/dashboard";
import { listDocks } from "@/api/docks";
import { listOperations } from "@/api/operations";
import {
  Button,
  ConfirmDialog,
  DataTable,
  Field,
  Input,
  Modal,
  Notice,
  PageHeader,
  ProgressBar,
  Select,
  StatusBadge,
  type Column,
} from "@/components/ui";
import {
  CRANE_KINDS,
  DEFAULT_PAGE_SIZE,
  EQUIPMENT_STATUSES,
} from "@/config/constants";
import { usePermissions } from "@/hooks/usePermissions";
import { useFetch, usePagedFetch } from "@/hooks/useFetch";
import { useDebouncedValue } from "@/hooks/useDebouncedValue";
import { useLiveRevision } from "@/hooks/useLiveRevision";
import { useToast } from "@/hooks/useToast";
import { errorMessage, getFieldErrors } from "@/utils/errors";
import {
  formatDate,
  formatDateTime,
  formatTonnes,
  humanize,
} from "@/utils/format";
import { paginationFromMeta } from "@/utils/pagination";
import type {
  Crane,
  CraneKind,
  Dock,
  EquipmentStatus,
  PortOperation,
  CraneUtilizationItem,
} from "@/types";

export default function CranesPage() {
  const { canManageAssets, canApprove } = usePermissions();
  const toast = useToast();
  const revision = useLiveRevision();

  const [search, setSearch] = useState("");
  const debouncedSearch = useDebouncedValue(search);
  const [status, setStatus] = useState("");
  const [minCapacity, setMinCapacity] = useState("");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(DEFAULT_PAGE_SIZE);
  const [version, setVersion] = useState(0);

  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<Crane | null>(null);
  const [assignTarget, setAssignTarget] = useState<Crane | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Crane | null>(null);
  const [deleting, setDeleting] = useState(false);

  const {
    data: cranes,
    meta,
    loading,
    error,
    refetch,
  } = usePagedFetch(
    () =>
      listCranes({
        page,
        page_size: pageSize,
        search: debouncedSearch,
        status: status as EquipmentStatus | "",
        min_capacity: minCapacity ? Number(minCapacity) : undefined,
      }),
    `cranes-${page}-${pageSize}-${debouncedSearch}-${status}-${minCapacity}-${revision}-${version}`,
  );

  const { data: utilisation } = useFetch<CraneUtilizationItem[]>(
    async () => ({ data: await getCraneUtilization(7), meta: {}, message: "" }),
    `crane-util-${revision}`,
  );
  const { data: docks } = usePagedFetch(
    () => listDocks({ page: 1, page_size: 100 }),
    `crane-docks-${revision}`,
  );

  const docksById = useMemo(() => {
    const map = new Map<number, Dock>();
    (docks ?? []).forEach((dock) => map.set(dock.dock_id, dock));
    return map;
  }, [docks]);

  const utilisationById = useMemo(() => {
    const map = new Map<number, number>();
    (utilisation ?? []).forEach((item) =>
      map.set(item.equipment_id, item.utilization_percent),
    );
    return map;
  }, [utilisation]);

  const pagination = paginationFromMeta(meta, page, pageSize, cranes?.length ?? 0);

  const afterChange = () => {
    setVersion((value) => value + 1);
    refetch();
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await deleteCrane(deleteTarget.equipment_id);
      toast.success("Crane deleted", `${deleteTarget.equipment_name} was removed.`);
      setDeleteTarget(null);
      afterChange();
    } catch (err) {
      toast.error("Crane not deleted", errorMessage(err));
    } finally {
      setDeleting(false);
    }
  };

  const columns: Column<Crane>[] = [
    {
      key: "equipment",
      header: "Crane",
      sortValue: (crane) => crane.equipment_name,
      render: (crane) => (
        <div className="flex items-center gap-2.5">
          <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-cyan-50 text-cyan-700">
            <Construction className="h-4 w-4" />
          </span>
          <div>
            <p className="font-semibold text-slate-800">{crane.equipment_name}</p>
            <p className="font-mono text-[11px] text-slate-500">{crane.equipment_code}</p>
          </div>
        </div>
      ),
    },
    {
      key: "crane_kind",
      header: "Kind",
      sortValue: (crane) => crane.crane_kind,
      render: (crane) => (
        <span className="text-xs text-slate-600">{humanize(crane.crane_kind)}</span>
      ),
    },
    {
      key: "dock",
      header: "Dock",
      render: (crane) => (
        <span className="text-xs text-slate-600">
          {crane.dock_id
            ? docksById.get(crane.dock_id)?.dock_name ?? `#${crane.dock_id}`
            : "Unassigned"}
        </span>
      ),
    },
    {
      key: "capacity",
      header: "Lifting capacity",
      sortValue: (crane) => crane.lifting_capacity_tonnes,
      render: (crane) => (
        <span className="text-xs tabular-nums text-slate-600">
          {formatTonnes(crane.lifting_capacity_tonnes)}
        </span>
      ),
    },
    {
      key: "health",
      header: "Health",
      sortValue: (crane) => crane.health_score,
      render: (crane) => (
        <div className="w-28">
          <ProgressBar
            value={crane.health_score}
            tone={
              crane.health_score >= 80
                ? "emerald"
                : crane.health_score >= 50
                  ? "amber"
                  : "rose"
            }
          />
        </div>
      ),
    },
    {
      key: "utilisation",
      header: "Utilisation (7d)",
      sortValue: (crane) => utilisationById.get(crane.equipment_id) ?? 0,
      render: (crane) => {
        const value = utilisationById.get(crane.equipment_id);
        return (
          <span className="text-xs tabular-nums text-slate-600">
            {value === undefined ? "—" : `${value.toFixed(1)}%`}
          </span>
        );
      },
    },
    {
      key: "status",
      header: "Status",
      sortValue: (crane) => crane.status,
      render: (crane) => <StatusBadge value={crane.status} />,
    },
    {
      key: "last_maintenance",
      header: "Last maintenance",
      sortValue: (crane) => crane.last_maintenance ?? "",
      render: (crane) => (
        <span className="text-[11px] text-slate-600">
          {formatDate(crane.last_maintenance)}
        </span>
      ),
    },
    {
      key: "actions",
      header: "",
      className: "text-right",
      render: (crane) => (
        <div className="flex justify-end gap-1">
          {canApprove ? (
            <button
              type="button"
              onClick={() => setAssignTarget(crane)}
              className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-800"
              title="Assign to operation"
            >
              <ClipboardCheck className="h-4 w-4" />
            </button>
          ) : null}
          {canManageAssets ? (
            <>
              <button
                type="button"
                onClick={() => {
                  setEditing(crane);
                  setFormOpen(true);
                }}
                className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-800"
                title="Edit crane"
              >
                <Pencil className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => setDeleteTarget(crane)}
                className="rounded-lg p-1.5 text-rose-500 hover:bg-rose-50"
                title="Delete crane"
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
        title="Cranes"
        description="Health, availability and utilisation come from the backend. Utilisation is busy minutes over the last 7 days."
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
                Add crane
              </Button>
            ) : null}
          </>
        }
      />

      <DataTable
        columns={columns}
        rows={cranes ?? []}
        rowKey={(crane) => crane.equipment_id}
        loading={loading}
        error={error}
        onRetry={refetch}
        emptyTitle="No cranes match the filters"
        emptyDescription="Adjust the filters or add a crane as a port manager."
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
                className="pl-9"
                placeholder="Search by crane name or code…"
                value={search}
                onChange={(event) => {
                  setSearch(event.target.value);
                  setPage(1);
                }}
              />
            </div>
            <div className="flex flex-wrap gap-2">
              <Select
                aria-label="Status"
                value={status}
                onChange={(event) => {
                  setStatus(event.target.value);
                  setPage(1);
                }}
                className="w-auto"
              >
                <option value="">All statuses</option>
                {EQUIPMENT_STATUSES.map((value) => (
                  <option key={value} value={value}>
                    {humanize(value)}
                  </option>
                ))}
              </Select>
              <Input
                aria-label="Minimum lifting capacity"
                type="number"
                min={0}
                placeholder="Min capacity (t)"
                className="w-40"
                value={minCapacity}
                onChange={(event) => {
                  setMinCapacity(event.target.value);
                  setPage(1);
                }}
              />
              <Select
                aria-label="Rows per page"
                value={String(pageSize)}
                onChange={(event) => {
                  setPageSize(Number(event.target.value));
                  setPage(1);
                }}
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

      {!canApprove ? (
        <Notice tone="info" title="Assignment approval is manager-only">
          You can view cranes and their utilisation. Assigning equipment to an
          operation is available to PORT_MANAGER and ADMIN accounts.
        </Notice>
      ) : null}

      {formOpen ? (
        <CraneFormModal
          crane={editing}
          docks={docks ?? []}
          onClose={() => setFormOpen(false)}
          onSaved={() => {
            setFormOpen(false);
            afterChange();
          }}
        />
      ) : null}

      {assignTarget ? (
        <CraneAssignModal
          crane={assignTarget}
          onClose={() => setAssignTarget(null)}
          onSaved={() => {
            setAssignTarget(null);
            afterChange();
          }}
        />
      ) : null}

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete crane?"
        message={
          <>
            <strong>{deleteTarget?.equipment_name}</strong> will be deleted. The
            backend refuses deletion when assignments or maintenance records
            reference the crane.
          </>
        }
        confirmLabel="Delete crane"
        loading={deleting}
        onConfirm={handleDelete}
        onClose={() => setDeleteTarget(null)}
      />
    </div>
  );
}

function CraneFormModal({
  crane,
  docks,
  onClose,
  onSaved,
}: {
  crane: Crane | null;
  docks: Dock[];
  onClose: () => void;
  onSaved: () => void;
}) {
  const toast = useToast();
  const [code, setCode] = useState(crane?.equipment_code ?? "");
  const [name, setName] = useState(crane?.equipment_name ?? "");
  const [location, setLocation] = useState(crane?.location_description ?? "");
  const [health, setHealth] = useState(String(crane?.health_score ?? 100));
  const [dockId, setDockId] = useState(String(crane?.dock_id ?? ""));
  const [capacity, setCapacity] = useState(String(crane?.lifting_capacity_tonnes ?? ""));
  const [kind, setKind] = useState<CraneKind>(crane?.crane_kind ?? "SHIP_TO_SHORE");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const onSubmit = async (event: FormEvent) => {
    event.preventDefault();
    const next: Record<string, string> = {};
    if (!code.trim()) next.equipment_code = "Equipment code is required.";
    if (!name.trim()) next.equipment_name = "Equipment name is required.";
    if (!capacity || Number(capacity) <= 0) {
      next.lifting_capacity_tonnes = "Lifting capacity must be greater than zero.";
    }
    if (Number(health) < 0 || Number(health) > 100) {
      next.health_score = "Health must be between 0 and 100.";
    }
    setErrors(next);
    if (Object.keys(next).length > 0) return;

    setSaving(true);
    setFormError(null);
    const payload = {
      equipment_code: code.trim(),
      equipment_name: name.trim(),
      location_description: location.trim() || null,
      health_score: Number(health),
      dock_id: dockId ? Number(dockId) : null,
      lifting_capacity_tonnes: Number(capacity),
      crane_kind: kind,
    };
    try {
      if (crane) {
        await updateCrane(crane.equipment_id, payload);
        toast.success("Crane updated", `${payload.equipment_name} was saved.`);
      } else {
        await createCrane(payload);
        toast.success("Crane created", `${payload.equipment_name} was added.`);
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
      title={crane ? `Edit ${crane.equipment_name}` : "Add a crane"}
      description="Health score and dock assignment are stored on the equipment record."
      size="lg"
      footer={
        <>
          <Button variant="outline" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button type="submit" form="crane-form" loading={saving}>
            {crane ? "Save crane" : "Create crane"}
          </Button>
        </>
      }
    >
      <form id="crane-form" className="space-y-4" onSubmit={onSubmit} noValidate>
        {formError ? <Notice tone="danger" title="Could not save crane">{formError}</Notice> : null}
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Equipment code" htmlFor="crane_code" error={errors.equipment_code} required>
            <Input
              id="crane_code"
              className="font-mono"
              value={code}
              invalid={Boolean(errors.equipment_code)}
              onChange={(event) => setCode(event.target.value)}
            />
          </Field>
          <Field label="Equipment name" htmlFor="crane_name" error={errors.equipment_name} required>
            <Input
              id="crane_name"
              value={name}
              invalid={Boolean(errors.equipment_name)}
              onChange={(event) => setName(event.target.value)}
            />
          </Field>
          <Field label="Crane kind" htmlFor="crane_kind">
            <Select
              id="crane_kind"
              value={kind}
              onChange={(event) => setKind(event.target.value as CraneKind)}
            >
              {CRANE_KINDS.map((value) => (
                <option key={value} value={value}>
                  {humanize(value)}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Dock" htmlFor="crane_dock">
            <Select id="crane_dock" value={dockId} onChange={(event) => setDockId(event.target.value)}>
              <option value="">Unassigned</option>
              {docks.map((dock) => (
                <option key={dock.dock_id} value={dock.dock_id}>
                  {dock.dock_name}
                </option>
              ))}
            </Select>
          </Field>
          <Field
            label="Lifting capacity (t)"
            htmlFor="crane_capacity"
            error={errors.lifting_capacity_tonnes}
            required
          >
            <Input
              id="crane_capacity"
              type="number"
              min={0.1}
              step="0.1"
              value={capacity}
              invalid={Boolean(errors.lifting_capacity_tonnes)}
              onChange={(event) => setCapacity(event.target.value)}
            />
          </Field>
          <Field label="Health score (%)" htmlFor="crane_health" error={errors.health_score}>
            <Input
              id="crane_health"
              type="number"
              min={0}
              max={100}
              step="0.1"
              value={health}
              invalid={Boolean(errors.health_score)}
              onChange={(event) => setHealth(event.target.value)}
            />
          </Field>
          <Field label="Location description" htmlFor="crane_location" className="sm:col-span-2">
            <Input
              id="crane_location"
              value={location}
              onChange={(event) => setLocation(event.target.value)}
            />
          </Field>
        </div>
        <p className="flex items-center gap-1.5 text-[11px] text-slate-500">
          <Wrench className="h-3.5 w-3.5" /> Status changes happen through maintenance
          records and assignments, not this form.
        </p>
      </form>
    </Modal>
  );
}

function CraneAssignModal({
  crane,
  onClose,
  onSaved,
}: {
  crane: Crane;
  onClose: () => void;
  onSaved: () => void;
}) {
  const toast = useToast();
  const { data: operations } = usePagedFetch(
    () => listOperations({ page: 1, page_size: 100 }),
    "crane-assign-operations",
  );
  const [operationId, setOperationId] = useState("");
  const [score, setScore] = useState("");
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const onSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (!operationId) {
      setFormError("Select an operation to assign this crane to.");
      return;
    }
    setSaving(true);
    setFormError(null);
    try {
      await assignCrane(crane.equipment_id, {
        operation_id: Number(operationId),
        allocation_score: score ? Number(score) : null,
      });
      toast.success("Crane assigned", `${crane.equipment_name} was assigned to the operation.`);
      onSaved();
    } catch (err) {
      setFormError(errorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open
      onClose={onClose}
      title={`Assign ${crane.equipment_name}`}
      description="Creates a resource assignment for the selected operation. The backend rejects conflicting or busy equipment."
      footer={
        <>
          <Button variant="outline" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button type="submit" form="crane-assign-form" loading={saving}>
            Assign crane
          </Button>
        </>
      }
    >
      <form id="crane-assign-form" className="space-y-4" onSubmit={onSubmit} noValidate>
        {formError ? <Notice tone="danger" title="Assignment rejected">{formError}</Notice> : null}
        <Field label="Operation" htmlFor="crane_operation" required>
          <Select
            id="crane_operation"
            value={operationId}
            onChange={(event) => setOperationId(event.target.value)}
          >
            <option value="">Select an operation…</option>
            {(operations ?? []).map((operation: PortOperation) => (
              <option key={operation.operation_id} value={operation.operation_id}>
                #{operation.operation_id} · {humanize(operation.operation_type)} ·{" "}
                {humanize(operation.status)}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Allocation score (optional)" htmlFor="crane_score" hint="0–100">
          <Input
            id="crane_score"
            type="number"
            min={0}
            max={100}
            step="0.1"
            value={score}
            onChange={(event) => setScore(event.target.value)}
          />
        </Field>
        <p className="text-[11px] text-slate-500">
          Current status: <strong>{humanize(crane.status)}</strong> · health{" "}
          {crane.health_score}% · last maintenance {formatDateTime(crane.last_maintenance)}
        </p>
      </form>
    </Modal>
  );
}
