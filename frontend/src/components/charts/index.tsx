/* eslint-disable react-refresh/only-export-components */
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { CHART_COLORS, STATUS_CHART_COLORS } from "@/config/constants";
import { humanize } from "@/utils/format";
import type { CraneUtilizationItem, WarehouseUtilizationItem } from "@/types";

const TOOLTIP_STYLE = {
  borderRadius: 10,
  border: "1px solid #e2e8f0",
  boxShadow: "0 12px 32px -18px rgba(2,6,23,0.45)",
  fontSize: 12,
};

export interface ChartDatum {
  name: string;
  label: string;
  value: number;
  color: string;
}

export function toChartData(
  record: Record<string, number> | undefined,
  palette: string[] = CHART_COLORS,
): ChartDatum[] {
  if (!record) return [];
  return Object.entries(record)
    .filter(([, value]) => value > 0)
    .map(([name, value], index) => ({
      name,
      label: humanize(name),
      value,
      color: STATUS_CHART_COLORS[name] ?? palette[index % palette.length],
    }));
}

export function StatusBarChart({
  data,
  height = 240,
  colorByStatus = true,
}: {
  data: ChartDatum[];
  height?: number;
  colorByStatus?: boolean;
}) {
  if (data.length === 0) {
    return (
      <div
        className="flex items-center justify-center text-xs text-slate-400"
        style={{ height }}
      >
        No data returned by the backend.
      </div>
    );
  }
  return (
    <ResponsiveContainer width="100%" height={height}>
      <BarChart data={data} margin={{ top: 8, right: 8, left: -18, bottom: 0 }}>
        <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
        <XAxis
          dataKey="label"
          tick={{ fontSize: 11, fill: "#64748b" }}
          tickLine={false}
          axisLine={{ stroke: "#e2e8f0" }}
          interval={0}
          angle={data.length > 5 ? -18 : 0}
          textAnchor={data.length > 5 ? "end" : "middle"}
          height={data.length > 5 ? 52 : 30}
        />
        <YAxis
          allowDecimals={false}
          tick={{ fontSize: 11, fill: "#94a3b8" }}
          tickLine={false}
          axisLine={false}
        />
        <Tooltip contentStyle={TOOLTIP_STYLE} cursor={{ fill: "#f1f5f9" }} />
        <Bar dataKey="value" name="Count" radius={[5, 5, 0, 0]} maxBarSize={44}>
          {data.map((entry) => (
            <Cell
              key={entry.name}
              fill={colorByStatus ? entry.color : CHART_COLORS[0]}
            />
          ))}
        </Bar>
      </BarChart>
    </ResponsiveContainer>
  );
}

export function StatusDonutChart({
  data,
  height = 240,
  totalLabel = "Total",
}: {
  data: ChartDatum[];
  height?: number;
  totalLabel?: string;
}) {
  const total = data.reduce((sum, item) => sum + item.value, 0);
  if (data.length === 0) {
    return (
      <div
        className="flex items-center justify-center text-xs text-slate-400"
        style={{ height }}
      >
        No data returned by the backend.
      </div>
    );
  }
  return (
    <div className="relative" style={{ height }}>
      <ResponsiveContainer width="100%" height="100%">
        <PieChart>
          <Pie
            data={data}
            dataKey="value"
            nameKey="label"
            innerRadius="58%"
            outerRadius="82%"
            paddingAngle={2}
            stroke="#ffffff"
            strokeWidth={2}
          >
            {data.map((entry) => (
              <Cell key={entry.name} fill={entry.color} />
            ))}
          </Pie>
          <Tooltip contentStyle={TOOLTIP_STYLE} />
          <Legend
            verticalAlign="bottom"
            height={28}
            iconType="circle"
            iconSize={8}
            formatter={(value: string) => (
              <span className="text-[11px] text-slate-600">{value}</span>
            )}
          />
        </PieChart>
      </ResponsiveContainer>
      <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center pb-7">
        <span className="text-2xl font-semibold text-slate-900">{total}</span>
        <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
          {totalLabel}
        </span>
      </div>
    </div>
  );
}

export function WarehouseUtilizationChart({
  data,
  height = 260,
}: {
  data: WarehouseUtilizationItem[];
  height?: number;
}) {
  if (data.length === 0) {
    return (
      <div
        className="flex items-center justify-center text-xs text-slate-400"
        style={{ height }}
      >
        No warehouses returned by the backend.
      </div>
    );
  }
  return (
    <ResponsiveContainer width="100%" height={height}>
      <BarChart
        data={data}
        layout="vertical"
        margin={{ top: 4, right: 28, left: 8, bottom: 4 }}
        barCategoryGap={10}
      >
        <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" horizontal={false} />
        <XAxis
          type="number"
          domain={[0, 100]}
          unit="%"
          tick={{ fontSize: 11, fill: "#94a3b8" }}
          tickLine={false}
          axisLine={false}
        />
        <YAxis
          type="category"
          dataKey="warehouse_name"
          width={96}
          tick={{ fontSize: 11, fill: "#475569" }}
          tickLine={false}
          axisLine={false}
        />
        <Tooltip
          contentStyle={TOOLTIP_STYLE}
          formatter={(value) => [`${value}%`, "Utilisation"]}
        />
        <Bar
          dataKey="utilization_percent"
          name="Utilisation"
          radius={[0, 5, 5, 0]}
          maxBarSize={18}
        >
          {data.map((item) => (
            <Cell
              key={item.warehouse_id}
              fill={
                item.utilization_percent >= 90
                  ? "#ef4444"
                  : item.utilization_percent >= 70
                    ? "#f59e0b"
                    : "#06b6d4"
              }
            />
          ))}
        </Bar>
      </BarChart>
    </ResponsiveContainer>
  );
}

export function CraneUtilizationChart({
  data,
  height = 260,
}: {
  data: CraneUtilizationItem[];
  height?: number;
}) {
  if (data.length === 0) {
    return (
      <div
        className="flex items-center justify-center text-xs text-slate-400"
        style={{ height }}
      >
        No crane utilisation returned by the backend.
      </div>
    );
  }
  return (
    <ResponsiveContainer width="100%" height={height}>
      <BarChart data={data} margin={{ top: 8, right: 8, left: -18, bottom: 0 }}>
        <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
        <XAxis
          dataKey="equipment_code"
          tick={{ fontSize: 11, fill: "#64748b" }}
          tickLine={false}
          axisLine={{ stroke: "#e2e8f0" }}
        />
        <YAxis
          domain={[0, 100]}
          unit="%"
          tick={{ fontSize: 11, fill: "#94a3b8" }}
          tickLine={false}
          axisLine={false}
        />
        <Tooltip
          contentStyle={TOOLTIP_STYLE}
          formatter={(value) => [`${value}%`, "Utilisation"]}
        />
        <Bar dataKey="utilization_percent" name="Utilisation" radius={[5, 5, 0, 0]} maxBarSize={38}>
          {data.map((item) => (
            <Cell
              key={item.equipment_id}
              fill={item.utilization_percent >= 75 ? "#10b981" : "#0ea5e9"}
            />
          ))}
        </Bar>
      </BarChart>
    </ResponsiveContainer>
  );
}
