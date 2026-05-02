import { useEffect, useMemo, useState } from "react";
import { Header } from "../components/Header";
import { ActiveIncidentList } from "../components/ActiveIncidentList";
import { ClosedIncidentList } from "../components/ClosedIncidentList";
import { SignalTimeseriesChart } from "../components/SignalTimeseriesChart";
import {
  fetchActiveIncidents,
  fetchClosedIncidents,
  fetchHealth,
  fetchSignalTimeseries,
  type ClosedIncidentSummary,
  type IncidentSummary,
  type TimeseriesPoint,
} from "../lib/api";
import { SevereIncidentAlerts } from "../components/SevereIncidentAlerts";

export default function DashboardPage() {
  const [backendOk, setBackendOk] = useState<boolean | null>(null);
  const [incidents, setIncidents] = useState<IncidentSummary[]>([]);
  const [closedIncidents, setClosedIncidents] = useState<ClosedIncidentSummary[]>([]);
  const [loadError, setLoadError] = useState<string | null>(null);

  /** `all` = aggregated volume across every component; otherwise a specific component id. */
  const [tsScope, setTsScope] = useState<"all" | string>("all");
  const [tsRange, setTsRange] = useState<"1h" | "24h">("1h");
  const [tsPoints, setTsPoints] = useState<TimeseriesPoint[]>([]);
  const [tsLoading, setTsLoading] = useState(false);
  const [tsError, setTsError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    const health = async () => {
      try {
        await fetchHealth();
        if (!cancelled) setBackendOk(true);
      } catch {
        if (!cancelled) setBackendOk(false);
      }
    };
    void health();
    const h = window.setInterval(() => void health(), 10_000);
    return () => {
      cancelled = true;
      window.clearInterval(h);
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      try {
        const [active, closed] = await Promise.all([fetchActiveIncidents(), fetchClosedIncidents(50)]);
        if (!cancelled) {
          setIncidents(active.incidents);
          setClosedIncidents(closed.incidents);
          setLoadError(null);
        }
      } catch (e) {
        if (!cancelled) {
          setLoadError(e instanceof Error ? e.message : "Failed to load incidents");
        }
      }
    };
    void load();
    const id = window.setInterval(() => void load(), 5000);
    return () => {
      cancelled = true;
      window.clearInterval(id);
    };
  }, []);

  const timeseriesComponentIds = useMemo(() => {
    const ids = new Set<string>();
    for (const i of incidents) ids.add(i.componentId);
    for (const i of closedIncidents) ids.add(i.componentId);
    if (tsScope !== "all") ids.add(tsScope);
    return Array.from(ids).sort((a, b) => a.localeCompare(b));
  }, [incidents, closedIncidents, tsScope]);

  useEffect(() => {
    if (tsScope !== "all" && !tsScope.trim()) {
      setTsPoints([]);
      setTsError(null);
      return;
    }
    let cancelled = false;
    const loadTs = async () => {
      setTsLoading(true);
      try {
        const idParam = tsScope === "all" ? "all" : tsScope.trim();
        const series = await fetchSignalTimeseries(idParam, tsRange);
        if (!cancelled) {
          setTsPoints(series);
          setTsError(null);
        }
      } catch (e) {
        if (!cancelled) {
          setTsError(e instanceof Error ? e.message : "Failed to load timeseries");
        }
      } finally {
        if (!cancelled) setTsLoading(false);
      }
    };
    void loadTs();
    const id = window.setInterval(() => void loadTs(), 15_000);
    return () => {
      cancelled = true;
      window.clearInterval(id);
    };
  }, [tsScope, tsRange]);

  return (
    <div className="mx-auto min-h-screen max-w-6xl px-4 py-10 md:px-8">
      <Header backendOk={backendOk} />
      <SevereIncidentAlerts incidents={incidents} />
      <main className="mt-10 space-y-6">
        {loadError ? (
          <p className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800 shadow-card">
            {loadError}
          </p>
        ) : null}
        <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-card">
          <h2 className="text-lg font-semibold text-slate-900">Signal volume</h2>
          <p className="mt-1 text-sm text-slate-600">
            Per-minute counts (1h) or hourly rollups (24h). Powered by Redis buckets and MongoDB aggregates.
          </p>
          <div className="mt-4 flex flex-row flex-wrap items-end gap-4">
            <label className="flex min-w-[12rem] flex-1 flex-col gap-1 text-xs font-medium text-slate-600 sm:min-w-[14rem] sm:max-w-md">
              Component
              <select
                value={tsScope}
                onChange={(e) => {
                  const v = e.target.value;
                  setTsScope(v === "all" ? "all" : v);
                }}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-sm text-slate-900 shadow-sm focus:border-sky-500 focus:outline-none focus:ring-1 focus:ring-sky-500"
              >
                <option value="all">All components</option>
                {timeseriesComponentIds.map((id) => (
                  <option key={id} value={id}>
                    {id}
                  </option>
                ))}
              </select>
            </label>
            <label className="flex w-full min-w-[min(100%,18rem)] flex-col gap-1 text-xs font-medium text-slate-600 sm:w-auto sm:min-w-[14rem]">
              Range
              <select
                value={tsRange}
                onChange={(e) => setTsRange(e.target.value as "1h" | "24h")}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 shadow-sm focus:border-sky-500 focus:outline-none focus:ring-1 focus:ring-sky-500 sm:w-auto"
              >
                <option value="1h">Last 1 hour (per minute)</option>
                <option value="24h">Last 24 hours (per hour)</option>
              </select>
            </label>
          </div>
          <div className="mt-6">
            <SignalTimeseriesChart points={tsPoints} range={tsRange} loading={tsLoading} error={tsError} />
          </div>
        </section>

        <ActiveIncidentList incidents={incidents} />
        <ClosedIncidentList incidents={closedIncidents} />
      </main>
      <footer className="mt-16 border-t border-slate-200 pt-8 text-center text-xs text-slate-500">
        Active: <code className="rounded bg-slate-100 px-1.5 py-0.5 text-slate-700">GET /api/incidents/active</code>{" "}
        (Redis). Closed:{" "}
        <code className="rounded bg-slate-100 px-1.5 py-0.5 text-slate-700">GET /api/incidents/closed</code> (PostgreSQL).
        Ingest: <code className="rounded bg-slate-100 px-1.5 py-0.5 text-slate-700">POST /api/signal</code>. Timeseries:{" "}
        <code className="rounded bg-slate-100 px-1.5 py-0.5 text-slate-700">GET /metrics/timeseries</code>
      </footer>
    </div>
  );
}
