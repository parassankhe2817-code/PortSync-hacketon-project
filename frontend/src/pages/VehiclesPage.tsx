import { useState, type FormEvent } from "react";
import {
  ClipboardCheck,
  Fuel,
  IdCard,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  Truck,
  UserRound,
} from "lucide-react";
import {
  assignVehicle,
  createVehicle,
  deleteVehicle,
  listVehicles,
  updateVehicle,
} from "@/api/vehicles";
import {
  createDriver,
  deleteDriver,
  listDriverPairings,
  listDrivers,
  updateDriver,
  updateDriverDuty,
} from "@/api/drivers";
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
  Tabs,
  type Column,
} from "@/components/ui";
import {
  DEFAULT_PAGE_SIZE,
  DUTY_STATUSES,
  EQUIPMENT_STATUSES,
  VEHICLE_KINDS,
} from "@/config/constants";
import { usePermissions } from "@/hooks/usePermissions";
import { usePagedFetch } from "@/hooks/useFetch";
import { useDebouncedValue } from "@/hooks/useDebouncedValue";
import { useLiveRevision } from "@/hooks/useLiveRevision";
import { useToast } from "@/hooks/useToast";
import { errorMessage, getFieldErrors } from "@/utils/errors";
import {
  formatPercent,
  formatTonnes,
  humanize,
} from "@/utils/format";
import { paginationFromMeta } from "@/utils/pagination";
import type {
  Driver,
  DriverPairing,
  DutyStatus,
  EquipmentStatus,
  PortOperation,
  Vehicle,
  VehicleKind,
} from "@/types";

type TabId = "vehicles" | "drivers" | "pairings";

