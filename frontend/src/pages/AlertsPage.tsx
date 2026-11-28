import { useState, type FormEvent } from "react";
import {
  Plus,
  RefreshCw,
  Sparkles,
} from "lucide-react";
import {
  acknowledgeAlert,
  createAlert,
  generateAlerts,
  getAlertSummary,
  listAlerts,
  resolveAlert,
} from "@/api/alerts";
import {
  Button,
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
  ALERT_SEVERITIES,
  ALERT_STATUSES,
  ALERT_TYPES,
  DEFAULT_PAGE_SIZE,
} from "@/config/constants";
import { usePermissions } from "@/hooks/usePermissions";
import { usePagedFetch } from "@/hooks/useFetch";
import { useLiveRevision } from "@/hooks/useLiveRevision";
import { useToast } from "@/hooks/useToast";
import { useAlertStore } from "@/store/alertStore";
import { errorMessage, getFieldErrors } from "@/utils/errors";
import {
  formatDateTime,
  humanize,
} from "@/utils/format";
import { paginationFromMeta } from "@/utils/pagination";
import type {
  Alert,
  AlertSeverity,
  AlertStatus,
  AlertType,
} from "@/types";

export default function AlertsPage() {
  const { canOperate, canResolveAlerts, canManageAssets } = usePermissions();
  const toast = useToast();
  const revision = useLiveRevision();
  const setSummary = useAlertStore((state) => state.setSummary);
  const setRecent = useAlertStore((state) => state.setRecent);

  const [severity, setSeverity] = useState("");
  const [alertType, setAlertType] = useState("");
  const [status, setStatus] = useState("");
  const [page, setPage] = useState(1);
  const [pageSize] = useState(DEFAULT_PAGE_SIZE);
  const [version, setVersion] = useState(0);

  const [createOpen, setCreateOpen] = useState(false);
  const [resolveTarget, setResolveTarget] = useState<Alert | null>(null);
  const [busy, setBusy] = useState<number | null>(null);

  const {
    data: alerts,
    meta,
    loading,
    error,
    refetch,
  } = usePagedFetch(
    () =>
      listAlerts({
        page,
        page_size: pageSize,
        severity: severity as AlertSeverity | "",
        alert_type: alertType as AlertType | "",
        status: status as AlertStatus | "",
      }),
    `alerts-${page}-${pageSize}-${severity}-${alertType}-${status}-${revision}-${version}`,
  );

  const pagination = paginationFromMeta(meta, page, pageSize, alerts?.length ?? 0);

  const afterChange = async () => {
    setVersion((value) => value + 1);
    refetch();
    try {
      const summary = await getAlertSummary();
      setSummary(summary);
      const recent = await listAlerts({ status: "OPEN", page_size: 8 });
      setRecent(recent.items);
    } catch {
      // Ignore summary refresh failures; the list still updates.
    }
  };

  const run = async (
    alert: Alert,
    action: () => Promise<unknown>,
    success: string,
  ) => {
    setBusy(alert.alert_id);
    try {
      await action();
      toast.success(success);
      await afterChange();
    } catch (err) {
      toast.error("Alert action rejected", errorMessage(err));
    } finally {
      setBusy(null);
    }
  };

  const columns: Column<Alert>[] = [
    {
      key: "alert",
      header: "Alert",
      sortValue: (row) => row.alert_id,
      render: (row) => (
        <div>
          <div className="flex items-center gap-2">
            <span className="font-semibold text-slate-800">#{row.alert_id}</span>
            <StatusBadge value={row.severity} />
          </div>
          <p className="mt-0.5 text-[11px] text-slate-500">{humanize(row.alert_type)}</p>
        </div>
      ),
    },
    {
      key: "message",
      header: "Message",
      render: (row) => (
        <span className="max-w-md truncate text-xs text-slate-600" title={row.message}>
          {row.message}
        </span>
      ),
    },
    {
      key: "related",
      header: "Related",
      render: (row) => (
        <div className="flex flex-wrap gap-1 text-[11px] text-slate-600">
          {row.ship_id ? <span>Ship #{row.ship_id}</span> : null}
          {row.container_id ? <span>Container #{row.container_id}</span> : null}
          {row.equipment_id ? <span>Equipment #{row.equipment_id}</span> : null}
          {!row.ship_id && !row.container_id && !row.equipment_id ? "—" : null}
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
      key: "created_at",
      header: "Created",
      sortValue: (row) => row.created_at,
      render: (row) => (
        <span className="text-[11px] text-slate-600">{formatDateTime(row.created_at)}</span>
      ),
    },
    {
      key: "actions",
      header: "",
      className: "text-right",
      render: (row) => (
        <div className="flex flex-wrap justify-end gap-1">
          {row.status === "OPEN" && canOperate ? (
            <Button
              size="sm"
              variant="outline"
              loading={busy === row.alert_id}
              onClick={() =>
                void run(row, () => acknowledgeAlert(row.alert_id), "Alert acknowledged")
              }
            >
              Acknowledge
            </Button>
          ) : null}
          {row.status !== "RESOLVED" && canResolveAlerts ? (
            <Button
              size="sm"
              variant="outline"
              className="text-emerald-700 hover:bg-emerald-50"
              loading={busy === row.alert_id}
              onClick={() => setResolveTarget(row)}
            >
              Resolve
            </Button>
          ) : null}
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-4">
      <PageHeader
        eyebrow="System"
        title="Alerts"
        description="New alerts arrive live over the WebSocket with a toast and a top-bar badge. Acknowledge is open to operators; resolve requires a manager."
        actions={
          <>
            <Button
              variant="outline"
              size="sm"
              icon={<RefreshCw className="h-3.5 w-3.5" />}
              onClick={() => void afterChange()}
              loading={loading}
            >
              Refresh
            </Button>
            {canManageAssets ? (
              <Button
                size="sm"
                variant="outline"
                icon={<Sparkles className="h-4 w-4" />}
                onClick={async () => {
                  try {
                    const generated = await generateAlerts();
                    toast.success("Alerts generated", `${generated.length} alert(s) generated by the backend.`);
                    await afterChange();
                  } catch (err) {
                    toast.error("Generation failed", errorMessage(err));
                  }
                }}
              >
                Generate
              </Button>
            ) : null}
            {canManageAssets ? (
              <Button
                size="sm"
                icon={<Plus className="h-4 w-4" />}
                onClick={() => setCreateOpen(true)}
              >
                Create alert
              </Button>
            ) : null}
          </>
        }
      />

      <DataTable
        columns={columns}
        rows={alerts ?? []}
        rowKey={(row) => row.alert_id}
        loading={loading}
        error={error}
        onRetry={() => void afterChange()}
        emptyTitle="No alerts match the filters"
        emptyDescription="Adjust the filters or generate alerts as a manager."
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
              aria-label="Severity"
              value={severity}
              onChange={(event) => {
                setSeverity(event.target.value);
                setPage(1);
              }}
              className="lg:w-40"
            >
              <option value="">All severities</option>
              {ALERT_SEVERITIES.map((value) => (
                <option key={value} value={value}>
                  {humanize(value)}
                </option>
              ))}
            </Select>
            <Select
              aria-label="Alert type"
              value={alertType}
              onChange={(event) => {
                setAlertType(event.target.value);
                setPage(1);
              }}
              className="lg:w-48"
            >
              <option value="">All types</option>
              {ALERT_TYPES.map((value) => (
                <option key={value} value={value}>
                  {humanize(value)}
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
              className="lg:w-40"
            >
              <option value="">All statuses</option>
              {ALERT_STATUSES.map((value) => (
                <option key={value} value={value}>
                  {humanize(value)}
                </option>
              ))}
            </Select>
          </div>
        }
      />

      {createOpen ? (
        <CreateAlertModal
          onClose={() => setCreateOpen(false)}
          onSaved={() => {
            setCreateOpen(false);
            void afterChange();
          }}
        />
      ) : null}

      {resolveTarget ? (
        <ResolveModal
          alert={resolveTarget}
          onClose={() => setResolveTarget(null)}
          onSaved={() => {
            setResolveTarget(null);
            void afterChange();
          }}
        />
      ) : null}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Create                                                              */
/* ------------------------------------------------------------------ */

function CreateAlertModal({
  onClose,
  onSaved,
}: {
  onClose: () => void;
  onSaved: () => void;
}) {
  const toast = useToast();
  const [type, setType] = useState<AlertType>("SYSTEM");
  const [message, setMessage] = useState("");
  const [severity, setSeverity] = useState<AlertSeverity>("INFO");
  const [equipmentId, setEquipmentId] = useState("");
  const [shipId, setShipId] = useState("");
  const [containerId, setContainerId] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const onSubmit = async (event: FormEvent) => {
    event.preventDefault();
    const next: Record<string, string> = {};
    if (message.trim().length < 3) {
      next.message = "Message must be at least 3 characters.";
    }
    setErrors(next);
    if (Object.keys(next).length > 0) return;

    setSaving(true);
    setFormError(null);
    try {
      await createAlert({
        alert_type: type,
        message: message.trim(),
        severity,
        equipment_id: equipmentId ? Number(equipmentId) : null,
        ship_id: shipId ? Number(shipId) : null,
        container_id: containerId ? Number(containerId) : null,
      });
      toast.success("Alert created", "The alert was registered.");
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
      title="Create an alert"
      description="Alerts are also generated automatically by the backend alerts engine."
      footer={
        <>
          <Button variant="outline" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button type="submit" form="alert-create-form" loading={saving}>
            Create alert
          </Button>
        </>
      }
    >
      <form id="alert-create-form" className="space-y-4" onSubmit={onSubmit} noValidate>
        {formError ? <Notice tone="danger" title="Could not create alert">{formError}</Notice> : null}
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Alert type" htmlFor="alert_type">
            <Select
              id="alert_type"
              value={type}
              onChange={(event) => setType(event.target.value as AlertType)}
            >
              {ALERT_TYPES.map((value) => (
                <option key={value} value={value}>
                  {humanize(value)}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Severity" htmlFor="alert_severity">
            <Select
              id="alert_severity"
              value={severity}
              onChange={(event) => setSeverity(event.target.value as AlertSeverity)}
            >
              {ALERT_SEVERITIES.map((value) => (
                <option key={value} value={value}>
                  {humanize(value)}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Message" htmlFor="alert_message" error={errors.message} required className="sm:col-span-2">
            <Textarea
              id="alert_message"
              value={message}
              invalid={Boolean(errors.message)}
              onChange={(event) => setMessage(event.target.value)}
            />
          </Field>
          <Field label="Equipment ID (optional)" htmlFor="alert_equipment">
            <Input
              id="alert_equipment"
              type="number"
              min={1}
              value={equipmentId}
              onChange={(event) => setEquipmentId(event.target.value)}
            />
          </Field>
          <Field label="Ship ID (optional)" htmlFor="alert_ship">
            <Input
              id="alert_ship"
              type="number"
              min={1}
              value={shipId}
              onChange={(event) => setShipId(event.target.value)}
            />
          </Field>
          <Field label="Container ID (optional)" htmlFor="alert_container" className="sm:col-span-2">
            <Input
              id="alert_container"
              type="number"
              min={1}
              value={containerId}
              onChange={(event) => setContainerId(event.target.value)}
            />
          </Field>
        </div>
      </form>
    </Modal>
  );
}

/* ------------------------------------------------------------------ */
/* Resolve                                                             */
/* ------------------------------------------------------------------ */

function ResolveModal({
  alert,
  onClose,
  onSaved,
}: {
  alert: Alert;
  onClose: () => void;
  onSaved: () => void;
}) {
  const toast = useToast();
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const onSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setSaving(true);
    setFormError(null);
    try {
      await resolveAlert(alert.alert_id);
      toast.success("Alert resolved", `Alert #${alert.alert_id} was resolved.`);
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
      title={`Resolve alert #${alert.alert_id}?`}
      description="Resolving marks the alert as RESOLVED. This cannot be undone from the UI."
      footer={
        <>
          <Button variant="outline" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button type="submit" form="alert-resolve-form" loading={saving}>
            Resolve
          </Button>
        </>
      }
    >
      <form id="alert-resolve-form" onSubmit={onSubmit} noValidate>
        {formError ? <Notice tone="danger" title="Resolve rejected">{formError}</Notice> : null}
        <p className="text-sm text-slate-600">{alert.message}</p>
      </form>
    </Modal>
  );
}
