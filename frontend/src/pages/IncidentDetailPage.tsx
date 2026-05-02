import { type FormEvent, useCallback, useEffect, useMemo, useState } from "react";
import { Link, useParams } from "react-router-dom";
import {
  ArrowLeft,
  Check,
  ChevronRight,
  FileCheck2,
  Loader2,
  Radio,
} from "lucide-react";
import {
  fetchIncident,
  fetchIncidentSignals,
  getApiErrorMessage,
  patchIncidentStatus,
  submitRca,
  type IncidentDetail,
  type SignalDoc,
} from "../lib/api";

const RCA_CATEGORIES = [
  "Infrastructure",
  "Application defect",
  "Dependency outage",
  "Configuration",
  "Capacity / load",
  "Security",
  "Unknown",
];

const WORKFLOW_STEPS: { status: IncidentDetail["status"]; title: string; hint: string }[] = [
  { status: "OPEN", title: "Open", hint: "New incident from signals" },
  { status: "INVESTIGATING", title: "Investigating", hint: "Triage and diagnosis" },
  { status: "RESOLVED", title: "Resolved", hint: "Mitigation verified" },
  { status: "CLOSED", title: "Closed", hint: "RCA recorded & archived" },
];

function toDatetimeLocalValue(iso: string): string {
  const d = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function isFormRcaComplete(
  category: string,
  fixApplied: string,
  preventionSteps: string,
  incidentStartLocal: string,
  incidentEndLocal: string,
): boolean {
  return (
    category.trim().length > 0 &&
    fixApplied.trim().length > 0 &&
    preventionSteps.trim().length > 0 &&
    !Number.isNaN(new Date(incidentStartLocal).getTime()) &&
    !Number.isNaN(new Date(incidentEndLocal).getTime())
  );
}

const NEXT_STATUS: Record<string, string | undefined> = {
  OPEN: "INVESTIGATING",
  INVESTIGATING: "RESOLVED",
  RESOLVED: "CLOSED",
};

function primaryActionLabel(next: string | undefined): string | null {
  if (!next) return null;
  if (next === "INVESTIGATING") return "Start investigation";
  if (next === "RESOLVED") return "Mark as resolved";
  if (next === "CLOSED") return "Close incident";
  return null;
}

export default function IncidentDetailPage() {
  const { id } = useParams<{ id: string }>();
  const [incident, setIncident] = useState<IncidentDetail | null>(null);
  const [signals, setSignals] = useState<SignalDoc[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [rcaSavedFeedback, setRcaSavedFeedback] = useState(false);

  const [rcaCategory, setRcaCategory] = useState(RCA_CATEGORIES[0]);
  const [rcaFix, setRcaFix] = useState("");
  const [rcaPrev, setRcaPrev] = useState("");
  const [rcaStart, setRcaStart] = useState("");
  const [rcaEnd, setRcaEnd] = useState("");

  const load = useCallback(async () => {
    if (!id) return;
    setError(null);
    try {
      const [inc, sigs] = await Promise.all([fetchIncident(id), fetchIncidentSignals(id)]);
      setIncident(inc);
      setSignals(sigs);
      if (inc.rca) {
        setRcaCategory(inc.rca.category);
        setRcaFix(inc.rca.fixApplied);
        setRcaPrev(inc.rca.preventionSteps);
        setRcaStart(toDatetimeLocalValue(inc.rca.incidentStart));
        setRcaEnd(toDatetimeLocalValue(inc.rca.incidentEnd));
      } else {
        setRcaStart(toDatetimeLocalValue(inc.startTime));
        setRcaEnd(toDatetimeLocalValue(new Date().toISOString()));
      }
    } catch (e) {
      setError(getApiErrorMessage(e));
    }
  }, [id]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    setIncident(null);
    setSignals([]);
    setError(null);
    setRcaSavedFeedback(false);
  }, [id]);

  const next = incident ? NEXT_STATUS[incident.status] : undefined;
  const canClose =
    incident?.status === "RESOLVED" &&
    isFormRcaComplete(rcaCategory, rcaFix, rcaPrev, rcaStart, rcaEnd);
  const closeBlocked = incident?.status === "RESOLVED" && !canClose;

  const currentStepIndex = useMemo(() => {
    if (!incident) return -1;
    return WORKFLOW_STEPS.findIndex((s) => s.status === incident.status);
  }, [incident]);

  const advanceLabel = primaryActionLabel(next);

  async function onAdvance() {
    if (!id || !next || !incident) return;
    if (next === "CLOSED" && !canClose) {
      setError("Add a complete RCA before closing.");
      return;
    }
    if (next === "CLOSED") {
      const start = new Date(rcaStart);
      const end = new Date(rcaEnd);
      if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) {
        setError("Choose valid start and end times for the incident window.");
        return;
      }
    }
    setBusy(true);
    setError(null);
    try {
      if (next === "CLOSED") {
        const start = new Date(rcaStart);
        const end = new Date(rcaEnd);
        await patchIncidentStatus(id, "CLOSED", {
          category: rcaCategory.trim(),
          fixApplied: rcaFix.trim(),
          preventionSteps: rcaPrev.trim(),
          incidentStart: start.toISOString(),
          incidentEnd: end.toISOString(),
        });
      } else {
        await patchIncidentStatus(id, next as IncidentDetail["status"]);
      }
      await load();
    } catch (e: unknown) {
      setError(getApiErrorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  function clearRcaSavedOnEdit() {
    if (rcaSavedFeedback) setRcaSavedFeedback(false);
  }

  async function onRcaSubmit(e: FormEvent) {
    e.preventDefault();
    if (!id) return;

    const start = new Date(rcaStart);
    const end = new Date(rcaEnd);
    if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) {
      setError("Choose valid start and end times for the incident window.");
      return;
    }

    setBusy(true);
    setError(null);
    try {
      await submitRca(id, {
        category: rcaCategory.trim(),
        fixApplied: rcaFix.trim(),
        preventionSteps: rcaPrev.trim(),
        incidentStart: start.toISOString(),
        incidentEnd: end.toISOString(),
      });
      setRcaSavedFeedback(true);
      await load();
    } catch (e: unknown) {
      setRcaSavedFeedback(false);
      setError(getApiErrorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  if (!id) {
    return <p className="p-8 text-slate-500">Missing incident id.</p>;
  }

  const inputClass =
    "w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 shadow-sm outline-none ring-accent/30 placeholder:text-slate-400 focus:border-accent/40 focus:ring-2";

  // Helper function for status color
  const getStatusColor = (status: string) => {
    const colors = {
      OPEN: "bg-blue-50 text-blue-700 border-blue-200",
      INVESTIGATING: "bg-amber-50 text-amber-700 border-amber-200",
      RESOLVED: "bg-emerald-50 text-emerald-700 border-emerald-200",
      CLOSED: "bg-slate-100 text-slate-600 border-slate-200",
    };
    return colors[status as keyof typeof colors] || colors.OPEN;
  };

  // Helper function for severity color
  const getSeverityColor = (severity: string) => {
    const colors = {
      SEV0: "bg-rose-50 text-rose-700 border-rose-200",
      SEV1: "bg-orange-50 text-orange-700 border-orange-200",
      SEV2: "bg-yellow-50 text-yellow-700 border-yellow-200",
      SEV3: "bg-slate-100 text-slate-600 border-slate-200",
    };
    return colors[severity as keyof typeof colors] || colors.SEV3;
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-50 via-white to-slate-50">
      <div className="mx-auto max-w-6xl px-4 py-8 md:px-8 lg:py-12">
        {/* Back Navigation */}
        <Link
          to="/"
          className="group mb-8 inline-flex items-center gap-2 text-sm font-medium text-slate-500 transition-all hover:text-slate-700"
        >
          <ArrowLeft className="h-4 w-4 transition-transform group-hover:-translate-x-1" />
          Back to dashboard
        </Link>

        {/* Error Alert */}
        {error && (
          <div className="mb-6 rounded-xl border border-rose-200 bg-gradient-to-r from-rose-50 to-rose-100/50 px-4 py-3 shadow-sm">
            <p className="text-sm text-rose-800">{error}</p>
          </div>
        )}

        {/* Loading State */}
        {!incident ? (
          <div className="flex items-center justify-center py-16">
            <div className="flex flex-col items-center gap-3">
              <Loader2 className="h-8 w-8 animate-spin text-indigo-500" />
              <p className="text-sm text-slate-500">Loading incident details...</p>
            </div>
          </div>
        ) : (
          <div className="space-y-8">
            {/* Header Section */}
            <div className="rounded-2xl border border-slate-200 bg-white shadow-sm">
              <div className="p-6 md:p-8">
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div className="flex-1">
                    <div className="flex flex-wrap items-center gap-3">
                      <h1 className="text-2xl font-bold tracking-tight text-slate-900 md:text-3xl">
                        {incident.componentId}
                      </h1>
                      <span className={`inline-flex rounded-full border px-2.5 py-0.5 text-xs font-medium ${getSeverityColor(incident.severity)}`}>
                        {incident.severity}
                      </span>
                      <span className={`inline-flex rounded-full border px-2.5 py-0.5 text-xs font-medium ${getStatusColor(incident.status)}`}>
                        {incident.status}
                      </span>
                    </div>
                    <div className="mt-3 flex flex-wrap gap-4 text-sm text-slate-500">
                      <span>Started {new Date(incident.startTime).toLocaleString()}</span>
                      {incident.mttr != null && (
                        <span className="font-mono text-xs">MTTR {incident.mttr}s</span>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* Workflow Stepper */}
            <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm md:p-8">
              <div className="mb-6">
                <h2 className="text-xl font-semibold text-slate-900">Incident workflow</h2>
                <p className="mt-1 text-sm text-slate-500">
                  Move the incident forward when your team is ready. Closing requires a saved, complete RCA below.
                </p>
              </div>

              <div className="relative mb-8">
                {/* Stepper connector lines - desktop */}
                <div className="absolute left-0 right-0 top-5 hidden h-0.5 bg-slate-100 sm:block" />
                
                <ol className="relative grid gap-6 sm:grid-cols-4">
                  {WORKFLOW_STEPS.map((step, i) => {
                    const done = currentStepIndex > i;
                    const active = currentStepIndex === i;
                    return (
                      <li key={step.status} className="relative flex gap-3 sm:block">
                        {i < WORKFLOW_STEPS.length - 1 && (
                          <div
                            className="absolute left-[22px] top-9 h-px w-[calc(100%+1rem)] sm:left-[50%] sm:top-5 sm:h-0.5 sm:w-full"
                            aria-hidden
                          >
                            <div
                              className={`h-full transition-all duration-300 ${
                                done ? "bg-indigo-400" : "bg-slate-200"
                              }`}
                              style={{ width: done ? "100%" : "0%" }}
                            />
                          </div>
                        )}
                        <div className="relative flex items-start gap-3 sm:block sm:text-center">
                          <div
                            className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full border-2 transition-all ${
                              done
                                ? "border-indigo-500 bg-indigo-500 text-white shadow-sm"
                                : active
                                  ? "border-indigo-500 bg-indigo-50 text-indigo-600 ring-4 ring-indigo-100"
                                  : "border-slate-200 bg-white text-slate-400"
                            }`}
                          >
                            {done ? (
                              <Check className="h-5 w-5" strokeWidth={2.5} />
                            ) : (
                              <span className="text-sm font-semibold">{i + 1}</span>
                            )}
                          </div>
                          <div className="min-w-0 sm:mt-2">
                            <p className={`text-sm font-semibold ${active ? "text-indigo-600" : "text-slate-700"}`}>
                              {step.title}
                            </p>
                            <p className="hidden text-xs text-slate-400 sm:block">{step.hint}</p>
                          </div>
                        </div>
                      </li>
                    );
                  })}
                </ol>
              </div>

              {incident.status === "CLOSED" ? (
                <div className="rounded-lg bg-slate-50 p-4 text-center">
                  <p className="text-sm font-medium text-slate-600">✓ This incident is closed</p>
                </div>
              ) : (
                <div className="flex flex-col gap-3 rounded-lg bg-slate-50 p-4 sm:flex-row sm:items-center sm:justify-between">
                  {closeBlocked && (
                    <p className="text-sm text-amber-600">
                      ⚠️ Fill in and save RCA (all fields, non-empty text) before you can close.
                    </p>
                  )}
                  <button
                    type="button"
                    disabled={busy || !next || !advanceLabel || (next === "CLOSED" && !canClose)}
                    onClick={() => void onAdvance()}
                    className="inline-flex items-center justify-center gap-2 rounded-lg bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white shadow-sm transition-all hover:bg-indigo-700 hover:shadow-md disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:shadow-sm"
                  >
                    {busy && <Loader2 className="h-4 w-4 animate-spin" />}
                    {advanceLabel}
                    {!busy && advanceLabel && <ChevronRight className="h-4 w-4" />}
                  </button>
                </div>
              )}
            </div>

            {/* Signals Section */}
            <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm md:p-8">
              <div className="mb-4 flex items-center gap-2">
                <Radio className="h-5 w-5 text-indigo-500" />
                <h2 className="text-xl font-semibold text-slate-900">Raw signals</h2>
              </div>
              <p className="mb-4 text-sm text-slate-500">Stored in MongoDB for this incident.</p>
              
              {signals.length === 0 ? (
                <div className="rounded-lg bg-slate-50 p-8 text-center">
                  <p className="text-sm text-slate-500">No signals recorded for this incident</p>
                </div>
              ) : (
                <div className="space-y-2">
                  <div className="text-right text-xs text-slate-400 mb-2">
                    {signals.length} signal{signals.length !== 1 ? 's' : ''}
                  </div>
                  <div className="max-h-80 space-y-2 overflow-y-auto rounded-lg">
                    {signals.map((s, idx) => (
                      <div key={s.id} className="rounded-lg border border-slate-100 bg-slate-50 p-3 transition-all hover:bg-slate-100">
                        <div className="mb-1 text-xs font-mono text-slate-400">
                          #{idx + 1} • {new Date(s.timestamp).toISOString()}
                        </div>
                        <pre className="overflow-x-auto text-xs text-slate-700">
                          {JSON.stringify(s.payload, null, 2)}
                        </pre>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {/* RCA Section */}
            <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm md:p-8">
              <div className="mb-4 flex items-center gap-2">
                <FileCheck2 className="h-5 w-5 text-indigo-500" />
                <h2 className="text-xl font-semibold text-slate-900">Root cause analysis</h2>
              </div>
              <p className="mb-6 text-sm text-slate-500">
                RCA is persisted in PostgreSQL with the incident. Save drafts anytime; closing requires complete fields.
              </p>

              {rcaSavedFeedback && (
                <div className="mb-4 flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">
                  <Check className="h-4 w-4 shrink-0" />
                  RCA saved successfully.
                </div>
              )}

              {incident.status === "CLOSED" ? (
                <div className="rounded-lg bg-slate-50 p-6 text-center">
                  <p className="text-sm text-slate-500">RCA is locked for closed incidents.</p>
                  {incident.rca && (
                    <div className="mt-4 text-left max-w-2xl mx-auto space-y-2 text-sm">
                      <p><strong className="text-slate-700">Category:</strong> {incident.rca.category}</p>
                      <p><strong className="text-slate-700">Fix Applied:</strong> {incident.rca.fixApplied}</p>
                      <p><strong className="text-slate-700">Prevention Steps:</strong> {incident.rca.preventionSteps}</p>
                    </div>
                  )}
                </div>
              ) : (
                <form className="space-y-5" onSubmit={(e) => void onRcaSubmit(e)}>
                  <div className="grid gap-5 sm:grid-cols-2">
                    <label className="block space-y-1.5">
                      <span className="text-sm font-medium text-slate-700">Incident start</span>
                      <input
                        type="datetime-local"
                        required
                        value={rcaStart}
                        onChange={(e) => {
                          clearRcaSavedOnEdit();
                          setRcaStart(e.target.value);
                        }}
                        className={inputClass}
                      />
                    </label>
                    <label className="block space-y-1.5">
                      <span className="text-sm font-medium text-slate-700">Incident end</span>
                      <input
                        type="datetime-local"
                        required
                        value={rcaEnd}
                        onChange={(e) => {
                          clearRcaSavedOnEdit();
                          setRcaEnd(e.target.value);
                        }}
                        className={inputClass}
                      />
                    </label>
                  </div>
                  
                  <label className="block space-y-1.5">
                    <span className="text-sm font-medium text-slate-700">Root cause category</span>
                    <select
                      value={rcaCategory}
                      onChange={(e) => {
                        clearRcaSavedOnEdit();
                        setRcaCategory(e.target.value);
                      }}
                      className={inputClass}
                    >
                      {RCA_CATEGORIES.map((c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                    </select>
                  </label>
                  
                  <label className="block space-y-1.5">
                    <span className="text-sm font-medium text-slate-700">Fix applied</span>
                    <textarea
                      required
                      rows={3}
                      value={rcaFix}
                      onChange={(e) => {
                        clearRcaSavedOnEdit();
                        setRcaFix(e.target.value);
                      }}
                      className={`${inputClass} resize-y`}
                      placeholder="Describe the immediate fix or mitigation applied..."
                    />
                  </label>
                  
                  <label className="block space-y-1.5">
                    <span className="text-sm font-medium text-slate-700">Prevention steps</span>
                    <textarea
                      required
                      rows={3}
                      value={rcaPrev}
                      onChange={(e) => {
                        clearRcaSavedOnEdit();
                        setRcaPrev(e.target.value);
                      }}
                      className={`${inputClass} resize-y`}
                      placeholder="Outline measures to prevent recurrence..."
                    />
                  </label>
                  
                  <div className="flex gap-3 pt-2">
                    <button
                      type="submit"
                      disabled={busy}
                      className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-5 py-2.5 text-sm font-semibold text-slate-700 shadow-sm transition-all hover:bg-slate-50 hover:shadow-md disabled:opacity-50"
                    >
                      {busy && <Loader2 className="h-4 w-4 animate-spin" />}
                      Save RCA
                    </button>
                  </div>
                </form>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}