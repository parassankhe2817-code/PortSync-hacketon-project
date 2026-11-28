import { useMemo, useState, type FormEvent } from "react";
import {
  Pencil,
  Play,
  Plus,
  RefreshCw,
  Square,
} from "lucide-react";
import {
  cancelMaintenance,
  completeMaintenance,
  createMaintenance,
  listMaintenance,
  startMaintenance,
  updateMaintenance,
} from "@/api/maintenance";
import { listCranes } from "@/api/cranes";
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
  Textarea,
  type Column,
} from "@/components/ui";
import {
  DEFAULT_PAGE_SIZE,
  MAINTENANCE_STATUSES,
} from "@/config/constants";
import { usePermissions } from "@/hooks/usePermissions";
import { usePagedFetch } from "@/hooks/useFetch";
import { useLiveRevision } from "@/hooks/useLiveRevision";
import { useToast } from "@/hooks/useToast";
import { errorMessage, getFieldErrors } from "@/utils/errors";
import {
  formatDateTime,
  humanize,
} from "@/utils/format";
import { paginationFromMeta } from "@/utils/pagination";
import type {
  Equipment,
  MaintenanceRecord,
  MaintenanceStatus,
} from "@/types";

export default function MaintenancePage() {
  const { canOperate } = usePermissions();
  const toast = useToast();
  const revision = useLiveRevision();

  const [status, setStatus] = useState("");
  const [equipmentId, setEquipmentId] = useState("");
  const [page, setPage] = useState(1);
  const [pageSize] = useState(DEFAULT_PAGE_SIZE);
  const [version, setVersion] = useState(0);

  const [reportOpen, setReportOpen] = useState(false);
  const [editTarget, setEditTarget] = useState<MaintenanceRecord | null>(null);
  const [completeTarget, setCompleteTarget] = useState<MaintenanceRecord | null>(null);
  const [cancelTarget, setCancelTarget] = useState<MaintenanceRecord | null>(null);
  const [busy, setBusy] = useState<number | null>(null);

  const {
    data: records,
    meta,
    loading,
    error,
    refetch,
  } = usePagedFetch(
    () =>
      listMaintenance({
        page,
        page_size: pageSize,
        status: status as MaintenanceStatus | "",
        equipment_id: equipmentId ? Number(equipmentId) : undefined,
      }),
    `maintenance-${page}-${pageSize}-${status}-${equipmentId}-${revision}-${version}`,
  );

  const { data: cranes } = usePagedFetch(
    () => listCranes({ page: 1, page_size: 100 }),
    `maintenance-cranes-${revision}`,
  );
  const { data: vehicles } = usePagedFetch(
    () => listVehicles({ page: 1, page_size: 100 }),
    `maintenance-vehicles-${revision}`,
  );

  const equipmentOptions = useMemo(() => {
    const items: Array<{ id: number; label: string }> = [];
    (cranes ?? []).forEach((crane) => {
      items.push({ id: crane.equipment_id, label: `${crane.equipment_name} (${crane.equipment_code})` });
    });
    (vehicles ?? []).forEach((vehicle) => {
      items.push({ id: vehicle.equipment_id, label: `${vehicle.equipment_name} (${vehicle.vehicle_number})` });
    });
    return items;
  }, [cranes, vehicles]);

  const equipmentById = useMemo(() => {
    const map = new Map<number, Equipment>();
    (cranes ?? []).forEach((crane) => map.set(crane.equipment_id, crane));
    (vehicles ?? []).forEach((vehicle) => map.set(vehicle.equipment_id, vehicle));
    return map;
  }, [cranes, vehicles]);

  const pagination = paginationFromMeta(meta, page, pageSize, records?.length ?? 0);

  const afterChange = () => {
    setVersion((value) => value + 1);
    refetch();
  };

  const run = async (
    record: MaintenanceRecord,
    action: () => Promise<unknown>,
    success: string,
  ) => {
    setBusy(record.maintenance_id);
    try {
      await action();
      toast.success(success);
      afterChange();
    } catch (err) {
      toast.error("Maintenance action rejected", errorMessage(err));
    } finally {
      setBusy(null);
    }
  };

  const columns: Column<MaintenanceRecord>[] = [
    {
      key: "maintenance",
      header: "Record",
      sortValue: (row) => row.maintenance_id,
      render: (row) => (
        <div>
          <p className="font-semibold text-slate-800">#{row.maintenance_id}</p>
          <p className="text-[11px] text-slate-500">
            {row.equipment?.equipment_name ?? equipmentById.get(row.equipment_id)?.equipment_name ?? `Equipment #${row.equipment_id}`}
          </p>
        </div>
      ),
    },
    {
      key: "issue",
      header: "Issue",
      render: (row) => (
        <span className="max-w-xs truncate text-xs text-slate-600" title={row.issue_description}>
          {row.issue_description}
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
      key: "reported_at",
      header: "Reported",
      sortValue: (row) => row.reported_at,
      render: (row) => (
        <span className="text-[11px] text-slate-600">{formatDateTime(row.reported_at)}</span>
      ),
    },
    {
      key: "repair_start",
      header: "Repair start",
      render: (row) => (
        <span className="text-[11px] text-slate-600">{formatDateTime(row.repair_start)}</span>
      ),
    },
    {
      key: "repair_end",
      header: "Repair end",
      render: (row) => (
        <span className="text-[11px] text-slate-600">{formatDateTime(row.repair_end)}</span>
      ),
    },
    {
      key: "actions",
      header: "",
      className: "text-right",
      render: (row) => (
        <div className="flex flex-wrap justify-end gap-1">
          {canOperate && row.status === "REPORTED" ? (
            <Button
              size="sm"
              variant="outline"
              icon={<Play className="h-3.5 w-3.5" />}
              loading={busy === row.maintenance_id}
              onClick={() =>
                void run(row, () => startMaintenance(row.maintenance_id), "Maintenance started")
              }
            >
              Start
            </Button>
          ) : null}
          {canOperate && (row.status === "REPORTED" || row.status === "IN_PROGRESS") ? (
            <Button
              size="sm"
              variant="outline"
              icon={<Square className="h-3.5 w-3.5" />}
              loading={busy === row.maintenance_id}
              onClick={() => setCompleteTarget(row)}
            >
              Complete
            </Button>
          ) : null}
          {canOperate && row.status !== "COMPLETED" && row.status !== "CANCELLED" ? (
            <Button
              size="sm"
              variant="ghost"
              className="text-rose-600 hover:bg-rose-50"
              loading={busy === row.maintenance_id}
              onClick={() => setCancelTarget(row)}
            >
              Cancel
            </Button>
          ) : null}
          {canOperate ? (
            <button
              type="button"
              className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-800"
              onClick={() => setEditTarget(row)}
              title="Edit record"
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
        eyebrow="Assets"
        title="Maintenance"
        description="Reporting a problem marks the equipment as in maintenance. Completing restores availability (the backend updates the equipment record)."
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
                onClick={() => setReportOpen(true)}
              >
                Report problem
              </Button>
            ) : null}
          </>
        }
      />

      <DataTable
        columns={columns}
        rows={records ?? []}
        rowKey={(row) => row.maintenance_id}
        loading={loading}
        error={error}
        onRetry={refetch}
        emptyTitle="No maintenance records match the filters"
        emptyDescription="Adjust the filters or report a new problem."
        pagination={{
          page,
          pageSize,
          total: pagination.total,
          totalPages: pagination.total_pages,
          onPageChange: setPage,
        }}
        toolbar={
          <div className="flex flex-col gap-2 sm:flex-row">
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
              {MAINTENANCE_STATUSES.map((value) => (
                <option key={value} value={value}>
                  {humanize(value)}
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
              className="sm:w-64"
            >
              <option value="">All equipment</option>
              {equipmentOptions.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.label}
                </option>
              ))}
            </Select>
          </div>
        }
      />

      {reportOpen ? (
        <ReportModal
          equipmentOptions={equipmentOptions}
          onClose={() => setReportOpen(false)}
          onSaved={() => {
            setReportOpen(false);
            afterChange();
          }}
        />
      ) : null}

      {editTarget ? (
        <EditMaintenanceModal
          record={editTarget}
          onClose={() => setEditTarget(null)}
          onSaved={() => {
            setEditTarget(null);
            afterChange();
          }}
        />
      ) : null}

      {completeTarget ? (
        <CompleteModal
          record={completeTarget}
          onClose={() => setCompleteTarget(null)}
          onSaved={() => {
            setCompleteTarget(null);
            afterChange();
          }}
        />
      ) : null}

      <ConfirmDialog
        open={Boolean(cancelTarget)}
        title="Cancel maintenance?"
        message="The maintenance record will be marked CANCELLED and the equipment availability is restored by the backend."
        confirmLabel="Cancel maintenance"
        loading={busy !== null}
        onConfirm={async () => {
          if (!cancelTarget) return;
          await run(cancelTarget, () => cancelMaintenance(cancelTarget.maintenance_id), "Maintenance cancelled");
          setCancelTarget(null);
        }}
        onClose={() => setCancelTarget(null)}
      />
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Report                                                              */
/* ------------------------------------------------------------------ */

function ReportModal({
  equipmentOptions,
  onClose,
  onSaved,
}: {
  equipmentOptions: Array<{ id: number; label: string }>;
  onClose: () => void;
  onSaved: () => void;
}) {
  const toast = useToast();
  const [equipmentId, setEquipmentId] = useState("");
  const [issue, setIssue] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const onSubmit = async (event: FormEvent) => {
    event.preventDefault();
    const next: Record<string, string> = {};
    if (!equipmentId) next.equipment_id = "Select equipment.";
    if (issue.trim().length < 3) {
      next.issue_description = "Issue description must be at least 3 characters.";
    }
    setErrors(next);
    if (Object.keys(next).length > 0) return;

    setSaving(true);
    setFormError(null);
    try {
      await createMaintenance({
        equipment_id: Number(equipmentId),
        issue_description: issue.trim(),
      });
      toast.success("Problem reported", "The equipment is now in maintenance.");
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
      title="Report a maintenance problem"
      description="The selected equipment is marked MAINTENANCE by the backend."
      footer={
        <>
          <Button variant="outline" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button type="submit" form="maintenance-report-form" loading={saving}>
            Report problem
          </Button>
        </>
      }
    >
      <form id="maintenance-report-form" className="space-y-4" onSubmit={onSubmit} noValidate>
        {formError ? <Notice tone="danger" title="Could not report problem">{formError}</Notice> : null}
        <Field label="Equipment" htmlFor="maintenance_equipment" error={errors.equipment_id} required>
          <Select
            id="maintenance_equipment"
            value={equipmentId}
            invalid={Boolean(errors.equipment_id)}
            onChange={(event) => setEquipmentId(event.target.value)}
          >
            <option value="">Select equipment…</option>
            {equipmentOptions.map((item) => (
              <option key={item.id} value={item.id}>
                {item.label}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Issue description" htmlFor="maintenance_issue" error={errors.issue_description} required>
          <Textarea
            id="maintenance_issue"
            value={issue}
            invalid={Boolean(errors.issue_description)}
            onChange={(event) => setIssue(event.target.value)}
          />
        </Field>
      </form>
    </Modal>
  );
}

/* ------------------------------------------------------------------ */
/* Edit                                                                */
/* ------------------------------------------------------------------ */

function EditMaintenanceModal({
  record,
  onClose,
  onSaved,
}: {
  record: MaintenanceRecord;
  onClose: () => void;
  onSaved: () => void;
}) {
  const toast = useToast();
  const [issue, setIssue] = useState(record.issue_description);
  const [status, setStatus] = useState<MaintenanceStatus>(record.status);
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const onSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (issue.trim().length < 3) {
      setFormError("Issue description must be at least 3 characters.");
      return;
    }
    setSaving(true);
    setFormError(null);
    try {
      await updateMaintenance(record.maintenance_id, {
        issue_description: issue.trim(),
        status,
      });
      toast.success("Maintenance updated", `Record #${record.maintenance_id} was saved.`);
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
      title={`Edit maintenance #${record.maintenance_id}`}
      footer={
        <>
          <Button variant="outline" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button type="submit" form="maintenance-edit-form" loading={saving}>
            Save record
          </Button>
        </>
      }
    >
      <form id="maintenance-edit-form" className="space-y-4" onSubmit={onSubmit} noValidate>
        {formError ? <Notice tone="danger" title="Update rejected">{formError}</Notice> : null}
        <Field label="Issue description" htmlFor="maintenance_issue">
          <Textarea
            id="maintenance_issue"
            value={issue}
            onChange={(event) => setIssue(event.target.value)}
          />
        </Field>
        <Field label="Status" htmlFor="maintenance_status">
          <Select
            id="maintenance_status"
            value={status}
            onChange={(event) => setStatus(event.target.value as MaintenanceStatus)}
          >
            {MAINTENANCE_STATUSES.map((value) => (
              <option key={value} value={value}>
                {humanize(value)}
              </option>
            ))}
          </Select>
        </Field>
        <p className="text-[11px] text-slate-500">
          Changing status through this form calls the backend's start, complete or
          cancel logic, including equipment availability updates.
        </p>
      </form>
    </Modal>
  );
}

/* ------------------------------------------------------------------ */
/* Complete                                                            */
/* ------------------------------------------------------------------ */

function CompleteModal({
  record,
  onClose,
  onSaved,
}: {
  record: MaintenanceRecord;
  onClose: () => void;
  onSaved: () => void;
}) {
  const toast = useToast();
  const [score, setScore] = useState("");
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const onSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (score && (Number(score) < 0 || Number(score) > 100)) {
      setFormError("Restored health must be between 0 and 100.");
      return;
    }
    setSaving(true);
    setFormError(null);
    try {
      await completeMaintenance(record.maintenance_id, {
        restored_health_score: score ? Number(score) : null,
      });
      toast.success("Maintenance completed", "Equipment availability was restored.");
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
      title={`Complete maintenance #${record.maintenance_id}`}
      description="Optionally restore the equipment health score. Leave blank to keep the current value."
      footer={
        <>
          <Button variant="outline" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button type="submit" form="maintenance-complete-form" loading={saving}>
            Complete
          </Button>
        </>
      }
    >
      <form id="maintenance-complete-form" className="space-y-4" onSubmit={onSubmit} noValidate>
        {formError ? <Notice tone="danger" title="Completion rejected">{formError}</Notice> : null}
        <Field label="Restored health score (%)" htmlFor="restored_health" hint="Optional, 0–100">
          <Input
            id="restored_health"
            type="number"
            min={0}
            max={100}
            step="0.1"
            value={score}
            onChange={(event) => setScore(event.target.value)}
          />
        </Field>
      </form>
    </Modal>
  );
}
