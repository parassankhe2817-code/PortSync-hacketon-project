import { useMemo, useState, type FormEvent } from "react";
import {
  Pencil,
  Plus,
  RefreshCw,
} from "lucide-react";
import {
  activateAssignment,
  cancelAssignment,
  completeAssignment,
  createAssignment,
  listAssignments,
  reassignAssignment,
  updateAssignment,
} from "@/api/assignments";
import { listCranes } from "@/api/cranes";
import { listDrivers } from "@/api/drivers";
import { listOperations } from "@/api/operations";
import { listVehicles } from "@/api/vehicles";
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
  type Column,
} from "@/components/ui";
import {
  ASSIGNMENT_STATUSES,
  DEFAULT_PAGE_SIZE,
} from "@/config/constants";
import { usePermissions } from "@/hooks/usePermissions";
import { usePagedFetch } from "@/hooks/useFetch";
import { useLiveRevision } from "@/hooks/useLiveRevision";
import { useToast } from "@/hooks/useToast";
import { errorMessage, getFieldErrors } from "@/utils/errors";
import { formatDateTime, humanize } from "@/utils/format";
import { paginationFromMeta } from "@/utils/pagination";
import type {
  AssignmentStatus,
  Driver,
  PortOperation,
  ResourceAssignment,
} from "@/types";

type EquipmentOption = { id: number; label: string; type: string };

