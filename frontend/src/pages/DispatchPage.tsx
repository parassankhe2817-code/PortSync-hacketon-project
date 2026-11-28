import { useMemo, useState, type FormEvent } from "react";
import {
  Eye,
  PackagePlus,
  Pencil,
  Plus,
  RefreshCw,
  Trash2,
} from "lucide-react";
import {
  addDispatchContainers,
  createDispatch,
  deleteDispatch,
  getDispatch,
  listDispatches,
  removeDispatchContainer,
  updateDispatch,
  updateDispatchStatus,
} from "@/api/dispatch";
import { listReadyForDispatch } from "@/api/containers";
import { listDrivers } from "@/api/drivers";
import { listVehicles } from "@/api/vehicles";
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
  type Column,
} from "@/components/ui";
import {
  DEFAULT_PAGE_SIZE,
  DISPATCH_STATUSES,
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
  Dispatch,
  DispatchStatus,
  Vehicle,
  Driver,
} from "@/types";

export default function DispatchPage() {
  const { canOperate, canDelete } = usePermissions();
  const toast = useToast();
  const revision = useLiveRevision();

  const [status, setStatus] = useState("");
  const [vehicleId, setVehicleId] = useState("");
  const [driverId, setDriverId] = useState("");
  const [page, setPage] = useState(1);
  const [pageSize] = useState(DEFAULT_PAGE_SIZE);
  const [version, setVersion] = useState(0);

  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<Dispatch | null>(null);
  const [detailId, setDetailId] = useState<number | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Dispatch | null>(null);
  const [statusTarget, setStatusTarget] = useState<Dispatch | null>(null);
  const [containersTarget, setContainersTarget] = useState<Dispatch | null>(null);
  const [deleting, setDeleting] = useState(false);

  const {
    data: dispatches,
    meta,
    loading,
    error,
    refetch,
  } = usePagedFetch(
    () =>
      listDispatches({
        page,
        page_size: pageSize,
        status: status as DispatchStatus | "",
        vehicle_id: vehicleId ? Number(vehicleId) : undefined,
        driver_id: driverId ? Number(driverId) : undefined,
      }),
    `dispatch-${page}-${pageSize}-${status}-${vehicleId}-${driverId}-${revision}-${version}`,
  );

  const { data: vehicles } = usePagedFetch(
    () => listVehicles({ page: 1, page_size: 100 }),
    `dispatch-vehicles-${revision}`,
  );
  const { data: drivers } = usePagedFetch(
    () => listDrivers({ page: 1, page_size: 100 }),
    `dispatch-drivers-${revision}`,
  );

  const vehiclesById = useMemo(() => {
    const map = new Map<number, Vehicle>();
    (vehicles ?? []).forEach((vehicle) => map.set(vehicle.equipment_id, vehicle));
    return map;
  }, [vehicles]);
  const driversById = useMemo(() => {
    const map = new Map<number, Driver>();
    (drivers ?? []).forEach((driver) => map.set(driver.driver_id, driver));
    return map;
  }, [drivers]);

  const pagination = paginationFromMeta(meta, page, pageSize, dispatches?.length ?? 0);

  const afterChange = () => {
    setVersion((value) => value + 1);
    refetch();
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await deleteDispatch(deleteTarget.dispatch_id);
      toast.success("Dispatch deleted", `Dispatch #${deleteTarget.dispatch_id} was removed.`);
      setDeleteTarget(null);
      afterChange();
    } catch (err) {
      toast.error("Dispatch not deleted", errorMessage(err));
    } finally {
      setDeleting(false);
    }
  };

  const columns: Column<Dispatch>[] = [
    {
      key: "dispatch",
      header: "Dispatch",
      sortValue: (row) => row.dispatch_id,
      render: (row) => (
        <div>
          <p className="font-semibold text-slate-800">#{row.dispatch_id}</p>
          <p className="text-[11px] text-slate-500">{row.destination}</p>
        </div>
      ),
    },
    {
      key: "vehicle",
      header: "Vehicle",
      render: (row) => (
        <span className="text-xs text-slate-600">
          {row.vehicle?.equipment_name ?? vehiclesById.get(row.vehicle_id)?.equipment_name ?? `#${row.vehicle_id}`}
        </span>
      ),
    },
    {
      key: "driver",
      header: "Driver",
      render: (row) => (
        <span className="text-xs text-slate-600">
          {row.driver?.driver_name ?? driversById.get(row.driver_id)?.driver_name ?? `#${row.driver_id}`}
        </span>
      ),
    },
    {
      key: "containers",
      header: "Containers",
      sortValue: (row) => row.containers.length,
      render: (row) => (
        <span className="text-xs tabular-nums text-slate-600">
          {row.containers.length} · {row.total_weight_tonnes} t
        </span>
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
      key: "dispatch_time",
      header: "Dispatch time",
      sortValue: (row) => row.dispatch_time ?? "",
      render: (row) => (
        <span className="text-[11px] text-slate-600">{formatDateTime(row.dispatch_time)}</span>
      ),
    },
    {
      key: "expected_delivery",
      header: "Expected delivery",
      sortValue: (row) => row.expected_delivery ?? "",
      render: (row) => (
        <span className="text-[11px] text-slate-600">{formatDateTime(row.expected_delivery)}</span>
      ),
    },
    {
      key: "actual_delivery",
      header: "Actual delivery",
      sortValue: (row) => row.actual_delivery ?? "",
      render: (row) => (
        <span className="text-[11px] text-slate-600">{formatDateTime(row.actual_delivery)}</span>
      ),
    },
    {
      key: "actions",
      header: "",
      className: "text-right",
      render: (row) => (
        <div className="flex flex-wrap justify-end gap-1">
          <button
            type="button"
            className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-800"
            onClick={() => setDetailId(row.dispatch_id)}
            title="View dispatch"
          >
            <EyeIcon />
          </button>
          {canOperate ? (
            <>
              <Button
                size="sm"
                variant="outline"
                onClick={() => setStatusTarget(row)}
              >
                Status
              </Button>
              <Button
                size="sm"
                variant="outline"
                icon={<PackagePlus className="h-3.5 w-3.5" />}
                onClick={() => setContainersTarget(row)}
              >
                Containers
              </Button>
            </>
          ) : null}
          {canOperate ? (
            <button
              type="button"
              className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-800"
              onClick={() => {
                setEditing(row);
                setFormOpen(true);
              }}
              title="Edit dispatch"
            >
              <Pencil className="h-4 w-4" />
            </button>
          ) : null}
          {canDelete ? (
            <button
              type="button"
              className="rounded-lg p-1.5 text-rose-500 hover:bg-rose-50"
              onClick={() => setDeleteTarget(row)}
              title="Delete dispatch"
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
        title="Dispatch"
        description="Dispatch is road-only. Destination text may name a rail yard, but no transport-mode field exists in the backend."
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
                New dispatch
              </Button>
            ) : null}
          </>
        }
      />

      <DataTable
        columns={columns}
        rows={dispatches ?? []}
        rowKey={(row) => row.dispatch_id}
        loading={loading}
        error={error}
        onRetry={refetch}
        emptyTitle="No dispatches match the filters"
        emptyDescription="Adjust the filters or create a road dispatch."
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
              className="lg:w-40"
            >
              <option value="">All statuses</option>
              {DISPATCH_STATUSES.map((value) => (
                <option key={value} value={value}>
                  {humanize(value)}
                </option>
              ))}
            </Select>
            <Select
              aria-label="Vehicle"
              value={vehicleId}
              onChange={(event) => {
                setVehicleId(event.target.value);
                setPage(1);
              }}
              className="lg:w-56"
            >
              <option value="">All vehicles</option>
              {(vehicles ?? []).map((vehicle) => (
                <option key={vehicle.equipment_id} value={vehicle.equipment_id}>
                  {vehicle.equipment_name}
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
              className="lg:w-56"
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

      {formOpen ? (
        <DispatchFormModal
          dispatch={editing}
          vehicles={vehicles ?? []}
          drivers={drivers ?? []}
          onClose={() => setFormOpen(false)}
          onSaved={() => {
            setFormOpen(false);
            afterChange();
          }}
        />
      ) : null}

      {detailId ? (
        <DispatchDetailModal
          dispatchId={detailId}
          version={version}
          vehiclesById={vehiclesById}
          driversById={driversById}
          onClose={() => setDetailId(null)}
        />
      ) : null}

      {statusTarget ? (
        <DispatchStatusModal
          dispatch={statusTarget}
          onClose={() => setStatusTarget(null)}
          onSaved={() => {
            setStatusTarget(null);
            afterChange();
          }}
        />
      ) : null}

      {containersTarget ? (
        <DispatchContainersModal
          dispatch={containersTarget}
          onClose={() => setContainersTarget(null)}
          onSaved={() => {
            setContainersTarget(null);
            afterChange();
          }}
        />
      ) : null}

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete dispatch?"
        message={
          <>
            Dispatch #{deleteTarget?.dispatch_id} will be deleted. The backend
            refuses when containers or other records still reference it.
          </>
        }
        confirmLabel="Delete dispatch"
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

function DispatchFormModal({
  dispatch,
  vehicles,
  drivers,
  onClose,
  onSaved,
}: {
  dispatch: Dispatch | null;
  vehicles: Vehicle[];
  drivers: Driver[];
  onClose: () => void;
  onSaved: () => void;
}) {
  const toast = useToast();
  const [vehicleId, setVehicleId] = useState(String(dispatch?.vehicle_id ?? ""));
  const [driverId, setDriverId] = useState(String(dispatch?.driver_id ?? ""));
  const [destination, setDestination] = useState(dispatch?.destination ?? "");
  const [dispatchTime, setDispatchTime] = useState(toDateTimeInput(dispatch?.dispatch_time));
  const [expectedDelivery, setExpectedDelivery] = useState(toDateTimeInput(dispatch?.expected_delivery));
  const [status, setStatus] = useState<DispatchStatus>(dispatch?.status ?? "PLANNED");
  const [containerIds, setContainerIds] = useState<number[]>([]);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const { data: ready } = usePagedFetch(
    () => listReadyForDispatch(1, 100),
    "dispatch-form-ready",
  );

  const onSubmit = async (event: FormEvent) => {
    event.preventDefault();
    const next: Record<string, string> = {};
    if (!vehicleId) next.vehicle_id = "Select a vehicle.";
    if (!driverId) next.driver_id = "Select a driver.";
    if (!destination.trim()) next.destination = "Destination is required.";
    if (dispatchTime && expectedDelivery && new Date(expectedDelivery) < new Date(dispatchTime)) {
      next.expected_delivery = "Expected delivery cannot be before dispatch time.";
    }
    setErrors(next);
    if (Object.keys(next).length > 0) return;

    setSaving(true);
    setFormError(null);
    const payload = {
      vehicle_id: Number(vehicleId),
      driver_id: Number(driverId),
      destination: destination.trim(),
      dispatch_time: fromDateTimeInput(dispatchTime),
      expected_delivery: fromDateTimeInput(expectedDelivery),
      status,
      container_ids: containerIds,
    };
    try {
      if (dispatch) {
        const { container_ids: _ignored, ...updatePayload } = payload;
        void _ignored;
        await updateDispatch(dispatch.dispatch_id, updatePayload);
        toast.success("Dispatch updated", `Dispatch #${dispatch.dispatch_id} was saved.`);
      } else {
        await createDispatch(payload);
        toast.success("Dispatch created", "The road dispatch was registered.");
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

  const toggleContainer = (id: number) => {
    setContainerIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id],
    );
  };

  return (
    <Modal
      open
      onClose={onClose}
      title={dispatch ? `Edit dispatch #${dispatch.dispatch_id}` : "Create a road dispatch"}
      description="Dispatch is road-only. Selecting containers at creation is optional."
      size="lg"
      footer={
        <>
          <Button variant="outline" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button type="submit" form="dispatch-form" loading={saving}>
            {dispatch ? "Save dispatch" : "Create dispatch"}
          </Button>
        </>
      }
    >
      <form id="dispatch-form" className="space-y-4" onSubmit={onSubmit} noValidate>
        {formError ? <Notice tone="danger" title="Could not save dispatch">{formError}</Notice> : null}
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Vehicle" htmlFor="dispatch_vehicle" error={errors.vehicle_id} required>
            <Select
              id="dispatch_vehicle"
              value={vehicleId}
              invalid={Boolean(errors.vehicle_id)}
              onChange={(event) => setVehicleId(event.target.value)}
            >
              <option value="">Select a vehicle…</option>
              {vehicles.map((vehicle) => (
                <option key={vehicle.equipment_id} value={vehicle.equipment_id}>
                  {vehicle.equipment_name} · {vehicle.vehicle_number}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Driver" htmlFor="dispatch_driver" error={errors.driver_id} required>
            <Select
              id="dispatch_driver"
              value={driverId}
              invalid={Boolean(errors.driver_id)}
              onChange={(event) => setDriverId(event.target.value)}
            >
              <option value="">Select a driver…</option>
              {drivers.map((driver) => (
                <option key={driver.driver_id} value={driver.driver_id}>
                  {driver.driver_name}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Destination" htmlFor="dispatch_destination" error={errors.destination} required className="sm:col-span-2">
            <Input
              id="dispatch_destination"
              value={destination}
              invalid={Boolean(errors.destination)}
              onChange={(event) => setDestination(event.target.value)}
            />
          </Field>
          <Field label="Dispatch time (UTC)" htmlFor="dispatch_time">
            <Input
              id="dispatch_time"
              type="datetime-local"
              value={dispatchTime}
              onChange={(event) => setDispatchTime(event.target.value)}
            />
          </Field>
          <Field label="Expected delivery (UTC)" htmlFor="expected_delivery" error={errors.expected_delivery}>
            <Input
              id="expected_delivery"
              type="datetime-local"
              value={expectedDelivery}
              invalid={Boolean(errors.expected_delivery)}
              onChange={(event) => setExpectedDelivery(event.target.value)}
            />
          </Field>
          <Field label="Status" htmlFor="dispatch_status">
            <Select
              id="dispatch_status"
              value={status}
              onChange={(event) => setStatus(event.target.value as DispatchStatus)}
            >
              {DISPATCH_STATUSES.map((value) => (
                <option key={value} value={value}>
                  {humanize(value)}
                </option>
              ))}
            </Select>
          </Field>
          {!dispatch ? (
            <Field label="Containers to include" htmlFor="dispatch_containers" className="sm:col-span-2">
              <div className="max-h-40 overflow-y-auto rounded-lg border border-slate-200 bg-white p-2">
                {(ready ?? []).length === 0 ? (
                  <p className="px-2 py-4 text-center text-xs text-slate-500">
                    No containers are ready for dispatch right now.
                  </p>
                ) : (
                  (ready ?? []).map((container) => (
                    <label
                      key={container.container_id}
                      className="flex items-center gap-2 rounded px-2 py-1 text-xs hover:bg-slate-50"
                    >
                      <input
                        type="checkbox"
                        checked={containerIds.includes(container.container_id)}
                        onChange={() => toggleContainer(container.container_id)}
                      />
                      <span className="font-mono">{container.container_number}</span>
                      <span className="text-slate-500">
                        {container.weight_tonnes} t · {humanize(container.priority)}
                      </span>
                    </label>
                  ))
                )}
              </div>
            </Field>
          ) : null}
        </div>
      </form>
    </Modal>
  );
}

/* ------------------------------------------------------------------ */
/* Status update                                                       */
/* ------------------------------------------------------------------ */

function DispatchStatusModal({
  dispatch,
  onClose,
  onSaved,
}: {
  dispatch: Dispatch;
  onClose: () => void;
  onSaved: () => void;
}) {
  const toast = useToast();
  const [status, setStatus] = useState<DispatchStatus>(dispatch.status);
  const [actualDelivery, setActualDelivery] = useState(toDateTimeInput(dispatch.actual_delivery));
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const onSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setSaving(true);
    setFormError(null);
    try {
      await updateDispatchStatus(dispatch.dispatch_id, {
        status,
        actual_delivery: fromDateTimeInput(actualDelivery),
      });
      toast.success("Dispatch status updated", `Dispatch #${dispatch.dispatch_id} is now ${humanize(status)}.`);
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
      title={`Update status · dispatch #${dispatch.dispatch_id}`}
      footer={
        <>
          <Button variant="outline" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button type="submit" form="dispatch-status-form" loading={saving}>
            Update status
          </Button>
        </>
      }
    >
      <form id="dispatch-status-form" className="space-y-4" onSubmit={onSubmit} noValidate>
        {formError ? <Notice tone="danger" title="Status update rejected">{formError}</Notice> : null}
        <Field label="Status" htmlFor="dispatch_status">
          <Select
            id="dispatch_status"
            value={status}
            onChange={(event) => setStatus(event.target.value as DispatchStatus)}
          >
            {DISPATCH_STATUSES.map((value) => (
              <option key={value} value={value}>
                {humanize(value)}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Actual delivery (UTC)" htmlFor="actual_delivery">
          <Input
            id="actual_delivery"
            type="datetime-local"
            value={actualDelivery}
            onChange={(event) => setActualDelivery(event.target.value)}
          />
        </Field>
      </form>
    </Modal>
  );
}

/* ------------------------------------------------------------------ */
/* Add/remove containers                                               */
/* ------------------------------------------------------------------ */

function DispatchContainersModal({
  dispatch,
  onClose,
  onSaved,
}: {
  dispatch: Dispatch;
  onClose: () => void;
  onSaved: () => void;
}) {
  const toast = useToast();
  const [busyId, setBusyId] = useState<number | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [selected, setSelected] = useState<number[]>([]);

  const { data: ready } = usePagedFetch(
    () => listReadyForDispatch(1, 100),
    "dispatch-containers-ready",
  );

  const addSelected = async () => {
    if (selected.length === 0) {
      setFormError("Select at least one container to add.");
      return;
    }
    setBusyId(-1);
    setFormError(null);
    try {
      await addDispatchContainers(dispatch.dispatch_id, selected);
      toast.success("Containers added", `${selected.length} container(s) were added.`);
      onSaved();
    } catch (err) {
      setFormError(errorMessage(err));
    } finally {
      setBusyId(null);
    }
  };

  const remove = async (containerId: number) => {
    setBusyId(containerId);
    setFormError(null);
    try {
      await removeDispatchContainer(dispatch.dispatch_id, containerId);
      toast.success("Container removed", "The container was removed from the dispatch.");
      onSaved();
    } catch (err) {
      setFormError(errorMessage(err));
    } finally {
      setBusyId(null);
    }
  };

  const toggle = (id: number) => {
    setSelected((prev) => (prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]));
  };

  return (
    <Modal
      open
      onClose={onClose}
      title={`Manage containers · dispatch #${dispatch.dispatch_id}`}
      description="Add ready containers or remove existing ones. The backend validates capacity and uniqueness."
      size="lg"
      footer={
        <Button variant="outline" onClick={onClose}>
          Close
        </Button>
      }
    >
      <div className="space-y-4">
        {formError ? <Notice tone="danger" title="Container update rejected">{formError}</Notice> : null}

        <div>
          <p className="text-xs font-semibold text-slate-700">
            Currently assigned ({dispatch.containers.length})
          </p>
          {dispatch.containers.length === 0 ? (
            <p className="mt-1 rounded-lg border border-dashed border-slate-300 px-3 py-4 text-center text-xs text-slate-500">
              No containers assigned yet.
            </p>
          ) : (
            <ul className="mt-1 divide-y divide-slate-100 rounded-lg border border-slate-200">
              {dispatch.containers.map((container) => (
                <li key={container.container_id} className="flex items-center justify-between px-3 py-2">
                  <span className="font-mono text-xs font-semibold text-slate-700">
                    {container.container_number}
                  </span>
                  <Button
                    size="sm"
                    variant="ghost"
                    className="text-rose-600 hover:bg-rose-50"
                    loading={busyId === container.container_id}
                    onClick={() => void remove(container.container_id)}
                  >
                    Remove
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div>
          <p className="text-xs font-semibold text-slate-700">Add ready containers</p>
          <div className="mt-1 max-h-48 overflow-y-auto rounded-lg border border-slate-200 bg-white p-2">
            {(ready ?? []).length === 0 ? (
              <p className="px-2 py-4 text-center text-xs text-slate-500">
                No containers are ready for dispatch right now.
              </p>
            ) : (
              (ready ?? []).map((container) => (
                <label
                  key={container.container_id}
                  className="flex items-center gap-2 rounded px-2 py-1 text-xs hover:bg-slate-50"
                >
                  <input
                    type="checkbox"
                    checked={selected.includes(container.container_id)}
                    onChange={() => toggle(container.container_id)}
                  />
                  <span className="font-mono">{container.container_number}</span>
                  <span className="text-slate-500">
                    {container.weight_tonnes} t · {humanize(container.priority)}
                  </span>
                </label>
              ))
            )}
          </div>
          <div className="mt-2 flex justify-end">
            <Button
              size="sm"
              icon={<PackagePlus className="h-3.5 w-3.5" />}
              loading={busyId === -1}
              disabled={selected.length === 0}
              onClick={() => void addSelected()}
            >
              Add selected ({selected.length})
            </Button>
          </div>
        </div>
      </div>
    </Modal>
  );
}

/* ------------------------------------------------------------------ */
/* Detail                                                              */
/* ------------------------------------------------------------------ */

function DispatchDetailModal({
  dispatchId,
  version,
  vehiclesById,
  driversById,
  onClose,
}: {
  dispatchId: number;
  version: number;
  vehiclesById: Map<number, Vehicle>;
  driversById: Map<number, Driver>;
  onClose: () => void;
}) {
  const { data: dispatch, loading, error } = useFetch<Dispatch>(
    async () => ({ data: await getDispatch(dispatchId), meta: {}, message: "" }),
    `dispatch-detail-${dispatchId}-${version}`,
  );

  return (
    <Modal
      open
      onClose={onClose}
      title={dispatch ? `Dispatch #${dispatch.dispatch_id}` : `Dispatch #${dispatchId}`}
      description={dispatch?.destination}
      size="lg"
      footer={
        <Button variant="outline" onClick={onClose}>
          Close
        </Button>
      }
    >
      {loading && !dispatch ? (
        <p className="py-8 text-center text-sm text-slate-500">Loading dispatch…</p>
      ) : error ? (
        <Notice tone="danger" title="Could not load dispatch">{error}</Notice>
      ) : dispatch ? (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-2">
            <StatusBadge value={dispatch.status} />
            {dispatch.is_delayed ? <StatusBadge value="DELAYED" label="Delayed" /> : null}
          </div>
          <DetailGrid
            items={[
              {
                label: "Vehicle",
                value:
                  dispatch.vehicle?.equipment_name ??
                  vehiclesById.get(dispatch.vehicle_id)?.equipment_name ??
                  `#${dispatch.vehicle_id}`,
              },
              {
                label: "Driver",
                value:
                  dispatch.driver?.driver_name ??
                  driversById.get(dispatch.driver_id)?.driver_name ??
                  `#${dispatch.driver_id}`,
              },
              { label: "Destination", value: dispatch.destination },
              { label: "Dispatch time", value: formatDateTime(dispatch.dispatch_time) },
              { label: "Expected delivery", value: formatDateTime(dispatch.expected_delivery) },
              { label: "Actual delivery", value: formatDateTime(dispatch.actual_delivery) },
              { label: "Total weight", value: `${dispatch.total_weight_tonnes} t` },
              { label: "Containers", value: dispatch.containers.length },
            ]}
          />
          {dispatch.containers.length > 0 ? (
            <div className="overflow-x-auto rounded-lg border border-slate-200">
              <table className="min-w-full text-left text-xs">
                <thead className="bg-slate-50 text-[10px] uppercase tracking-wider text-slate-500">
                  <tr>
                    <th className="px-3 py-2">Container</th>
                    <th className="px-3 py-2">Weight</th>
                    <th className="px-3 py-2">Priority</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {dispatch.containers.map((container) => (
                    <tr key={container.container_id}>
                      <td className="px-3 py-2 font-mono font-semibold text-slate-700">
                        {container.container_number}
                      </td>
                      <td className="px-3 py-2 tabular-nums text-slate-600">
                        {container.weight_tonnes} t
                      </td>
                      <td className="px-3 py-2">
                        <StatusBadge value={container.priority} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : null}
        </div>
      ) : null}
    </Modal>
  );
}

/* ------------------------------------------------------------------ */
/* Eye icon helper                                                     */
/* ------------------------------------------------------------------ */

function EyeIcon() {
  return <Eye className="h-4 w-4" />;
}
