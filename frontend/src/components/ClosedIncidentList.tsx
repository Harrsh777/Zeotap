import { Archive, ChevronRight, Layers } from "lucide-react";
import { Link } from "react-router-dom";
import type { ClosedIncidentSummary } from "../lib/api";

type Props = {
  incidents: ClosedIncidentSummary[];
};

const severityStyles: Record<string, string> = {
  P0: "bg-rose-50 text-rose-900 border-rose-200",
  P1: "bg-amber-50 text-amber-900 border-amber-200",
  P2: "bg-teal-50 text-teal-900 border-teal-200",
  P3: "bg-slate-100 text-slate-700 border-slate-200",
};

export function ClosedIncidentList({ incidents }: Props) {
  return (
    <section className="space-y-4">
      <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
        <h2 className="font-display text-lg font-semibold text-slate-900">Recently closed</h2>
        <span className="text-xs text-slate-500">PostgreSQL · newest first · up to 50</span>
      </div>

      {incidents.length === 0 ? (
        <div className="rounded-2xl border border-slate-200 bg-slate-50/80 px-4 py-6 text-center text-sm text-slate-600">
          No closed incidents yet. When an incident moves through workflow to{" "}
          <span className="font-medium text-slate-800">Closed</span>, it appears here.
        </div>
      ) : (
        <ul className="space-y-3">
          {incidents.map((inc) => (
            <li key={inc.id}>
              <Link
                to={`/incidents/${inc.id}`}
                className="group flex w-full items-start gap-4 rounded-2xl border border-slate-200/90 bg-white p-4 text-left shadow-card transition hover:border-slate-300 hover:shadow-md"
              >
                <span
                  className={`mt-0.5 inline-flex items-center rounded-md border px-2 py-0.5 text-xs font-semibold ${severityStyles[inc.severity] ?? severityStyles.P3}`}
                >
                  {inc.severity}
                </span>
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-medium text-slate-900">{inc.componentId}</span>
                    <span className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 text-xs font-medium text-slate-600">
                      <Archive className="h-3 w-3" aria-hidden />
                      Closed
                    </span>
                  </div>
                  <p className="text-sm text-slate-600">
                    Started {new Date(inc.startTime).toLocaleString()}
                    {inc.endTime ? ` · Ended ${new Date(inc.endTime).toLocaleString()}` : null}
                    {inc.mttr != null ? ` · MTTR ${inc.mttr}s` : null}
                  </p>
                  <div className="flex flex-wrap items-center gap-3 pt-1 text-xs text-slate-500">
                    <span className="inline-flex items-center gap-1">
                      <Layers className="h-3.5 w-3.5" aria-hidden />
                      {inc.id.slice(0, 8)}…
                    </span>
                    <span>Updated {new Date(inc.updatedAt).toLocaleString()}</span>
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
      )}
    </section>
  );
}
