import { useMemo, useState, type FormEvent } from "react";
import {
  ChevronDown,
  ChevronRight,
  PlayCircle,
} from "lucide-react";
import {
  approveWorkflow,
  getWorkflowPlan,
} from "@/api/recommendations";
import { listShips } from "@/api/ships";
import {
  Button,
  Field,
  Modal,
  Notice,
  PageHeader,
  Select,
  StatusBadge,
  Textarea,
} from "@/components/ui";
import { usePermissions } from "@/hooks/usePermissions";
import { usePagedFetch } from "@/hooks/useFetch";
import { useLiveRevision } from "@/hooks/useLiveRevision";
import { useToast } from "@/hooks/useToast";
import { errorMessage } from "@/utils/errors";
import { humanize } from "@/utils/format";
import type {
  RecommendationResource,
  RecommendationStep,
  Ship,
  WorkflowApproveResult,
  WorkflowPlan,
  WorkflowSteps,
} from "@/types";

const STEP_LABELS: Record<keyof WorkflowSteps, string> = {
  dock: "Dock allocation",
  crane: "Crane assignment",
  vehicle: "Vehicle allocation",
  driver: "Driver assignment",
  warehouse: "Warehouse storage",
  dispatch: "Road dispatch plan",
};

const STEP_ORDER: Array<keyof WorkflowSteps> = [
  "dock",
  "crane",
  "vehicle",
  "driver",
  "warehouse",
  "dispatch",
];

