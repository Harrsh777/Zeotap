import { Activity, Shield } from "lucide-react";

type Props = {
  backendOk: boolean | null;
};

export function Header({ backendOk }: Props) {
  return (
    <header className="flex flex-col gap-6 border-b border-slate-200/80 pb-8 md:flex-row md:items-end md:justify-between">
      <div className="space-y-3">
        <div className="flex items-center gap-2 text-sm font-medium uppercase tracking-wide text-accent-muted">
          <Shield className="h-4 w-4 text-accent" aria-hidden />
          Mission-Critical IMS
        </div>
        <h1 className="font-display text-4xl font-semibold tracking-tight text-slate-900 text-balance md:text-5xl">
          Incident command center
        </h1>
        <p className="max-w-2xl leading-relaxed text-slate-600">
          Live operational view for signals, incidents, and RCA. The pipeline debounces ingest; PostgreSQL stores
          incidents and RCA; MongoDB holds raw signals; Redis powers the active list; recently closed incidents load
          directly from PostgreSQL.
        </p>
      </div>
      <div className="flex items-center gap-3">
        <div
          className={`inline-flex items-center gap-2 rounded-full border px-4 py-2 text-sm ${
            backendOk === null
              ? "border-slate-200 bg-white text-slate-500 shadow-card"
              : backendOk
                ? "border-emerald-200 bg-emerald-50 text-emerald-800"
                : "border-rose-200 bg-rose-50 text-rose-800"
          }`}
        >
          <Activity className="h-4 w-4" aria-hidden />
          {backendOk === null ? "Checking API…" : backendOk ? "API healthy" : "API degraded"}
        </div>
      </div>
    </header>
  );
}