export default function AssignmentsPage() {
  const { canApprove } = usePermissions();
  const toast = useToast();
  const revision = useLiveRevision();

  const [status, setStatus] = useState("");
  const [operationId, setOperationId] = useState("");
  const [equipmentId, setEquipmentId] = useState("");
  const [driverId, setDriverId] = useState("");
  const [page, setPage] = useState(1);
  const [pageSize] = useState(DEFAULT_PAGE_SIZE);
  const [version, setVersion] = useState(0);

  const [createOpen, setCreateOpen] = useState(false);
  const [reassignTarget, setReassignTarget] = useState<ResourceAssignment | null>(null);
  const [updateTarget, setUpdateTarget] = useState<ResourceAssignment | null>(null);
  const [cancelTarget, setCancelTarget] = useState<ResourceAssignment | null>(null);
  const [busy, setBusy] = useState<number | null>(null);

  const {
    data: assignments,
    meta,
    loading,
    error,
    refetch,
  } = usePagedFetch(
    () =>
      listAssignments({
        page,
        page_size: pageSize,
        status: status as AssignmentStatus | "",
        operation_id: operationId ? Number(operationId) : undefined,
        equipment_id: equipmentId ? Number(equipmentId) : undefined,
        driver_id: driverId ? Number(driverId) : undefined,
      }),
    `assignments-${page}-${pageSize}-${status}-${operationId}-${equipmentId}-${driverId}-${revision}-${version}`,
  );

  const { data: operations } = usePagedFetch(
    () => listOperations({ page: 1, page_size: 100 }),
    `assignments-operations-${revision}`,
  );
  const { data: cranes } = usePagedFetch(
    () => listCranes({ page: 1, page_size: 100 }),
    `assignments-cranes-${revision}`,
  );
  const { data: vehicles } = usePagedFetch(
    () => listVehicles({ page: 1, page_size: 100 }),
    `assignments-vehicles-${revision}`,
  );
  const { data: drivers } = usePagedFetch(
    () => listDrivers({ page: 1, page_size: 100 }),
    `assignments-drivers-${revision}`,
  );

  const equipmentOptions = useMemo<EquipmentOption[]>(() => {
    const items: EquipmentOption[] = [];
    (cranes ?? []).forEach((crane) => {
      items.push({
        id: crane.equipment_id,
        label: `${crane.equipment_name} (${crane.equipment_code})`,
        type: "CRANE",
      });
    });
    (vehicles ?? []).forEach((vehicle) => {
      items.push({
        id: vehicle.equipment_id,
        label: `${vehicle.equipment_name} (${vehicle.vehicle_number})`,
        type: "VEHICLE",
      });
    });
    return items;
  }, [cranes, vehicles]);

  const equipmentById = useMemo(() => {
    const map = new Map<number, EquipmentOption>();
    equipmentOptions.forEach((item) => map.set(item.id, item));
    return map;
  }, [equipmentOptions]);

  const pagination = paginationFromMeta(meta, page, pageSize, assignments?.length ?? 0);

  const afterChange = () => {
    setVersion((value) => value + 1);
    refetch();
  };

  const run = async (
    assignment: ResourceAssignment,
    action: () => Promise<unknown>,
    success: string,
  ) => {
    setBusy(assignment.assignment_id);
    try {
      await action();
      toast.success(success);
      afterChange();
    } catch (err) {
      toast.error("Assignment action rejected", errorMessage(err));
    } finally {
      setBusy(null);
    }
  };

  const columns: Column<ResourceAssignment>[] = [
    {
      key: "assignment",
      header: "Assignment",
      sortValue: (row) => row.assignment_id,
      render: (row) => (
        <div>
          <p className="font-semibold text-slate-800">#{row.assignment_id}</p>
          <p className="text-[11px] text-slate-500">
            {row.operation ? humanize(row.operation.operation_type) : `Operation #${row.operation_id}`}
          </p>
        </div>
      ),
    },
    {
      key: "equipment",
      header: "Equipment",
      render: (row) => (
        <span className="text-xs text-slate-600">
          {row.equipment?.equipment_name ?? equipmentById.get(row.equipment_id)?.label ?? `#${row.equipment_id}`}
        </span>
      ),
    },
    {
      key: "driver",
      header: "Driver",
      render: (row) => (
        <span className="text-xs text-slate-600">
          {row.driver?.driver_name ?? (row.driver_id ? `#${row.driver_id}` : "—")}
        </span>
      ),
    },
    {
      key: "score",
      header: "Score",
      sortValue: (row) => row.allocation_score ?? 0,
      render: (row) => (
        <span className="text-xs tabular-nums text-slate-600">
          {row.allocation_score ?? "—"}
        </span>
      ),
    },
    {
      key: "status",
      header: "Status",
      sortValue: (row) => row.status,
      render: (row) => <StatusBadge value={row.status} />,
    },
    {
      key: "assigned_at",
      header: "Assigned",
      sortValue: (row) => row.assigned_at,
      render: (row) => (
        <span className="text-[11px] text-slate-600">
          {formatDateTime(row.assigned_at)}
        </span>
      ),
    },
    {
      key: "released",
      header: "Released",
      render: (row) => (
        <span className="text-[11px] text-slate-600">
          {formatDateTime(row.released_at)}
        </span>
      ),
    },
    {
      key: "actions",
      header: "",
      className: "text-right",
      render: (row) => (
        <div className="flex flex-wrap justify-end gap-1">
          {canApprove && row.status === "ASSIGNED" ? (
            <Button
              size="sm"
              variant="outline"
              loading={busy === row.assignment_id}
              onClick={() =>
                void run(row, () => activateAssignment(row.assignment_id), "Assignment activated")
              }
            >
              Activate
            </Button>
          ) : null}
          {canApprove && (row.status === "ACTIVE" || row.status === "REASSIGNED") ? (
            <Button
              size="sm"
              variant="outline"
              loading={busy === row.assignment_id}
              onClick={() =>
                void run(row, () => completeAssignment(row.assignment_id), "Assignment completed")
              }
            >
              Complete
            </Button>
          ) : null}
          {canApprove && row.status !== "COMPLETED" && row.status !== "CANCELLED" ? (
            <>
              <Button
                size="sm"
                variant="ghost"
                loading={busy === row.assignment_id}
                onClick={() => setReassignTarget(row)}
              >
                Reassign
              </Button>
              <Button
                size="sm"
                variant="ghost"
                className="text-rose-600 hover:bg-rose-50"
                loading={busy === row.assignment_id}
                onClick={() => setCancelTarget(row)}
              >
                Cancel
              </Button>
            </>
          ) : null}
          {canApprove ? (
            <button
              type="button"
              className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-800"
              onClick={() => setUpdateTarget(row)}
              title="Edit assignment"
            >
              <Pencil className="h-4 w-4" />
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
        title="Resource allocation"
        description="Allocation scores, equipment, drivers and statuses are returned by the backend. Conflict messages surface here unchanged."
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
            {canApprove ? (
              <Button
                size="sm"
                icon={<Plus className="h-4 w-4" />}
                onClick={() => setCreateOpen(true)}
              >
                New assignment
              </Button>
            ) : null}
          </>
        }
      />

      {!canApprove ? (
        <Notice tone="info" title="Assignment approval is manager-only">
          You can review assignments. Creating, activating, completing, cancelling
          and reassigning requires PORT_MANAGER or ADMIN rights.
        </Notice>
      ) : null}

      <DataTable
        columns={columns}
        rows={assignments ?? []}
        rowKey={(row) => row.assignment_id}
        loading={loading}
        error={error}
        onRetry={refetch}
        emptyTitle="No assignments match the filters"
        emptyDescription="Adjust the filters or create a new assignment."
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
              aria-label="Status"
              value={status}
              onChange={(event) => {
                setStatus(event.target.value);
                setPage(1);
              }}
              className="lg:w-44"
            >
              <option value="">All statuses</option>
              {ASSIGNMENT_STATUSES.map((value) => (
                <option key={value} value={value}>
                  {humanize(value)}
                </option>
              ))}
            </Select>
            <Select
              aria-label="Operation"
              value={operationId}
              onChange={(event) => {
                setOperationId(event.target.value);
                setPage(1);
              }}
              className="lg:w-56"
            >
              <option value="">All operations</option>
              {(operations ?? []).map((operation) => (
                <option key={operation.operation_id} value={operation.operation_id}>
                  #{operation.operation_id} · {humanize(operation.operation_type)}
                </option>
              ))}
            </Select>
            <Select
              aria-label="Equipment"
              value={equipmentId}
              onChange={(event) => {
                setEquipmentId(event.target.value);
                setPage(1);
              }}
              className="lg:w-56"
            >
              <option value="">All equipment</option>
              {equipmentOptions.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.label}
                </option>
              ))}
            </Select>
            <Select
              aria-label="Driver"
              value={driverId}
              onChange={(event) => {
                setDriverId(event.target.value);
                setPage(1);
              }}
              className="lg:w-44"
            >
              <option value="">All drivers</option>
              {(drivers ?? []).map((driver) => (
                <option key={driver.driver_id} value={driver.driver_id}>
                  {driver.driver_name}
                </option>
              ))}
            </Select>
          </div>
        }
      />

      {createOpen ? (
        <AssignmentCreateModal
          operations={operations ?? []}
          equipmentOptions={equipmentOptions}
          drivers={drivers ?? []}
          onClose={() => setCreateOpen(false)}
          onSaved={() => {
            setCreateOpen(false);
            afterChange();
          }}
        />
      ) : null}

      {updateTarget ? (
        <AssignmentUpdateModal
          assignment={updateTarget}
          drivers={drivers ?? []}
          onClose={() => setUpdateTarget(null)}
          onSaved={() => {
            setUpdateTarget(null);
            afterChange();
          }}
        />
      ) : null}

      {reassignTarget ? (
        <ReassignModal
          assignment={reassignTarget}
          equipmentOptions={equipmentOptions}
          drivers={drivers ?? []}
          onClose={() => setReassignTarget(null)}
          onSaved={() => {
            setReassignTarget(null);
            afterChange();
          }}
        />
      ) : null}

      <ConfirmDialog
        open={Boolean(cancelTarget)}
        title="Cancel assignment?"
        message="The assignment will be marked CANCELLED. This cannot be undone from the UI."
        confirmLabel="Cancel assignment"
        loading={busy !== null}
        onConfirm={async () => {
          if (!cancelTarget) return;
          await run(cancelTarget, () => cancelAssignment(cancelTarget.assignment_id), "Assignment cancelled");
          setCancelTarget(null);
        }}
        onClose={() => setCancelTarget(null)}
      />
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Create                                                              */
/* ------------------------------------------------------------------ */

function AssignmentCreateModal({
  operations,
  equipmentOptions,
  drivers,
  onClose,
  onSaved,
}: {
  operations: PortOperation[];
  equipmentOptions: EquipmentOption[];
  drivers: Driver[];
  onClose: () => void;
  onSaved: () => void;
}) {
  const toast = useToast();
  const [operationId, setOperationId] = useState("");
  const [equipmentId, setEquipmentId] = useState("");
  const [driverId, setDriverId] = useState("");
  const [score, setScore] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const onSubmit = async (event: FormEvent) => {
    event.preventDefault();
    const next: Record<string, string> = {};
    if (!operationId) next.operation_id = "Select an operation.";
    if (!equipmentId) next.equipment_id = "Select equipment.";
    if (score && (Number(score) < 0 || Number(score) > 100)) {
      next.allocation_score = "Score must be between 0 and 100.";
    }
    setErrors(next);
    if (Object.keys(next).length > 0) return;

    setSaving(true);
    setFormError(null);
    try {
      await createAssignment({
        operation_id: Number(operationId),
        equipment_id: Number(equipmentId),
        driver_id: driverId ? Number(driverId) : null,
        allocation_score: score ? Number(score) : null,
      });
      toast.success("Assignment created", "The resource was assigned to the operation.");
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
      title="New resource assignment"
      description="The backend rejects conflicting or busy equipment and drivers."
      footer={
        <>
          <Button variant="outline" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button type="submit" form="assignment-create-form" loading={saving}>
            Create assignment
          </Button>
        </>
      }
    >
      <form id="assignment-create-form" className="space-y-4" onSubmit={onSubmit} noValidate>
        {formError ? <Notice tone="danger" title="Assignment rejected">{formError}</Notice> : null}
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Operation" htmlFor="assignment_operation" error={errors.operation_id} required>
            <Select
              id="assignment_operation"
              value={operationId}
              invalid={Boolean(errors.operation_id)}
              onChange={(event) => setOperationId(event.target.value)}
            >
              <option value="">Select an operation…</option>
              {operations.map((operation) => (
                <option key={operation.operation_id} value={operation.operation_id}>
                  #{operation.operation_id} · {humanize(operation.operation_type)}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Equipment" htmlFor="assignment_equipment" error={errors.equipment_id} required>
            <Select
              id="assignment_equipment"
              value={equipmentId}
              invalid={Boolean(errors.equipment_id)}
              onChange={(event) => setEquipmentId(event.target.value)}
            >
              <option value="">Select equipment…</option>
              {equipmentOptions.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.label} · {humanize(item.type)}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Driver (optional)" htmlFor="assignment_driver">
            <Select
              id="assignment_driver"
              value={driverId}
              onChange={(event) => setDriverId(event.target.value)}
            >
              <option value="">No driver</option>
              {drivers.map((driver) => (
                <option key={driver.driver_id} value={driver.driver_id}>
                  {driver.driver_name} · {humanize(driver.duty_status)}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Allocation score (optional)" htmlFor="assignment_score" hint="0–100">
            <Input
              id="assignment_score"
              type="number"
              min={0}
              max={100}
              step="0.1"
              value={score}
              invalid={Boolean(errors.allocation_score)}
              onChange={(event) => setScore(event.target.value)}
            />
          </Field>
        </div>
      </form>
    </Modal>
  );
}

/* ------------------------------------------------------------------ */
/* Update                                                              */
/* ------------------------------------------------------------------ */

function AssignmentUpdateModal({
  assignment,
  drivers,
  onClose,
  onSaved,
}: {
  assignment: ResourceAssignment;
  drivers: Driver[];
  onClose: () => void;
  onSaved: () => void;
}) {
  const toast = useToast();
  const [driverId, setDriverId] = useState(String(assignment.driver_id ?? ""));
  const [score, setScore] = useState(String(assignment.allocation_score ?? ""));
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const onSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (score && (Number(score) < 0 || Number(score) > 100)) {
      setFormError("Score must be between 0 and 100.");
      return;
    }
    setSaving(true);
    setFormError(null);
    try {
      await updateAssignment(assignment.assignment_id, {
        driver_id: driverId ? Number(driverId) : null,
        allocation_score: score ? Number(score) : null,
      });
      toast.success("Assignment updated", `Assignment #${assignment.assignment_id} was saved.`);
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
      title={`Edit assignment #${assignment.assignment_id}`}
      description="Only the driver and allocation score can be changed here."
      footer={
        <>
          <Button variant="outline" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button type="submit" form="assignment-update-form" loading={saving}>
            Save assignment
          </Button>
        </>
      }
    >
      <form id="assignment-update-form" className="space-y-4" onSubmit={onSubmit} noValidate>
        {formError ? <Notice tone="danger" title="Update rejected">{formError}</Notice> : null}
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Driver" htmlFor="assignment_driver">
            <Select
              id="assignment_driver"
              value={driverId}
              onChange={(event) => setDriverId(event.target.value)}
            >
              <option value="">No driver</option>
              {drivers.map((driver) => (
                <option key={driver.driver_id} value={driver.driver_id}>
                  {driver.driver_name}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Allocation score" htmlFor="assignment_score" hint="0–100">
            <Input
              id="assignment_score"
              type="number"
              min={0}
              max={100}
              step="0.1"
              value={score}
              onChange={(event) => setScore(event.target.value)}
            />
          </Field>
        </div>
      </form>
    </Modal>
  );
}

/* ------------------------------------------------------------------ */
/* Reassign                                                            */
/* ------------------------------------------------------------------ */

function ReassignModal({
  assignment,
  equipmentOptions,
  drivers,
  onClose,
  onSaved,
}: {
  assignment: ResourceAssignment;
  equipmentOptions: EquipmentOption[];
  drivers: Driver[];
  onClose: () => void;
  onSaved: () => void;
}) {
  const toast = useToast();
  const [equipmentId, setEquipmentId] = useState(String(assignment.equipment_id));
  const [driverId, setDriverId] = useState(String(assignment.driver_id ?? ""));
  const [score, setScore] = useState(String(assignment.allocation_score ?? ""));
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const onSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (!equipmentId) {
      setFormError("Select replacement equipment.");
      return;
    }
    if (score && (Number(score) < 0 || Number(score) > 100)) {
      setFormError("Score must be between 0 and 100.");
      return;
    }
    setSaving(true);
    setFormError(null);
    try {
      await reassignAssignment(assignment.assignment_id, {
        equipment_id: Number(equipmentId),
        driver_id: driverId ? Number(driverId) : null,
        allocation_score: score ? Number(score) : null,
      });
      toast.success("Assignment reassigned", `Assignment #${assignment.assignment_id} was reassigned.`);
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
      title={`Reassign assignment #${assignment.assignment_id}`}
      description="Moves the assignment to a different equipment (and optionally driver). The backend rejects conflicts."
      footer={
        <>
          <Button variant="outline" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button type="submit" form="assignment-reassign-form" loading={saving}>
            Reassign
          </Button>
        </>
      }
    >
      <form id="assignment-reassign-form" className="space-y-4" onSubmit={onSubmit} noValidate>
        {formError ? <Notice tone="danger" title="Reassignment rejected">{formError}</Notice> : null}
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Replacement equipment" htmlFor="reassign_equipment" required>
            <Select
              id="reassign_equipment"
              value={equipmentId}
              onChange={(event) => setEquipmentId(event.target.value)}
            >
              <option value="">Select equipment…</option>
              {equipmentOptions.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.label} · {humanize(item.type)}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Driver" htmlFor="reassign_driver">
            <Select
              id="reassign_driver"
              value={driverId}
              onChange={(event) => setDriverId(event.target.value)}
            >
              <option value="">No driver</option>
              {drivers.map((driver) => (
                <option key={driver.driver_id} value={driver.driver_id}>
                  {driver.driver_name}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Allocation score" htmlFor="reassign_score" hint="0–100" className="sm:col-span-2">
            <Input
              id="reassign_score"
              type="number"
              min={0}
              max={100}
              step="0.1"
              value={score}
              onChange={(event) => setScore(event.target.value)}
            />
          </Field>
        </div>
      </form>
    </Modal>
  );
}