export default function RecommendationsPage() {
  const { canApprove } = usePermissions();
  const toast = useToast();
  const revision = useLiveRevision();

  const [shipId, setShipId] = useState("");
  const [plan, setPlan] = useState<WorkflowPlan | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  const [approveOpen, setApproveOpen] = useState(false);
  const [applying, setApplying] = useState(false);
  const [result, setResult] = useState<WorkflowApproveResult | null>(null);

  const { data: ships } = usePagedFetch(
    () => listShips({ page: 1, page_size: 100 }),
    `recommendations-ships-${revision}`,
  );

  const loadPlan = async (id: number) => {
    setLoading(true);
    setError(null);
    setResult(null);
    try {
      const data = await getWorkflowPlan(id);
      setPlan(data);
    } catch (err) {
      setError(errorMessage(err));
      setPlan(null);
    } finally {
      setLoading(false);
    }
  };

  const onSelectShip = (value: string) => {
    setShipId(value);
    setPlan(null);
    setResult(null);
    if (value) void loadPlan(Number(value));
  };

  const toggle = (step: string) =>
    setExpanded((prev) => ({ ...prev, [step]: !prev[step] }));

  const recommendedIds = useMemo<{
    dock_id: number | null;
    operation_id: number | null;
    crane_equipment_id: number | null;
    vehicle_equipment_id: number | null;
    driver_id: number | null;
    warehouse_id: number | null;
  }>(() => {
    if (!plan) {
      return {
        dock_id: null,
        operation_id: null,
        crane_equipment_id: null,
        vehicle_equipment_id: null,
        driver_id: null,
        warehouse_id: null,
      };
    }
    return {
      dock_id: plan.steps.dock.recommended?.dock_id ?? null,
      operation_id: plan.operation?.operation_id ?? null,
      crane_equipment_id: plan.steps.crane.recommended?.equipment_id ?? null,
      vehicle_equipment_id: plan.steps.vehicle.recommended?.equipment_id ?? null,
      driver_id: plan.steps.driver.recommended?.driver_id ?? null,
      warehouse_id: plan.steps.warehouse.recommended?.warehouse_id ?? null,
    };
  }, [plan]);

  const handleApprove = async (payload: {
    create_berth: boolean;
    create_assignments: boolean;
    assign_warehouse: boolean;
    create_dispatch: boolean;
    remarks: string | null;
  }) => {
    if (!plan) return;
    setApplying(true);
    try {
      const response = await approveWorkflow(plan.ship_id, {
        dock_id: recommendedIds.dock_id,
        operation_id: recommendedIds.operation_id,
        crane_equipment_id: recommendedIds.crane_equipment_id,
        vehicle_equipment_id: recommendedIds.vehicle_equipment_id,
        driver_id: recommendedIds.driver_id,
        warehouse_id: recommendedIds.warehouse_id,
        ...payload,
      });
      setResult(response);
      toast.success("Workflow applied", "The recommended plan was applied to operational data.");
      setApproveOpen(false);
      await loadPlan(plan.ship_id);
    } catch (err) {
      toast.error("Approval rejected", errorMessage(err));
    } finally {
      setApplying(false);
    }
  };

  return (
    <div className="space-y-4">
      <PageHeader
        eyebrow="Intelligence"
        title="Recommendations"
        description="Ranked resource recommendations and an end-to-end workflow plan. Nothing is changed until a manager explicitly approves and applies it."
        actions={
          <Select
            aria-label="Ship"
            value={shipId}
            onChange={(event) => onSelectShip(event.target.value)}
            className="w-72"
          >
            <option value="">Select a ship to plan…</option>
            {(ships ?? []).map((ship: Ship) => (
              <option key={ship.ship_id} value={ship.ship_id}>
                {ship.ship_name} · {humanize(ship.status)} · {ship.priority}
              </option>
            ))}
          </Select>
        }
      />

      <Notice tone="warning" title="Recommendation only">
        This page never changes operational data by itself. Review the ranked
        alternatives, then a PORT_MANAGER or ADMIN can approve and apply the plan.
        Until then, everything below is advisory.
      </Notice>

      {loading ? (
        <div className="py-10 text-center text-sm text-slate-500">Loading workflow plan…</div>
      ) : error ? (
        <Notice tone="danger" title="Could not load plan">{error}</Notice>
      ) : !plan ? (
        <div className="rounded-xl border border-dashed border-slate-300 bg-white px-6 py-12 text-center text-sm text-slate-500">
          Select a ship above to generate the end-to-end workflow recommendation.
        </div>
      ) : (
        <div className="space-y-4">
          <CardSummary plan={plan} />

          <div className="space-y-3">
            {STEP_ORDER.map((key, index) => (
              <StepCard
                key={key}
                label={STEP_LABELS[key]}
                step={plan.steps[key]}
                expanded={Boolean(expanded[key])}
                onToggle={() => toggle(key)}
                index={index}
              />
            ))}
          </div>

          <Notice tone="info" title="Workflow summary">
            {plan.summary.recommended_steps} of {plan.summary.total_steps} steps have
            an available recommendation. Plan is{" "}
            {plan.summary.consistent_plan ? "consistent" : "inconsistent"}.
            {plan.note ? ` ${plan.note}` : ""}
          </Notice>

          {result ? (
            <Notice tone="success" title="Workflow applied">
              Applied by user #{result.approved_by}.{" "}
              {result.applied.length} action(s) recorded.{" "}
              {result.remarks ? `Remarks: ${result.remarks}` : ""}
            </Notice>
          ) : null}

          {canApprove ? (
            <div className="flex justify-end">
              <Button
                icon={<PlayCircle className="h-4 w-4" />}
                onClick={() => setApproveOpen(true)}
              >
                Approve and apply plan
              </Button>
            </div>
          ) : (
            <Notice tone="info" title="Read-only">
              Approving and applying a plan requires PORT_MANAGER or ADMIN rights.
            </Notice>
          )}
        </div>
      )}

      {approveOpen && plan ? (
        <ApproveModal
          recommendedIds={recommendedIds}
          applying={applying}
          onClose={() => setApproveOpen(false)}
          onSubmit={handleApprove}
        />
      ) : null}
    </div>
  );
}

