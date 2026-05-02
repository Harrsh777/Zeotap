import { useEffect, useRef, useState } from "react";
import { X } from "lucide-react";
import type { IncidentSummary } from "../lib/api";
import { isSevereIncident } from "../lib/severity";

export type SevereToast = {
  key: string;
  incident: IncidentSummary;
};

type Props = {
  incidents: IncidentSummary[];
};

/**
 * After the first snapshot, shows dismissible on-screen alerts when a newly seen active incident is severe (P0/P1 or RDBMS component).
 */
export function SevereIncidentAlerts({ incidents }: Props) {
  const [toasts, setToasts] = useState<SevereToast[]>([]);
  const bootstrapped = useRef(false);
  const seenIds = useRef<Set<string>>(new Set());

  useEffect(() => {
    const activeIds = new Set(incidents.map((i) => i.id));

    if (!bootstrapped.current) {
      for (const id of activeIds) {
        seenIds.current.add(id);
      }
      bootstrapped.current = true;
      return;
    }

    const next: SevereToast[] = [];
    for (const inc of incidents) {
      if (!seenIds.current.has(inc.id)) {
        seenIds.current.add(inc.id);
        if (isSevereIncident(inc)) {
          next.push({ key: `${inc.id}-${Date.now()}`, incident: inc });
        }
      }
    }

    for (const id of [...seenIds.current]) {
      if (!activeIds.has(id)) {
        seenIds.current.delete(id);
      }
    }

    if (next.length > 0) {
      setToasts((prev) => [...next, ...prev].slice(0, 8));
      for (const toast of next) {
        window.setTimeout(() => {
          setToasts((prev) => prev.filter((x) => x.key !== toast.key));
        }, 12_000);
      }
    }
  }, [incidents]);

  const dismiss = (key: string) => {
    setToasts((prev) => prev.filter((x) => x.key !== key));
  };

  if (toasts.length === 0) return null;

  return (
    <div className="fixed right-4 top-20 z-50 flex w-full max-w-sm flex-col gap-2 sm:right-6">
      {toasts.map((t) => (
        <div
          key={t.key}
          role="alert"
          className="flex items-start gap-3 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 shadow-lg"
        >
          <div className="min-w-0 flex-1">
            <p className="text-sm font-semibold text-rose-900">Severe incident</p>
            <p className="mt-1 truncate text-xs text-rose-800">
              <span className="font-mono">{t.incident.componentId}</span>
              <span className="mx-1.5 text-rose-600">·</span>
              <span>{t.incident.severity}</span>
            </p>
            <p className="mt-1 text-xs text-rose-700">
              Started {new Date(t.incident.startTime).toLocaleString()}
            </p>
          </div>
          <button
            type="button"
            onClick={() => dismiss(t.key)}
            className="shrink-0 rounded-lg p-1 text-rose-700 hover:bg-rose-100"
            aria-label="Dismiss"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      ))}
    </div>
  );
}
