import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import type { TimeseriesPoint } from "../lib/api";

type Props = {
  points: TimeseriesPoint[];
  range: "1h" | "24h";
  loading: boolean;
  error: string | null;
};

function formatTick(iso: string, range: "1h" | "24h"): string {
  const d = new Date(iso);
  if (range === "1h") {
    return d.toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" });
  }
  return d.toLocaleString(undefined, { month: "short", day: "numeric", hour: "2-digit" });
}

export function SignalTimeseriesChart({ points, range, loading, error }: Props) {
  if (error) {
    return (
      <p className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">{error}</p>
    );
  }

  if (loading && points.length === 0) {
    return <p className="text-sm text-slate-500">Loading signal volume…</p>;
  }

  if (points.length === 0) {
    return <p className="text-sm text-slate-500">No data in this window yet.</p>;
  }

  const data = points.map((p) => ({
    ...p,
    label: formatTick(p.timestamp, range),
  }));

  return (
    <div className="h-72 w-full">
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={data} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
          <CartesianGrid strokeDasharray="3 3" className="stroke-slate-200" />
          <XAxis dataKey="label" tick={{ fontSize: 11 }} className="text-slate-500" interval="preserveStartEnd" />
          <YAxis allowDecimals={false} tick={{ fontSize: 11 }} className="text-slate-500" width={36} />
          <Tooltip
            contentStyle={{ borderRadius: "8px", border: "1px solid #e2e8f0", fontSize: "12px" }}
            labelFormatter={(_, payload) => {
              const ts = payload?.[0]?.payload?.timestamp as string | undefined;
              return ts ? new Date(ts).toLocaleString() : "";
            }}
          />
          <Line type="monotone" dataKey="count" stroke="#0ea5e9" strokeWidth={2} dot={false} name="Signals" />
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}
