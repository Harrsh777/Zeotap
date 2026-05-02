import axios from "axios";

const baseURL = import.meta.env.VITE_API_URL?.toString() ?? "";

/** Readable message from failed API calls (validation errors, etc.). */
export function getApiErrorMessage(error: unknown): string {
  if (axios.isAxiosError(error)) {
    const data = error.response?.data;
    if (data && typeof data === "object") {
      const err = (data as { error?: unknown }).error;
      if (typeof err === "string" && err.length > 0) return err;
      const details = (data as { details?: unknown }).details;
      if (details !== undefined) {
        try {
          return JSON.stringify(details);
        } catch {
          /* fall through */
        }
      }
    }
    if (error.response?.status) {
      return `Request failed (${error.response.status})`;
    }
    return error.message;
  }
  if (error instanceof Error) return error.message;
  return "Request failed";
}

export const api = axios.create({
  baseURL,
  timeout: 30_000,
});

export type HealthResponse = {
  status: string;
  checks: Record<string, string>;
  service: string;
};

export async function fetchHealth(): Promise<HealthResponse> {
  const { data } = await api.get<HealthResponse>("/health");
  return data;
}

/** Ingest a signal (async pipeline); active incidents refresh within a few seconds. */
export async function postSignal(body: {
  componentId: string;
  message: string;
  severity: string;
  metadata?: Record<string, unknown>;
}): Promise<void> {
  await api.post("/api/signal", body);
}

export type IncidentSummary = {
  id: string;
  componentId: string;
  severity: string;
  status: string;
  startTime: string;
  updatedAt: string;
};

/** Closed incidents include timing fields from PostgreSQL. */
export type ClosedIncidentSummary = IncidentSummary & {
  endTime: string | null;
  mttr: number | null;
};

export async function fetchActiveIncidents(): Promise<{ incidents: IncidentSummary[]; source: string }> {
  const { data } = await api.get<{ incidents: IncidentSummary[]; source: string }>(
    "/api/incidents/active",
  );
  return data;
}

export async function fetchClosedIncidents(
  limit = 50,
): Promise<{ incidents: ClosedIncidentSummary[]; source: string }> {
  const { data } = await api.get<{ incidents: ClosedIncidentSummary[]; source: string }>(
    `/api/incidents/closed`,
    { params: { limit } },
  );
  return data;
}

export type IncidentDetail = {
  id: string;
  componentId: string;
  severity: string;
  status: string;
  startTime: string;
  endTime: string | null;
  mttr: number | null;
  createdAt: string;
  updatedAt: string;
  rca: null | {
    category: string;
    fixApplied: string;
    preventionSteps: string;
    incidentStart: string;
    incidentEnd: string;
    submittedAt: string;
  };
};

export async function fetchIncident(id: string): Promise<IncidentDetail> {
  const { data } = await api.get<IncidentDetail>(`/api/incidents/${id}`);
  return data;
}

export type SignalDoc = {
  id: string;
  componentId: string;
  incidentId: string;
  payload: Record<string, unknown>;
  timestamp: string;
};

export async function fetchIncidentSignals(id: string): Promise<SignalDoc[]> {
  const { data } = await api.get<{ signals: SignalDoc[] }>(`/api/incidents/${id}/signals`);
  return data.signals;
}

export type RcaSubmitBody = {
  category: string;
  fixApplied: string;
  preventionSteps: string;
  incidentStart: string;
  incidentEnd: string;
};

export async function patchIncidentStatus(
  id: string,
  status: IncidentDetail["status"],
  closeRca?: RcaSubmitBody,
): Promise<{ id: string; status: string }> {
  const body =
    status === "CLOSED" && closeRca !== undefined
      ? { status, rca: closeRca }
      : { status };
  const { data } = await api.patch<{ id: string; status: string }>(`/api/incidents/${id}/status`, body);
  return data;
}

export type TimeseriesPoint = {
  timestamp: string;
  count: number;
};

/** @param componentId — specific id, or `"all"` for total volume across every component. */
export async function fetchSignalTimeseries(
  componentId: string,
  range: "1h" | "24h" = "1h",
): Promise<TimeseriesPoint[]> {
  const { data } = await api.get<TimeseriesPoint[]>("/metrics/timeseries", {
    params: { componentId, range },
  });
  return data;
}

export async function submitRca(
  id: string,
  body: {
    category: string;
    fixApplied: string;
    preventionSteps: string;
    incidentStart: string;
    incidentEnd: string;
  },
): Promise<{ id: string }> {
  const { data } = await api.post<{ id: string }>(`/api/incidents/${id}/rca`, body);
  return data;
}