export default function VehiclesPage() {
  const { canManageAssets, canApprove, canOperate } = usePermissions();
  const toast = useToast();
  const revision = useLiveRevision();
  const [tab, setTab] = useState<TabId>("vehicles");
  const [version, setVersion] = useState(0);

  const [vehicleSearch, setVehicleSearch] = useState("");
  const debouncedVehicleSearch = useDebouncedValue(vehicleSearch);
  const [vehicleStatus, setVehicleStatus] = useState("");
  const [minCapacity, setMinCapacity] = useState("");
  const [lowFuel, setLowFuel] = useState("");
  const [vehiclePage, setVehiclePage] = useState(1);

  const [driverSearch, setDriverSearch] = useState("");
  const debouncedDriverSearch = useDebouncedValue(driverSearch);
  const [dutyStatus, setDutyStatus] = useState("");
  const [driverPage, setDriverPage] = useState(1);

  const [vehicleFormOpen, setVehicleFormOpen] = useState(false);
  const [editingVehicle, setEditingVehicle] = useState<Vehicle | null>(null);
  const [vehicleDeleteTarget, setVehicleDeleteTarget] = useState<Vehicle | null>(null);
  const [vehicleAssignTarget, setVehicleAssignTarget] = useState<Vehicle | null>(null);

  const [driverFormOpen, setDriverFormOpen] = useState(false);
  const [editingDriver, setEditingDriver] = useState<Driver | null>(null);
  const [driverDeleteTarget, setDriverDeleteTarget] = useState<Driver | null>(null);

  const [deleting, setDeleting] = useState(false);

  const {
    data: vehicles,
    meta: vehicleMeta,
    loading: vehiclesLoading,
    error: vehiclesError,
    refetch: refetchVehicles,
  } = usePagedFetch(
    () =>
      listVehicles({
        page: vehiclePage,
        page_size: DEFAULT_PAGE_SIZE,
        search: debouncedVehicleSearch,
        status: vehicleStatus as EquipmentStatus | "",
        min_capacity: minCapacity ? Number(minCapacity) : undefined,
        low_fuel: lowFuel === "" ? undefined : lowFuel === "yes",
      }),
    `vehicles-${vehiclePage}-${debouncedVehicleSearch}-${vehicleStatus}-${minCapacity}-${lowFuel}-${revision}-${version}`,
  );

  const {
    data: drivers,
    meta: driverMeta,
    loading: driversLoading,
    error: driversError,
    refetch: refetchDrivers,
  } = usePagedFetch(
    () =>
      listDrivers({
        page: driverPage,
        page_size: DEFAULT_PAGE_SIZE,
        search: debouncedDriverSearch,
        duty_status: dutyStatus as DutyStatus | "",
      }),
    `drivers-${driverPage}-${debouncedDriverSearch}-${dutyStatus}-${revision}-${version}`,
  );

  const { data: pairings, loading: pairingsLoading, error: pairingsError, refetch: refetchPairings } =
    usePagedFetch(
      async () => ({
        items: await listDriverPairings(),
        meta: {},
      }),
      `pairings-${revision}-${version}`,
    );

  const vehiclePagination = paginationFromMeta(
    vehicleMeta,
    vehiclePage,
    DEFAULT_PAGE_SIZE,
    vehicles?.length ?? 0,
  );
  const driverPagination = paginationFromMeta(
    driverMeta,
    driverPage,
    DEFAULT_PAGE_SIZE,
    drivers?.length ?? 0,
  );

  const afterChange = () => {
    setVersion((value) => value + 1);
    refetchVehicles();
    refetchDrivers();
    refetchPairings();
  };

  const handleVehicleDelete = async () => {
    if (!vehicleDeleteTarget) return;
    setDeleting(true);
    try {
      await deleteVehicle(vehicleDeleteTarget.equipment_id);
      toast.success("Vehicle deleted", `${vehicleDeleteTarget.equipment_name} was removed.`);
      setVehicleDeleteTarget(null);
      afterChange();
    } catch (err) {
      toast.error("Vehicle not deleted", errorMessage(err));
    } finally {
      setDeleting(false);
    }
  };

  const handleDriverDelete = async () => {
    if (!driverDeleteTarget) return;
    setDeleting(true);
    try {
      await deleteDriver(driverDeleteTarget.driver_id);
      toast.success("Driver deleted", `${driverDeleteTarget.driver_name} was removed.`);
      setDriverDeleteTarget(null);
      afterChange();
    } catch (err) {
      toast.error("Driver not deleted", errorMessage(err));
    } finally {
      setDeleting(false);
    }
  };

  const changeDuty = async (driver: Driver, next: DutyStatus) => {
    try {
      await updateDriverDuty(driver.driver_id, next);
      toast.success("Duty status updated", `${driver.driver_name} is now ${humanize(next)}.`);
      afterChange();
    } catch (err) {
      toast.error("Duty update rejected", errorMessage(err));
    }
  };

  const vehicleColumns: Column<Vehicle>[] = [
    {
      key: "vehicle",
      header: "Vehicle",
      sortValue: (vehicle) => vehicle.equipment_name,
      render: (vehicle) => (
        <div className="flex items-center gap-2.5">
          <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-violet-50 text-violet-600">
            <Truck className="h-4 w-4" />
          </span>
          <div>
            <p className="font-semibold text-slate-800">{vehicle.equipment_name}</p>
            <p className="font-mono text-[11px] text-slate-500">
              {vehicle.vehicle_number} · {vehicle.equipment_code}
            </p>
          </div>
        </div>
      ),
    },
    {
      key: "kind",
      header: "Kind",
      sortValue: (vehicle) => vehicle.vehicle_kind,
      render: (vehicle) => (
        <span className="text-xs text-slate-600">{humanize(vehicle.vehicle_kind)}</span>
      ),
    },
    {
      key: "capacity",
      header: "Load capacity",
      sortValue: (vehicle) => vehicle.load_capacity_tonnes,
      render: (vehicle) => (
        <span className="text-xs tabular-nums text-slate-600">
          {formatTonnes(vehicle.load_capacity_tonnes)}
        </span>
      ),
    },
    {
      key: "fuel",
      header: "Fuel",
      sortValue: (vehicle) => vehicle.fuel_level_percent,
      render: (vehicle) => (
        <div className="flex w-32 items-center gap-1.5">
          <ProgressBar
            value={vehicle.fuel_level_percent}
            tone={
              vehicle.fuel_level_percent < 20
                ? "rose"
                : vehicle.fuel_level_percent < 40
                  ? "amber"
                  : "emerald"
            }
            showValue={false}
          />
          <span
            className={
              vehicle.fuel_level_percent < 20
                ? "text-[11px] font-semibold tabular-nums text-rose-600"
                : "text-[11px] tabular-nums text-slate-600"
            }
          >
            {formatPercent(vehicle.fuel_level_percent, 0)}
          </span>
        </div>
      ),
    },
    {
      key: "health",
      header: "Health",
      sortValue: (vehicle) => vehicle.health_score,
      render: (vehicle) => (
        <span className="text-xs tabular-nums text-slate-600">
          {formatPercent(vehicle.health_score, 0)}
        </span>
      ),
    },
    {
      key: "status",
      header: "Status",
      sortValue: (vehicle) => vehicle.status,
      render: (vehicle) => <StatusBadge value={vehicle.status} />,
    },
    {
      key: "location",
      header: "Location",
      render: (vehicle) => (
        <span className="text-xs text-slate-600">
          {vehicle.location_description ?? "—"}
        </span>
      ),
    },
    {
      key: "actions",
      header: "",
      className: "text-right",
      render: (vehicle) => (
        <div className="flex justify-end gap-1">
          {canApprove ? (
            <button
              type="button"
              onClick={() => setVehicleAssignTarget(vehicle)}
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
                  setEditingVehicle(vehicle);
                  setVehicleFormOpen(true);
                }}
                className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-800"
                title="Edit vehicle"
              >
                <Pencil className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => setVehicleDeleteTarget(vehicle)}
                className="rounded-lg p-1.5 text-rose-500 hover:bg-rose-50"
                title="Delete vehicle"
              >
                <Trash2 className="h-4 w-4" />
              </button>
            </>
          ) : null}
        </div>
      ),
    },
  ];

  const driverColumns: Column<Driver>[] = [
    {
      key: "driver",
      header: "Driver",
      sortValue: (driver) => driver.driver_name,
      render: (driver) => (
        <div className="flex items-center gap-2.5">
          <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-sky-50 text-sky-600">
            <UserRound className="h-4 w-4" />
          </span>
          <div>
            <p className="font-semibold text-slate-800">{driver.driver_name}</p>
            <p className="text-[11px] text-slate-500">{driver.phone}</p>
          </div>
        </div>
      ),
    },
    {
      key: "license",
      header: "Licence",
      render: (driver) => (
        <span className="font-mono text-[11px] text-slate-600">{driver.license_number}</span>
      ),
    },
    {
      key: "shift",
      header: "Shift",
      render: (driver) => (
        <span className="text-xs text-slate-600">
          {driver.shift_start ?? "—"} → {driver.shift_end ?? "—"}
        </span>
      ),
    },
    {
      key: "duty",
      header: "Duty status",
      sortValue: (driver) => driver.duty_status,
      render: (driver) => (
        <div className="flex items-center gap-2">
          <StatusBadge value={driver.duty_status} />
          {canOperate ? (
            <Select
              aria-label={`Change duty status for ${driver.driver_name}`}
              className="h-8 w-32 py-1 text-[11px]"
              value={driver.duty_status}
              onChange={(event) =>
                void changeDuty(driver, event.target.value as DutyStatus)
              }
            >
              {DUTY_STATUSES.map((value) => (
                <option key={value} value={value}>
                  {humanize(value)}
                </option>
              ))}
            </Select>
          ) : null}
        </div>
      ),
    },
    {
      key: "actions",
      header: "",
      className: "text-right",
      render: (driver) =>
        canManageAssets ? (
          <div className="flex justify-end gap-1">
            <button
              type="button"
              onClick={() => {
                setEditingDriver(driver);
                setDriverFormOpen(true);
              }}
              className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-800"
              title="Edit driver"
            >
              <Pencil className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => setDriverDeleteTarget(driver)}
              className="rounded-lg p-1.5 text-rose-500 hover:bg-rose-50"
              title="Delete driver"
            >
              <Trash2 className="h-4 w-4" />
            </button>
          </div>
        ) : null,
    },
  ];

  const pairingColumns: Column<DriverPairing>[] = [
    {
      key: "driver",
      header: "Driver",
      sortValue: (pairing) => pairing.driver_name,
      render: (pairing) => (
        <span className="text-xs font-semibold text-slate-800">{pairing.driver_name}</span>
      ),
    },
    {
      key: "vehicle",
      header: "Vehicle",
      render: (pairing) => (
        <span className="text-xs text-slate-600">
          {pairing.vehicle_number} · {pairing.equipment_code}
        </span>
      ),
    },
    {
      key: "source",
      header: "Source",
      render: (pairing) => <StatusBadge value={pairing.source} label={humanize(pairing.source)} />,
    },
    {
      key: "operation",
      header: "Operation",
      render: (pairing) => (
        <span className="text-xs text-slate-600">
          {pairing.operation_id ? `#${pairing.operation_id}` : "—"}
        </span>
      ),
    },
    {
      key: "dispatch",
      header: "Dispatch",
      render: (pairing) => (
        <span className="text-xs text-slate-600">
          {pairing.dispatch_id ? `#${pairing.dispatch_id}` : "—"}
        </span>
      ),
    },
    {
      key: "status",
      header: "Status",
      render: (pairing) => <StatusBadge value={pairing.status} label={humanize(pairing.status)} />,
    },
  ];

  return (
    <div className="space-y-4">
      <PageHeader
        eyebrow="Assets"
        title="Vehicles & drivers"
        description="Road transport resources. Driver-vehicle pairings are derived by the backend from active assignments and dispatches."
        actions={
          <>
            <Button
              variant="outline"
              size="sm"
              icon={<RefreshCw className="h-3.5 w-3.5" />}
              onClick={() => {
                refetchVehicles();
                refetchDrivers();
                refetchPairings();
              }}
              loading={vehiclesLoading || driversLoading || pairingsLoading}
            >
              Refresh
            </Button>
            {canManageAssets && tab === "vehicles" ? (
              <Button
                size="sm"
                icon={<Plus className="h-4 w-4" />}
                onClick={() => {
                  setEditingVehicle(null);
                  setVehicleFormOpen(true);
                }}
              >
                Add vehicle
              </Button>
            ) : null}
            {canManageAssets && tab === "drivers" ? (
              <Button
                size="sm"
                icon={<Plus className="h-4 w-4" />}
                onClick={() => {
                  setEditingDriver(null);
                  setDriverFormOpen(true);
                }}
              >
                Add driver
              </Button>
            ) : null}
          </>
        }
      />

      <Tabs
        tabs={[
          { id: "vehicles", label: "Vehicles", count: vehiclePagination.total },
          { id: "drivers", label: "Drivers", count: driverPagination.total },
          { id: "pairings", label: "Pairings", count: pairings?.length ?? 0 },
        ]}
        active={tab}
        onChange={(id) => setTab(id as TabId)}
      />

      {tab === "vehicles" ? (
        <DataTable
          columns={vehicleColumns}
          rows={vehicles ?? []}
          rowKey={(vehicle) => vehicle.equipment_id}
          loading={vehiclesLoading}
          error={vehiclesError}
          onRetry={refetchVehicles}
          emptyTitle="No vehicles match the filters"
          emptyDescription="Adjust the filters or add a vehicle as a port manager."
          pagination={{
            page: vehiclePage,
            pageSize: DEFAULT_PAGE_SIZE,
            total: vehiclePagination.total,
            totalPages: vehiclePagination.total_pages,
            onPageChange: setVehiclePage,
          }}
          toolbar={
            <div className="flex flex-col gap-2 lg:flex-row lg:items-center">
              <div className="relative flex-1">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <Input
                  className="pl-9"
                  placeholder="Search vehicles by name, number or code…"
                  value={vehicleSearch}
                  onChange={(event) => {
                    setVehicleSearch(event.target.value);
                    setVehiclePage(1);
                  }}
                />
              </div>
              <div className="flex flex-wrap gap-2">
                <Select
                  aria-label="Status"
                  value={vehicleStatus}
                  onChange={(event) => {
                    setVehicleStatus(event.target.value);
                    setVehiclePage(1);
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
                <Select
                  aria-label="Low fuel"
                  value={lowFuel}
                  onChange={(event) => {
                    setLowFuel(event.target.value);
                    setVehiclePage(1);
                  }}
                  className="w-auto"
                >
                  <option value="">Any fuel level</option>
                  <option value="yes">Low fuel only</option>
                  <option value="no">Normal fuel</option>
                </Select>
                <Input
                  aria-label="Minimum load capacity"
                  type="number"
                  min={0}
                  placeholder="Min capacity (t)"
                  className="w-40"
                  value={minCapacity}
                  onChange={(event) => {
                    setMinCapacity(event.target.value);
                    setVehiclePage(1);
                  }}
                />
              </div>
            </div>
          }
        />
      ) : null}

      {tab === "drivers" ? (
        <DataTable
          columns={driverColumns}
          rows={drivers ?? []}
          rowKey={(driver) => driver.driver_id}
          loading={driversLoading}
          error={driversError}
          onRetry={refetchDrivers}
          emptyTitle="No drivers match the filters"
          emptyDescription="Adjust the search or duty status filter."
          pagination={{
            page: driverPage,
            pageSize: DEFAULT_PAGE_SIZE,
            total: driverPagination.total,
            totalPages: driverPagination.total_pages,
            onPageChange: setDriverPage,
          }}
          toolbar={
            <div className="flex flex-col gap-2 sm:flex-row">
              <div className="relative flex-1">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <Input
                  className="pl-9"
                  placeholder="Search drivers by name or phone…"
                  value={driverSearch}
                  onChange={(event) => {
                    setDriverSearch(event.target.value);
                    setDriverPage(1);
                  }}
                />
              </div>
              <Select
                aria-label="Duty status"
                value={dutyStatus}
                onChange={(event) => {
                  setDutyStatus(event.target.value);
                  setDriverPage(1);
                }}
                className="sm:w-48"
              >
                <option value="">All duty statuses</option>
                {DUTY_STATUSES.map((value) => (
                  <option key={value} value={value}>
                    {humanize(value)}
                  </option>
                ))}
              </Select>
            </div>
          }
        />
      ) : null}

      {tab === "pairings" ? (
        <div className="space-y-3">
          <Notice tone="info" title="Derived pairing list">
            GET /api/drivers/pairings combines active resource assignments and
            dispatches. It is read-only.
          </Notice>
          <DataTable
            columns={pairingColumns}
            rows={pairings ?? []}
            rowKey={(pairing) =>
              `${pairing.source}-${pairing.driver_id}-${pairing.vehicle_id}-${pairing.operation_id ?? 0}-${pairing.dispatch_id ?? 0}`
            }
            loading={pairingsLoading}
            error={pairingsError}
            onRetry={refetchPairings}
            emptyTitle="No active driver-vehicle pairings"
            emptyDescription="Pairings appear when an assignment or dispatch links a driver to a vehicle."
          />
        </div>
      ) : null}

      {vehicleFormOpen ? (
        <VehicleFormModal
          vehicle={editingVehicle}
          onClose={() => setVehicleFormOpen(false)}
          onSaved={() => {
            setVehicleFormOpen(false);
            afterChange();
          }}
        />
      ) : null}

      {driverFormOpen ? (
        <DriverFormModal
          driver={editingDriver}
          onClose={() => setDriverFormOpen(false)}
          onSaved={() => {
            setDriverFormOpen(false);
            afterChange();
          }}
        />
      ) : null}

      {vehicleAssignTarget ? (
        <VehicleAssignModal
          vehicle={vehicleAssignTarget}
          onClose={() => setVehicleAssignTarget(null)}
          onSaved={() => {
            setVehicleAssignTarget(null);
            afterChange();
          }}
        />
      ) : null}

      <ConfirmDialog
        open={Boolean(vehicleDeleteTarget)}
        title="Delete vehicle?"
        message={
          <>
            <strong>{vehicleDeleteTarget?.equipment_name}</strong> will be deleted.
            The backend refuses when assignments, dispatches or maintenance records
            still reference it.
          </>
        }
        confirmLabel="Delete vehicle"
        loading={deleting}
        onConfirm={handleVehicleDelete}
        onClose={() => setVehicleDeleteTarget(null)}
      />

      <ConfirmDialog
        open={Boolean(driverDeleteTarget)}
        title="Delete driver?"
        message={
          <>
            <strong>{driverDeleteTarget?.driver_name}</strong> will be deleted. The
            backend refuses when the driver is referenced by assignments or
            dispatches.
          </>
        }
        confirmLabel="Delete driver"
        loading={deleting}
        onConfirm={handleDriverDelete}
        onClose={() => setDriverDeleteTarget(null)}
      />
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Vehicle form                                                        */
/* ------------------------------------------------------------------ */

function VehicleFormModal({
  vehicle,
  onClose,
  onSaved,
}: {
  vehicle: Vehicle | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const toast = useToast();
  const [code, setCode] = useState(vehicle?.equipment_code ?? "");
  const [name, setName] = useState(vehicle?.equipment_name ?? "");
  const [location, setLocation] = useState(vehicle?.location_description ?? "");
  const [health, setHealth] = useState(String(vehicle?.health_score ?? 100));
  const [number, setNumber] = useState(vehicle?.vehicle_number ?? "");
  const [kind, setKind] = useState<VehicleKind>(vehicle?.vehicle_kind ?? "TRUCK");
  const [capacity, setCapacity] = useState(String(vehicle?.load_capacity_tonnes ?? ""));
  const [fuel, setFuel] = useState(String(vehicle?.fuel_level_percent ?? 100));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const onSubmit = async (event: FormEvent) => {
    event.preventDefault();
    const next: Record<string, string> = {};
    if (!code.trim()) next.equipment_code = "Equipment code is required.";
    if (!name.trim()) next.equipment_name = "Equipment name is required.";
    if (!number.trim()) next.vehicle_number = "Vehicle number is required.";
    if (!capacity || Number(capacity) <= 0) {
      next.load_capacity_tonnes = "Load capacity must be greater than zero.";
    }
    if (Number(fuel) < 0 || Number(fuel) > 100) {
      next.fuel_level_percent = "Fuel must be between 0 and 100.";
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
      vehicle_number: number.trim(),
      vehicle_kind: kind,
      load_capacity_tonnes: Number(capacity),
      fuel_level_percent: Number(fuel),
    };
    try {
      if (vehicle) {
        await updateVehicle(vehicle.equipment_id, payload);
        toast.success("Vehicle updated", `${payload.equipment_name} was saved.`);
      } else {
        await createVehicle(payload);
        toast.success("Vehicle created", `${payload.equipment_name} was added.`);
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
      title={vehicle ? `Edit ${vehicle.equipment_name}` : "Add a vehicle"}
      description="Fuel level is shown in red below 20% on the vehicles table."
      size="lg"
      footer={
        <>
          <Button variant="outline" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button type="submit" form="vehicle-form" loading={saving}>
            {vehicle ? "Save vehicle" : "Create vehicle"}
          </Button>
        </>
      }
    >
      <form id="vehicle-form" className="space-y-4" onSubmit={onSubmit} noValidate>
        {formError ? <Notice tone="danger" title="Could not save vehicle">{formError}</Notice> : null}
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Equipment code" htmlFor="vehicle_code" error={errors.equipment_code} required>
            <Input
              id="vehicle_code"
              className="font-mono"
              value={code}
              invalid={Boolean(errors.equipment_code)}
              onChange={(event) => setCode(event.target.value)}
            />
          </Field>
          <Field label="Equipment name" htmlFor="vehicle_name" error={errors.equipment_name} required>
            <Input
              id="vehicle_name"
              value={name}
              invalid={Boolean(errors.equipment_name)}
              onChange={(event) => setName(event.target.value)}
            />
          </Field>
          <Field label="Vehicle number" htmlFor="vehicle_number" error={errors.vehicle_number} required>
            <Input
              id="vehicle_number"
              value={number}
              invalid={Boolean(errors.vehicle_number)}
              onChange={(event) => setNumber(event.target.value)}
            />
          </Field>
          <Field label="Vehicle kind" htmlFor="vehicle_kind">
            <Select
              id="vehicle_kind"
              value={kind}
              onChange={(event) => setKind(event.target.value as VehicleKind)}
            >
              {VEHICLE_KINDS.map((value) => (
                <option key={value} value={value}>
                  {humanize(value)}
                </option>
              ))}
            </Select>
          </Field>
          <Field
            label="Load capacity (t)"
            htmlFor="vehicle_capacity"
            error={errors.load_capacity_tonnes}
            required
          >
            <Input
              id="vehicle_capacity"
              type="number"
              min={0.1}
              step="0.1"
              value={capacity}
              invalid={Boolean(errors.load_capacity_tonnes)}
              onChange={(event) => setCapacity(event.target.value)}
            />
          </Field>
          <Field label="Fuel level (%)" htmlFor="vehicle_fuel" error={errors.fuel_level_percent}>
            <Input
              id="vehicle_fuel"
              type="number"
              min={0}
              max={100}
              step="0.1"
              value={fuel}
              invalid={Boolean(errors.fuel_level_percent)}
              onChange={(event) => setFuel(event.target.value)}
            />
          </Field>
          <Field label="Health score (%)" htmlFor="vehicle_health">
            <Input
              id="vehicle_health"
              type="number"
              min={0}
              max={100}
              step="0.1"
              value={health}
              onChange={(event) => setHealth(event.target.value)}
            />
          </Field>
          <Field label="Location description" htmlFor="vehicle_location">
            <Input
              id="vehicle_location"
              value={location}
              onChange={(event) => setLocation(event.target.value)}
            />
          </Field>
        </div>
        <p className="flex items-center gap-1.5 text-[11px] text-slate-500">
          <Fuel className="h-3.5 w-3.5" /> Low fuel is also surfaced by the backend
          alerts engine.
        </p>
      </form>
    </Modal>
  );
}

/* ------------------------------------------------------------------ */
/* Driver form                                                         */
/* ------------------------------------------------------------------ */

function DriverFormModal({
  driver,
  onClose,
  onSaved,
}: {
  driver: Driver | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const toast = useToast();
  const [name, setName] = useState(driver?.driver_name ?? "");
  const [phone, setPhone] = useState(driver?.phone ?? "");
  const [license, setLicense] = useState(driver?.license_number ?? "");
  const [duty, setDuty] = useState<DutyStatus>(driver?.duty_status ?? "AVAILABLE");
  const [shiftStart, setShiftStart] = useState(driver?.shift_start?.slice(0, 5) ?? "");
  const [shiftEnd, setShiftEnd] = useState(driver?.shift_end?.slice(0, 5) ?? "");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const onSubmit = async (event: FormEvent) => {
    event.preventDefault();
    const next: Record<string, string> = {};
    if (!name.trim()) next.driver_name = "Driver name is required.";
    if (phone.trim().length < 5) next.phone = "Phone must be at least 5 characters.";
    if (license.trim().length < 3) {
      next.license_number = "Licence number must be at least 3 characters.";
    }
    setErrors(next);
    if (Object.keys(next).length > 0) return;

    setSaving(true);
    setFormError(null);
    const payload = {
      driver_name: name.trim(),
      phone: phone.trim(),
      license_number: license.trim(),
      duty_status: duty,
      shift_start: shiftStart || null,
      shift_end: shiftEnd || null,
    };
    try {
      if (driver) {
        await updateDriver(driver.driver_id, payload);
        toast.success("Driver updated", `${payload.driver_name} was saved.`);
      } else {
        await createDriver(payload);
        toast.success("Driver created", `${payload.driver_name} was added.`);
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
      title={driver ? `Edit ${driver.driver_name}` : "Add a driver"}
      description="Phone numbers must be unique. Shift times are stored as HH:MM."
      footer={
        <>
          <Button variant="outline" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button type="submit" form="driver-form" loading={saving}>
            {driver ? "Save driver" : "Create driver"}
          </Button>
        </>
      }
    >
      <form id="driver-form" className="space-y-4" onSubmit={onSubmit} noValidate>
        {formError ? <Notice tone="danger" title="Could not save driver">{formError}</Notice> : null}
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Driver name" htmlFor="driver_name" error={errors.driver_name} required>
            <Input
              id="driver_name"
              value={name}
              invalid={Boolean(errors.driver_name)}
              onChange={(event) => setName(event.target.value)}
            />
          </Field>
          <Field label="Phone" htmlFor="driver_phone" error={errors.phone} required>
            <Input
              id="driver_phone"
              value={phone}
              invalid={Boolean(errors.phone)}
              onChange={(event) => setPhone(event.target.value)}
            />
          </Field>
          <Field label="Licence number" htmlFor="driver_license" error={errors.license_number} required>
            <Input
              id="driver_license"
              className="font-mono"
              value={license}
              invalid={Boolean(errors.license_number)}
              onChange={(event) => setLicense(event.target.value)}
            />
          </Field>
          <Field label="Duty status" htmlFor="driver_duty">
            <Select
              id="driver_duty"
              value={duty}
              onChange={(event) => setDuty(event.target.value as DutyStatus)}
            >
              {DUTY_STATUSES.map((value) => (
                <option key={value} value={value}>
                  {humanize(value)}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Shift start" htmlFor="shift_start">
            <Input
              id="shift_start"
              type="time"
              value={shiftStart}
              onChange={(event) => setShiftStart(event.target.value)}
            />
          </Field>
          <Field label="Shift end" htmlFor="shift_end">
            <Input
              id="shift_end"
              type="time"
              value={shiftEnd}
              onChange={(event) => setShiftEnd(event.target.value)}
            />
          </Field>
        </div>
        <p className="flex items-center gap-1.5 text-[11px] text-slate-500">
          <IdCard className="h-3.5 w-3.5" /> Licence and phone are validated by the
          backend for uniqueness where applicable.
        </p>
      </form>
    </Modal>
  );
}

/* ------------------------------------------------------------------ */
/* Vehicle assignment                                                  */
/* ------------------------------------------------------------------ */

function VehicleAssignModal({
  vehicle,
  onClose,
  onSaved,
}: {
  vehicle: Vehicle;
  onClose: () => void;
  onSaved: () => void;
}) {
  const toast = useToast();
  const { data: operations } = usePagedFetch(
    () => listOperations({ page: 1, page_size: 100 }),
    "vehicle-assign-operations",
  );
  const { data: drivers } = usePagedFetch(
    () => listDrivers({ page: 1, page_size: 100, duty_status: "AVAILABLE" }),
    "vehicle-assign-drivers",
  );
  const [operationId, setOperationId] = useState("");
  const [driverId, setDriverId] = useState("");
  const [score, setScore] = useState("");
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const onSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (!operationId) {
      setFormError("Select an operation to assign this vehicle to.");
      return;
    }
    setSaving(true);
    setFormError(null);
    try {
      await assignVehicle(vehicle.equipment_id, {
        operation_id: Number(operationId),
        driver_id: driverId ? Number(driverId) : null,
        allocation_score: score ? Number(score) : null,
      });
      toast.success("Vehicle assigned", `${vehicle.equipment_name} was assigned.`);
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
      title={`Assign ${vehicle.equipment_name}`}
      description="Creates a resource assignment. The backend rejects busy or conflicting equipment and drivers."
      footer={
        <>
          <Button variant="outline" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button type="submit" form="vehicle-assign-form" loading={saving}>
            Assign vehicle
          </Button>
        </>
      }
    >
      <form id="vehicle-assign-form" className="space-y-4" onSubmit={onSubmit} noValidate>
        {formError ? <Notice tone="danger" title="Assignment rejected">{formError}</Notice> : null}
        <Field label="Operation" htmlFor="vehicle_operation" required>
          <Select
            id="vehicle_operation"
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
        <Field label="Driver (optional)" htmlFor="vehicle_driver">
          <Select
            id="vehicle_driver"
            value={driverId}
            onChange={(event) => setDriverId(event.target.value)}
          >
            <option value="">No driver</option>
            {(drivers ?? []).map((driver) => (
              <option key={driver.driver_id} value={driver.driver_id}>
                {driver.driver_name} · {humanize(driver.duty_status)}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Allocation score (optional)" htmlFor="vehicle_score" hint="0–100">
          <Input
            id="vehicle_score"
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