/* Card is imported at the top */
function CardSummary({ plan }: { plan: WorkflowPlan }) {
  return (
    <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-card">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-accent-700">
            Workflow plan
          </p>
          <h2 className="mt-1 text-lg font-semibold text-slate-900">
            {plan.ship.ship_name}
          </h2>
          <p className="mt-0.5 text-xs text-slate-500">
            IMO {plan.ship.imo_number} · {humanize(plan.ship.ship_type)} ·{" "}
            {humanize(plan.ship.status)} · {humanize(plan.ship.priority)} priority
          </p>
          {plan.operation ? (
            <p className="mt-1 text-[11px] text-slate-500">
              Operation #{plan.operation.operation_id} ·{" "}
              {humanize(plan.operation.operation_type)} ·{" "}
              {humanize(plan.operation.status)}
            </p>
          ) : null}
        </div>
        <div className="grid grid-cols-2 gap-2 text-center">
          <div className="rounded-lg bg-slate-50 px-3 py-2">
            <p className="text-lg font-semibold text-slate-900">
              {plan.summary.recommended_steps}
            </p>
            <p className="text-[10px] uppercase tracking-wide text-slate-500">
              Recommended
            </p>
          </div>
          <div className="rounded-lg bg-slate-50 px-3 py-2">
            <p className="text-lg font-semibold text-slate-900">
              {plan.summary.total_steps}
            </p>
            <p className="text-[10px] uppercase tracking-wide text-slate-500">
              Total steps
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}

function StepCard({
  label,
  step,
  expanded,
  onToggle,
  index,
}: {
  label: string;
  step: RecommendationStep;
  expanded: boolean;
  onToggle: () => void;
  index: number;
}) {
  const recommended = step.recommended;
  return (
    <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-card">
      <button
        type="button"
        onClick={onToggle}
        className="flex w-full items-center gap-3 px-4 py-3 text-left transition hover:bg-slate-50"
      >
        <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-accent-50 text-xs font-bold text-accent-700">
          {index + 1}
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold text-slate-900">{label}</p>
          <p className="mt-0.5 text-[11px] text-slate-500">
            {recommended
              ? `${resourceLabel(recommended)} · score ${step.allocation_score}`
              : "No recommendation available"}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <StatusBadge
            value={step.availability ? "AVAILABLE" : "OUT_OF_SERVICE"}
            label={step.availability ? "Available" : "Not available"}
          />
          {expanded ? (
            <ChevronDown className="h-4 w-4 text-slate-400" />
          ) : (
            <ChevronRight className="h-4 w-4 text-slate-400" />
          )}
        </div>
      </button>

      {expanded ? (
        <div className="border-t border-slate-200 px-4 py-4 space-y-4">
          <p className="text-xs leading-relaxed text-slate-600">{step.reason}</p>

          <div className="grid gap-3 sm:grid-cols-2">
            <div className="rounded-lg bg-slate-50 px-3 py-2">
              <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                Allocation score
              </p>
              <p className="mt-0.5 text-sm font-semibold text-slate-800">
                {step.allocation_score}
              </p>
            </div>
            <div className="rounded-lg bg-slate-50 px-3 py-2">
              <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                Estimated impact
              </p>
              <p className="mt-0.5 text-xs text-slate-700">
                {step.estimated_operational_impact}
              </p>
            </div>
          </div>

          {step.potential_conflicts.length > 0 ? (
            <Notice tone="warning" title="Potential conflicts">
              <ul className="list-disc pl-4">
                {step.potential_conflicts.map((conflict, index) => (
                  <li key={index}>{conflict}</li>
                ))}
              </ul>
            </Notice>
          ) : null}

          {step.alternatives.length > 0 ? (
            <div>
              <p className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                Ranked alternatives
              </p>
              <div className="overflow-x-auto rounded-lg border border-slate-200">
                <table className="min-w-full text-left text-xs">
                  <thead className="bg-slate-50 text-[10px] uppercase tracking-wider text-slate-500">
                    <tr>
                      <th className="px-3 py-2">Resource</th>
                      <th className="px-3 py-2">Score</th>
                      <th className="px-3 py-2">Available</th>
                      <th className="px-3 py-2">Reason</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {step.alternatives.map((alternative, index) => (
                      <tr key={index}>
                        <td className="px-3 py-2 font-medium text-slate-700">
                          {resourceLabel(alternative.resource)}
                        </td>
                        <td className="px-3 py-2 tabular-nums text-slate-600">
                          {alternative.allocation_score}
                        </td>
                        <td className="px-3 py-2">
                          <StatusBadge
                            value={alternative.available ? "AVAILABLE" : "OUT_OF_SERVICE"}
                            label={alternative.available ? "Yes" : "No"}
                          />
                        </td>
                        <td className="px-3 py-2 text-slate-600">
                          {alternative.reason}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          ) : null}

          {step.dispatch_plan && step.dispatch_plan.length > 0 ? (
            <div>
              <p className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                Dispatch plan (road transport)
              </p>
              <div className="space-y-2">
                {step.dispatch_plan.map((item, index) => (
                  <div
                    key={index}
                    className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2"
                  >
                    <p className="text-xs font-semibold text-slate-800">
                      {item.vehicle.vehicle_number} · {item.driver.driver_name} ·{" "}
                      {item.total_weight_tonnes} t
                    </p>
                    <p className="mt-0.5 text-[11px] text-slate-500">
                      {item.containers.length} container(s) → {item.destination}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

function resourceLabel(resource: RecommendationResource): string {
  return (
    resource.dock_name ??
    resource.equipment_name ??
    resource.driver_name ??
    resource.warehouse_name ??
    (resource.vehicle_number ? `Vehicle ${resource.vehicle_number}` : "—")
  );
}

/* ------------------------------------------------------------------ */
/* Approve modal                                                       */
/* ------------------------------------------------------------------ */

function ApproveModal({
  recommendedIds,
  applying,
  onClose,
  onSubmit,
}: {
  recommendedIds: {
    dock_id: number | null;
    operation_id: number | null;
    crane_equipment_id: number | null;
    vehicle_equipment_id: number | null;
    driver_id: number | null;
    warehouse_id: number | null;
  };
  applying: boolean;
  onClose: () => void;
  onSubmit: (payload: {
    create_berth: boolean;
    create_assignments: boolean;
    assign_warehouse: boolean;
    create_dispatch: boolean;
    remarks: string | null;
  }) => void;
}) {
  const [createBerth, setCreateBerth] = useState(true);
  const [createAssignments, setCreateAssignments] = useState(true);
  const [assignWarehouse, setAssignWarehouse] = useState(true);
  const [createDispatch, setCreateDispatch] = useState(true);
  const [remarks, setRemarks] = useState("");

  const onSubmitForm = (event: FormEvent) => {
    event.preventDefault();
    onSubmit({
      create_berth: createBerth,
      create_assignments: createAssignments,
      assign_warehouse: assignWarehouse,
      create_dispatch: createDispatch,
      remarks: remarks.trim() || null,
    });
  };

  return (
    <Modal
      open
      onClose={onClose}
      title="Approve and apply the recommended plan?"
      description="This is the only action that changes operational data. Confirm each step below."
      size="lg"
      footer={
        <>
          <Button variant="outline" onClick={onClose} disabled={applying}>
            Cancel
          </Button>
          <Button type="submit" form="approve-form" loading={applying}>
            Approve and apply
          </Button>
        </>
      }
    >
      <form id="approve-form" className="space-y-4" onSubmit={onSubmitForm} noValidate>
        <Notice tone="warning" title="Confirmation required">
          Applying will create berth assignments, resource assignments, warehouse
          assignments and dispatches based on the recommended resources. The backend
          validates every step and reports conflicts.
        </Notice>

        <div className="space-y-2 rounded-xl border border-slate-200 bg-slate-50 p-3">
          {[
            ["create_berth", "Create berth assignment", createBerth, setCreateBerth],
            ["create_assignments", "Create resource assignments", createAssignments, setCreateAssignments],
            ["assign_warehouse", "Assign containers to warehouse", assignWarehouse, setAssignWarehouse],
            ["create_dispatch", "Create road dispatch", createDispatch, setCreateDispatch],
          ].map(([key, label, value, setter]) => (
            <label key={key as string} className="flex items-center gap-2 text-sm text-slate-700">
              <input
                type="checkbox"
                checked={value as boolean}
                onChange={(event) => (setter as (value: boolean) => void)(event.target.checked)}
              />
              {label as string}
            </label>
          ))}
        </div>

        <Field label="Remarks (optional)" htmlFor="approve_remarks">
          <Textarea
            id="approve_remarks"
            value={remarks}
            onChange={(event) => setRemarks(event.target.value)}
          />
        </Field>

        <div className="rounded-lg border border-slate-200 px-3 py-2 text-[11px] text-slate-500">
          <p className="font-semibold text-slate-700">Recommended resources to be applied</p>
          <p className="mt-1">
            Dock #{recommendedIds.dock_id ?? "—"} · Crane #{recommendedIds.crane_equipment_id ?? "—"} ·
            Vehicle #{recommendedIds.vehicle_equipment_id ?? "—"} · Driver #{recommendedIds.driver_id ?? "—"} ·
            Warehouse #{recommendedIds.warehouse_id ?? "—"} · Operation #{recommendedIds.operation_id ?? "—"}
          </p>
        </div>
      </form>
    </Modal>
  );
}

/* Card import hoisted above is fine */
