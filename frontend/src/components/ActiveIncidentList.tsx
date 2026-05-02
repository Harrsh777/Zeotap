import { AlertTriangle, ChevronRight, Layers, Radio } from "lucide-react";
import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { postSignal, type IncidentSummary } from "../lib/api";
import { severityRank } from "../lib/severity";

type ActiveSortKey = "severity" | "time" | "incident";

function sortActiveIncidents(list: IncidentSummary[], sort: ActiveSortKey): IncidentSummary[] {
  const copy = [...list];
  if (sort === "severity") {
    copy.sort((a, b) => {
      const d = severityRank(a.severity) - severityRank(b.severity);
      return d !== 0 ? d : a.id.localeCompare(b.id);
    });
  } else if (sort === "time") {
    copy.sort((a, b) => {
      const d = new Date(b.startTime).getTime() - new Date(a.startTime).getTime();
      return d !== 0 ? d : a.id.localeCompare(b.id);
    });
  } else {
    copy.sort((a, b) => a.id.localeCompare(b.id));
  }
  return copy;
}

type Props = {
  incidents: IncidentSummary[];
};

const severityStyles: Record<string, string> = {
  P0: "bg-rose-50 text-rose-900 border-rose-200",
  P1: "bg-amber-50 text-amber-900 border-amber-200",
  P2: "bg-teal-50 text-teal-900 border-teal-200",
  P3: "bg-slate-100 text-slate-700 border-slate-200",
};

export function ActiveIncidentList({ incidents }: Props) {
  const [demoBusy, setDemoBusy] = useState(false);
  const [demoError, setDemoError] = useState<string | null>(null);
  const [sortBy, setSortBy] = useState<ActiveSortKey>("severity");
  const sorted = useMemo(() => sortActiveIncidents(incidents, sortBy), [incidents, sortBy]);

  if (incidents.length === 0) {
    const sendDemo = async () => {
      setDemoError(null);
      setDemoBusy(true);
      try {
        await postSignal({
          componentId: "DEMO_CACHE_NODE",
          severity: "P2",
          message: "Demo signal from dashboard — latency spike on cache tier",
        });
      } catch (e) {
        setDemoError(e instanceof Error ? e.message : "Request failed");
      } finally {
        setDemoBusy(false);
      }
    };

    return (
      <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center shadow-card">
        <p className="text-slate-600">
          No active incidents yet. Ingest opens an incident (debounced per component). Use{" "}
          <code className="rounded bg-slate-100 px-1.5 py-0.5 text-sm text-slate-800">POST /api/signal</code> or try
          below.
        </p>
        {demoError ? <p className="mt-4 text-sm text-rose-700">{demoError}</p> : null}
        <button
          type="button"
          onClick={() => void sendDemo()}
          disabled={demoBusy}
          className="mt-6 inline-flex items-center gap-2 rounded-xl border border-accent/25 bg-accent-soft px-5 py-2.5 text-sm font-medium text-accent-muted shadow-sm transition hover:border-accent/40 hover:bg-teal-100 disabled:opacity-50"
        >
          <Radio className="h-4 w-4" aria-hidden />
          {demoBusy ? "Sending…" : "Send test signal"}
        </button>
        <p className="mt-4 text-xs text-slate-500">
          The list polls every 5s — your incident should appear shortly after accept (202).
        </p>
      </div>
    );
  }

  return (
    <section className="space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <h2 className="font-display text-lg font-semibold text-slate-900">Active incidents</h2>
        <div className="flex flex-wrap items-center gap-3">
          <label className="flex items-center gap-2 text-xs font-medium text-slate-600">
            Sort by
            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as ActiveSortKey)}
              className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm font-normal text-slate-900 shadow-sm focus:border-sky-500 focus:outline-none focus:ring-1 focus:ring-sky-500"
            >
              <option value="severity">Severity</option>
              <option value="time">Time (newest first)</option>
              <option value="incident">Incident ID</option>
            </select>
          </label>
          <span className="text-xs text-slate-500">Redis-backed list</span>
        </div>
      </div>
      <ul className="space-y-3">
        {sorted.map((inc) => (
          <li key={inc.id}>
            <Link
              to={`/incidents/${inc.id}`}
              className="group flex w-full items-start gap-4 rounded-2xl border border-slate-200/90 bg-white p-4 text-left shadow-card transition hover:border-accent/35 hover:shadow-md"
            >
              <span
                className={`mt-0.5 inline-flex items-center rounded-md border px-2 py-0.5 text-xs font-semibold ${severityStyles[inc.severity] ?? severityStyles.P3}`}
              >
                {inc.severity}
              </span>
              <div className="min-w-0 flex-1 space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-medium text-slate-900">{inc.componentId}</span>
                  <span className="rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 text-xs text-slate-600">
                    {inc.status}
                  </span>
                </div>
                <p className="text-sm text-slate-600">
                  Opened {new Date(inc.startTime).toLocaleString()} · rank {severityRank(inc.severity) + 1}
                </p>
                <div className="flex flex-wrap items-center gap-3 pt-1 text-xs text-slate-500">
                  <span className="inline-flex items-center gap-1">
                    <Layers className="h-3.5 w-3.5" aria-hidden />
                    {inc.id.slice(0, 8)}…
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <AlertTriangle className="h-3.5 w-3.5" aria-hidden />
                    live
                  </span>
                </div>
              </div>
              <ChevronRight
                className="h-5 w-5 shrink-0 text-slate-400 transition group-hover:text-accent"
                aria-hidden
              />
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
