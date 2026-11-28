import { useMemo, useState, type FormEvent } from "react";
import {
  Eye,
  PlayCircle,
  Plus,
  RefreshCw,
} from "lucide-react";
import {
  applySimulation,
  createSimulation,
  getSimulation,
  listSimulations,
  updateSimulationStatus,
} from "@/api/simulations";
import { listCranes } from "@/api/cranes";
import { listDocks } from "@/api/docks";
import { listVehicles } from "@/api/vehicles";
import {
  Button,
  ConfirmDialog,
  DataTable,
  DetailGrid,
  Field,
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
  SIMULATION_STATUSES,
  SIMULATION_TYPES,
} from "@/config/constants";
import { usePermissions } from "@/hooks/usePermissions";
import { useFetch, usePagedFetch } from "@/hooks/useFetch";
import { useLiveRevision } from "@/hooks/useLiveRevision";
import { useToast } from "@/hooks/useToast";
import { errorMessage, getFieldErrors } from "@/utils/errors";
import {
  formatDateTime,
  formatNumber,
  humanize,
} from "@/utils/format";
import { paginationFromMeta } from "@/utils/pagination";
import type {
  SimulationApplyStep,
  SimulationAlternativeResource,
  SimulationLog,
  SimulationOperationRef,
  SimulationStatus,
  SimulationType,
} from "@/types";

export default function SimulationsPage() {
  const { canOperate, canApprove } = usePermissions();
  const toast = useToast();
  const revision = useLiveRevision();

  const [type, setType] = useState("");
  const [status, setStatus] = useState("");
  const [page, setPage] = useState(1);
  const [pageSize] = useState(DEFAULT_PAGE_SIZE);
  const [version, setVersion] = useState(0);

  const [createOpen, setCreateOpen] = useState(false);
  const [detailId, setDetailId] = useState<number | null>(null);
  const [applyTarget, setApplyTarget] = useState<SimulationLog | null>(null);
  const [busy, setBusy] = useState<number | null>(null);

  const {
    data: simulations,
    meta,
    loading,
    error,
    refetch,
  } = usePagedFetch(
    () =>
      listSimulations({
        page,
        page_size: pageSize,
        simulation_type: type as SimulationType | "",
        status: status as SimulationStatus | "",
      }),
    `simulations-${page}-${pageSize}-${type}-${status}-${revision}-${version}`,
  );

  const pagination = paginationFromMeta(meta, page, pageSize, simulations?.length ?? 0);

  const afterChange = () => {
    setVersion((value) => value + 1);
    refetch();
  };

  const runStatus = async (simulation: SimulationLog, next: SimulationStatus) => {
    setBusy(simulation.simulation_id);
    try {
      await updateSimulationStatus(simulation.simulation_id, { status: next });
      toast.success("Simulation updated", `Status set to ${humanize(next)}.`);
      afterChange();
    } catch (err) {
      toast.error("Status update rejected", errorMessage(err));
    } finally {
      setBusy(null);
    }
  };

  const handleApply = async () => {
    if (!applyTarget) return;
    setBusy(applyTarget.simulation_id);
    try {
      const result = await applySimulation(applyTarget.simulation_id);
      toast.success(
        "Simulation applied",
        `${result.applied_steps.length} corrective step(s) were applied.`,
      );
      setApplyTarget(null);
      afterChange();
    } catch (err) {
      toast.error("Apply rejected", errorMessage(err));
    } finally {
      setBusy(null);
    }
  };

  const columns: Column<SimulationLog>[] = [
    {
      key: "simulation",
      header: "Simulation",
      sortValue: (row) => row.simulation_id,
      render: (row) => (
        <div>
          <p className="font-semibold text-slate-800">#{row.simulation_id}</p>
          <p className="text-[11px] text-slate-500">{humanize(row.simulation_type)}</p>
        </div>
      ),
    },
    {
      key: "scenario",
      header: "Scenario",
      render: (row) => (
        <span className="max-w-xs truncate text-xs text-slate-600" title={row.scenario_description}>
          {row.scenario_description}
        </span>
      ),
    },
    {
      key: "target",
      header: "Affected resource",
      render: (row) => (
        <span className="text-[11px] text-slate-600">
          {row.affected_equipment_id
            ? `Equipment #${row.affected_equipment_id}`
            : row.affected_dock_id
              ? `Dock #${row.affected_dock_id}`
              : "—"}
        </span>
      ),
    },
    {
      key: "delay",
      header: "Est. delay",
      sortValue: (row) => row.estimated_delay_minutes ?? 0,
      render: (row) => (
        <span className="text-xs tabular-nums text-slate-600">
          {row.estimated_delay_minutes ?? 0} min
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
          <button
            type="button"
            className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-800"
            onClick={() => setDetailId(row.simulation_id)}
            title="View simulation"
          >
            <EyeIcon />
          </button>
          {canApprove && row.status === "CREATED" ? (
            <Button
              size="sm"
              variant="outline"
              loading={busy === row.simulation_id}
              onClick={() => void runStatus(row, "REVIEWED")}
            >
              Mark reviewed
            </Button>
          ) : null}
          {canApprove && row.status === "REVIEWED" ? (
            <>
              <Button
                size="sm"
                variant="outline"
                className="text-emerald-700 hover:bg-emerald-50"
                loading={busy === row.simulation_id}
                onClick={() => void runStatus(row, "APPROVED")}
              >
                Approve
              </Button>
              <Button
                size="sm"
                variant="ghost"
                className="text-rose-600 hover:bg-rose-50"
                loading={busy === row.simulation_id}
                onClick={() => void runStatus(row, "REJECTED")}
              >
                Reject
              </Button>
            </>
          ) : null}
          {canApprove && row.status === "APPROVED" ? (
            <Button
              size="sm"
              icon={<PlayCircle className="h-3.5 w-3.5" />}
              loading={busy === row.simulation_id}
              onClick={() => setApplyTarget(row)}
            >
              Apply
            </Button>
          ) : null}
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-4">
      <PageHeader
        eyebrow="Intelligence"
        title="What-if simulation"
        description="Simulations are read-only until applied. The backend computes affected operations, alternatives and estimated delays; the frontend only displays them."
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
                onClick={() => setCreateOpen(true)}
              >
                New simulation
              </Button>
            ) : null}
          </>
        }
      />

      <Notice tone="info" title="Simulation changes nothing until applied">
        Creating or reviewing a simulation does not modify operational data. Only
        the Apply action (PORT_MANAGER or ADMIN, on an APPROVED simulation)
        changes records, and the backend reports exactly which steps were applied.
      </Notice>

      <DataTable
        columns={columns}
        rows={simulations ?? []}
        rowKey={(row) => row.simulation_id}
        loading={loading}
        error={error}
        onRetry={refetch}
        emptyTitle="No simulations match the filters"
        emptyDescription="Adjust the filters or create a new scenario."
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
              aria-label="Simulation type"
              value={type}
              onChange={(event) => {
                setType(event.target.value);
                setPage(1);
              }}
              className="sm:w-48"
            >
              <option value="">All types</option>
              {SIMULATION_TYPES.map((value) => (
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
              className="sm:w-40"
            >
              <option value="">All statuses</option>
              {SIMULATION_STATUSES.map((value) => (
                <option key={value} value={value}>
                  {humanize(value)}
                </option>
              ))}
            </Select>
          </div>
        }
      />

      {createOpen ? (
        <SimulationCreateModal
          onClose={() => setCreateOpen(false)}
          onSaved={() => {
            setCreateOpen(false);
            afterChange();
          }}
        />
      ) : null}

      {detailId ? (
        <SimulationDetailModal
          simulationId={detailId}
          version={version}
          onClose={() => setDetailId(null)}
        />
      ) : null}

      <ConfirmDialog
        open={Boolean(applyTarget)}
        title="Apply this simulation?"
        message={
          <>
            Applying simulation #{applyTarget?.simulation_id} will modify
            operational data according to its apply plan. This cannot be undone
            from the UI.
          </>
        }
        confirmLabel="Apply simulation"
        loading={busy !== null}
        onConfirm={() => void handleApply()}
        onClose={() => setApplyTarget(null)}
      />
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Create                                                              */
/* ------------------------------------------------------------------ */

function SimulationCreateModal({
  onClose,
  onSaved,
}: {
  onClose: () => void;
  onSaved: () => void;
}) {
  const toast = useToast();
  const { data: cranes } = usePagedFetch(
    () => listCranes({ page: 1, page_size: 100 }),
    "simulation-create-cranes",
  );
  const { data: vehicles } = usePagedFetch(
    () => listVehicles({ page: 1, page_size: 100 }),
    "simulation-create-vehicles",
  );
  const { data: docks } = usePagedFetch(
    () => listDocks({ page: 1, page_size: 100 }),
    "simulation-create-docks",
  );

  const [type, setType] = useState<SimulationType>("CRANE_FAILURE");
  const [description, setDescription] = useState("");
  const [equipmentId, setEquipmentId] = useState("");
  const [dockId, setDockId] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const needsEquipment =
    type === "CRANE_FAILURE" || type === "VEHICLE_FAILURE";
  const needsDock = type === "DOCK_CLOSURE";

  const equipmentOptions = useMemo(() => {
    if (type === "CRANE_FAILURE") {
      return (cranes ?? []).map((crane) => ({
        id: crane.equipment_id,
        label: `${crane.equipment_name} (${crane.equipment_code})`,
      }));
    }
    if (type === "VEHICLE_FAILURE") {
      return (vehicles ?? []).map((vehicle) => ({
        id: vehicle.equipment_id,
        label: `${vehicle.equipment_name} (${vehicle.vehicle_number})`,
      }));
    }
    return [];
  }, [type, cranes, vehicles]);

  const onSubmit = async (event: FormEvent) => {
    event.preventDefault();
    const next: Record<string, string> = {};
    if (description.trim().length < 5) {
      next.scenario_description = "Scenario description must be at least 5 characters.";
    }
    if (needsEquipment && !equipmentId) {
      next.affected_equipment_id = "Select the affected equipment.";
    }
    if (needsDock && !dockId) {
      next.affected_dock_id = "Select the affected dock.";
    }
    setErrors(next);
    if (Object.keys(next).length > 0) return;

    setSaving(true);
    setFormError(null);
    try {
      await createSimulation({
        simulation_type: type,
        scenario_description: description.trim(),
        affected_equipment_id: needsEquipment ? Number(equipmentId) : null,
        affected_dock_id: needsDock ? Number(dockId) : null,
      });
      toast.success("Simulation created", "The scenario was registered.");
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
      title="Create a what-if simulation"
      description="The backend computes the impact. The frontend only submits the scenario."
      size="lg"
      footer={
        <>
          <Button variant="outline" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button type="submit" form="simulation-create-form" loading={saving}>
            Create simulation
          </Button>
        </>
      }
    >
      <form id="simulation-create-form" className="space-y-4" onSubmit={onSubmit} noValidate>
        {formError ? <Notice tone="danger" title="Could not create simulation">{formError}</Notice> : null}
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Simulation type" htmlFor="simulation_type">
            <Select
              id="simulation_type"
              value={type}
              onChange={(event) => {
                setType(event.target.value as SimulationType);
                setEquipmentId("");
                setDockId("");
              }}
            >
              {SIMULATION_TYPES.map((value) => (
                <option key={value} value={value}>
                  {humanize(value)}
                </option>
              ))}
            </Select>
          </Field>
          {needsEquipment ? (
            <Field
              label="Affected equipment"
              htmlFor="affected_equipment"
              error={errors.affected_equipment_id}
              required
            >
              <Select
                id="affected_equipment"
                value={equipmentId}
                invalid={Boolean(errors.affected_equipment_id)}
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
          ) : null}
          {needsDock ? (
            <Field label="Affected dock" htmlFor="affected_dock" error={errors.affected_dock_id} required>
              <Select
                id="affected_dock"
                value={dockId}
                invalid={Boolean(errors.affected_dock_id)}
                onChange={(event) => setDockId(event.target.value)}
              >
                <option value="">Select a dock…</option>
                {(docks ?? []).map((dock) => (
                  <option key={dock.dock_id} value={dock.dock_id}>
                    {dock.dock_name}
                  </option>
                ))}
              </Select>
            </Field>
          ) : null}
          <Field
            label="Scenario description"
            htmlFor="scenario_description"
            error={errors.scenario_description}
            required
            className="sm:col-span-2"
          >
            <Textarea
              id="scenario_description"
              value={description}
              invalid={Boolean(errors.scenario_description)}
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

function SimulationDetailModal({
  simulationId,
  version,
  onClose,
}: {
  simulationId: number;
  version: number;
  onClose: () => void;
}) {
  const { data: simulation, loading, error } = useFetch<SimulationLog>(
    async () => ({ data: await getSimulation(simulationId), meta: {}, message: "" }),
    `simulation-detail-${simulationId}-${version}`,
  );

  const result = simulation?.simulation_result ?? null;

  return (
    <Modal
      open
      onClose={onClose}
      title={simulation ? `Simulation #${simulation.simulation_id}` : `Simulation #${simulationId}`}
      description={simulation ? humanize(simulation.simulation_type) : "Loading simulation…"}
      size="xl"
      footer={
        <Button variant="outline" onClick={onClose}>
          Close
        </Button>
      }
    >
      {loading && !simulation ? (
        <p className="py-8 text-center text-sm text-slate-500">Loading simulation…</p>
      ) : error ? (
        <Notice tone="danger" title="Could not load simulation">{error}</Notice>
      ) : simulation ? (
        <div className="space-y-5">
          <div className="flex flex-wrap items-center gap-2">
            <StatusBadge value={simulation.status} />
            <StatusBadge value={simulation.simulation_type} label={humanize(simulation.simulation_type)} />
          </div>

          <DetailGrid
            items={[
              { label: "Scenario", value: simulation.scenario_description },
              {
                label: "Affected equipment",
                value: simulation.affected_equipment_id
                  ? `#${simulation.affected_equipment_id}`
                  : "—",
              },
              {
                label: "Affected dock",
                value: simulation.affected_dock_id ? `#${simulation.affected_dock_id}` : "—",
              },
              {
                label: "Estimated delay",
                value: `${simulation.estimated_delay_minutes ?? 0} minutes`,
              },
              { label: "Created by", value: simulation.created_by ?? "—" },
              { label: "Created at", value: formatDateTime(simulation.created_at) },
            ]}
          />

          {simulation.recommended_action ? (
            <Notice tone="info" title="Recommended action">
              {simulation.recommended_action}
            </Notice>
          ) : null}

          {result?.scenario ? (
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
              <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                Scenario snapshot
              </p>
              <p className="mt-1 text-xs text-slate-700">
                {result.scenario.description}
              </p>
            </div>
          ) : null}

          {result ? (
            <>
              <section>
                <p className="mb-2 text-xs font-semibold text-slate-800">
                  Affected operations ({result.affected_operations.length})
                </p>
                {result.affected_operations.length === 0 ? (
                  <p className="rounded-lg border border-dashed border-slate-300 px-3 py-4 text-center text-xs text-slate-500">
                    No operations were reported as affected.
                  </p>
                ) : (
                  <div className="overflow-x-auto rounded-lg border border-slate-200">
                    <table className="min-w-full text-left text-xs">
                      <thead className="bg-slate-50 text-[10px] uppercase tracking-wider text-slate-500">
                        <tr>
                          <th className="px-3 py-2">Operation</th>
                          <th className="px-3 py-2">Ship</th>
                          <th className="px-3 py-2">Type</th>
                          <th className="px-3 py-2">Status</th>
                          <th className="px-3 py-2">Scheduled window</th>
                          <th className="px-3 py-2">Assignment</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {result.affected_operations.map((operation: SimulationOperationRef) => (
                          <tr key={operation.operation_id}>
                            <td className="px-3 py-2 font-semibold text-slate-700">
                              #{operation.operation_id}
                            </td>
                            <td className="px-3 py-2 text-slate-600">
                              {operation.ship_id ? `#${operation.ship_id}` : "—"}
                            </td>
                            <td className="px-3 py-2 text-slate-600">
                              {operation.operation_type
                                ? humanize(operation.operation_type)
                                : "—"}
                            </td>
                            <td className="px-3 py-2">
                              {operation.status ? (
                                <StatusBadge value={operation.status} />
                              ) : (
                                "—"
                              )}
                            </td>
                            <td className="px-3 py-2 text-slate-600">
                              {formatDateTime(operation.scheduled_start)} →{" "}
                              {formatDateTime(operation.scheduled_end)}
                            </td>
                            <td className="px-3 py-2 text-slate-600">
                              {operation.assignment_id ? `#${operation.assignment_id}` : "—"}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </section>

              <section>
                <p className="mb-2 text-xs font-semibold text-slate-800">
                  Alternative resources ({result.alternative_resources.length})
                </p>
                {result.alternative_resources.length === 0 ? (
                  <p className="rounded-lg border border-dashed border-slate-300 px-3 py-4 text-center text-xs text-slate-500">
                    No alternative resources were suggested.
                  </p>
                ) : (
                  <div className="grid gap-2 sm:grid-cols-2">
                    {result.alternative_resources.map((resource: SimulationAlternativeResource, index: number) => (
                      <div
                        key={index}
                        className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2"
                      >
                        <p className="text-xs font-semibold text-slate-800">
                          {resource.equipment_name ??
                            resource.dock_name ??
                            "Alternative resource"}
                        </p>
                        <p className="mt-0.5 text-[11px] text-slate-500">
                          {resource.equipment_code ? `${resource.equipment_code} · ` : ""}
                          {resource.health_score !== undefined
                            ? `health ${resource.health_score}%`
                            : ""}
                          {resource.lifting_capacity_tonnes !== undefined
                            ? ` · ${formatNumber(resource.lifting_capacity_tonnes, 0)} t`
                            : ""}
                          {resource.load_capacity_tonnes !== undefined
                            ? ` · ${formatNumber(resource.load_capacity_tonnes, 0)} t`
                            : ""}
                          {resource.fuel_level_percent !== undefined
                            ? ` · fuel ${formatNumber(resource.fuel_level_percent, 0)}%`
                            : ""}
                          {resource.max_ship_length_m !== undefined
                            ? ` · max ${resource.max_ship_length_m} m`
                            : ""}
                        </p>
                      </div>
                    ))}
                  </div>
                )}
              </section>

              {result.affected_dispatches.length > 0 ? (
                <section>
                  <p className="mb-2 text-xs font-semibold text-slate-800">
                    Affected dispatches ({result.affected_dispatches.length})
                  </p>
                  <ul className="divide-y divide-slate-100 rounded-lg border border-slate-200">
                    {result.affected_dispatches.map((dispatch: { dispatch_id: number; destination: string; status: string; expected_delivery: string | null }) => (
                      <li key={dispatch.dispatch_id} className="px-3 py-2">
                        <p className="text-xs font-semibold text-slate-700">
                          Dispatch #{dispatch.dispatch_id} · {dispatch.destination}
                        </p>
                        <p className="text-[11px] text-slate-500">
                          {humanize(dispatch.status)} · expected{" "}
                          {formatDateTime(dispatch.expected_delivery)}
                        </p>
                      </li>
                    ))}
                  </ul>
                </section>
              ) : null}

              <section>
                <p className="mb-2 text-xs font-semibold text-slate-800">
                  Apply plan ({result.apply_plan.length} step
                  {result.apply_plan.length === 1 ? "" : "s"})
                </p>
                {result.apply_plan.length === 0 ? (
                  <p className="rounded-lg border border-dashed border-slate-300 px-3 py-4 text-center text-xs text-slate-500">
                    No apply steps were returned.
                  </p>
                ) : (
                  <ol className="space-y-2">
                    {result.apply_plan.map((step: SimulationApplyStep, index: number) => (
                      <li
                        key={index}
                        className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2"
                      >
                        <p className="text-xs font-semibold text-slate-800">
                          {index + 1}. {humanize(step.action)}
                        </p>
                        <p className="mt-0.5 text-[11px] text-slate-500">
                          {step.from_equipment_id ? `From equipment #${step.from_equipment_id} ` : ""}
                          {step.to_equipment_id ? `→ equipment #${step.to_equipment_id} ` : ""}
                          {step.operation_ids?.length
                            ? `· operations ${step.operation_ids.join(", ")} `
                            : ""}
                          {step.dock_id ? `· dock #${step.dock_id} ` : ""}
                          {step.alternative_dock_id
                            ? `→ dock #${step.alternative_dock_id} `
                            : ""}
                          {step.equipment_id ? `· equipment #${step.equipment_id}` : ""}
                        </p>
                      </li>
                    ))}
                  </ol>
                )}
              </section>

              {result.conditions_snapshot ? (
                <p className="text-[11px] text-slate-400">
                  Snapshot: {result.conditions_snapshot.ships} ships,{" "}
                  {result.conditions_snapshot.operations} operations,{" "}
                  {result.conditions_snapshot.assignments} assignments ·{" "}
                  {formatDateTime(result.conditions_snapshot.generated_at)} ·{" "}
                  {result.conditions_snapshot.note}
                </p>
              ) : null}
            </>
          ) : null}
        </div>
      ) : null}
    </Modal>
  );
}

function EyeIcon() {
  return <Eye className="h-4 w-4" />;
}
