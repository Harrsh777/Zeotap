import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import type { Incident, IncidentStatus, Rca } from "@prisma/client";
import { IncidentService } from "./incidentService.js";

const { mockFindUnique, mockTransaction } = vi.hoisted(() => ({
  mockFindUnique: vi.fn(),
  mockTransaction: vi.fn(),
}));

vi.mock("../config/prisma.js", () => ({
  prisma: {
    incident: {
      findUnique: mockFindUnique,
    },
    $transaction: mockTransaction,
  },
}));

function resolvedIncident(overrides: { rca: Rca | null }): Incident & { rca: Rca | null } {
  const now = new Date("2026-04-30T12:00:00.000Z");
  return {
    id: "inc-test-1",
    componentId: "svc-a",
    severity: "P1",
    status: "RESOLVED",
    startTime: new Date("2026-04-30T10:00:00.000Z"),
    endTime: null,
    mttr: null,
    createdAt: now,
    updatedAt: now,
    rca: overrides.rca,
  };
}

function makeRca(partial: Partial<Rca> & Pick<Rca, "incidentId">): Rca {
  const now = new Date("2026-04-30T12:00:00.000Z");
  return {
    id: "rca-1",
    incidentId: partial.incidentId,
    category: partial.category ?? "Infrastructure",
    fixApplied: partial.fixApplied ?? "Restarted service",
    preventionSteps: partial.preventionSteps ?? "Add health checks",
    incidentStart: partial.incidentStart ?? new Date("2026-04-30T10:00:00.000Z"),
    incidentEnd: partial.incidentEnd ?? new Date("2026-04-30T11:30:00.000Z"),
    submittedAt: partial.submittedAt ?? now,
  };
}

function closePayloadFromRca(rca: Rca) {
  return {
    category: rca.category,
    fixApplied: rca.fixApplied,
    preventionSteps: rca.preventionSteps,
    incidentStart: rca.incidentStart.toISOString(),
    incidentEnd: rca.incidentEnd.toISOString(),
  };
}

describe("IncidentService.transitionStatus — close requires complete RCA", () => {
  let cache: { removeById: ReturnType<typeof vi.fn>; upsertFromIncidentRow: ReturnType<typeof vi.fn> };
  let service: IncidentService;
  let mockTxRcaUpsert: ReturnType<typeof vi.fn>;
  let mockTxIncidentUpdate: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    vi.clearAllMocks();
    mockTxRcaUpsert = vi.fn();
    mockTxIncidentUpdate = vi.fn();
    mockTransaction.mockImplementation(async (fn: (tx: unknown) => Promise<unknown>) => {
      const tx = {
        rca: { upsert: mockTxRcaUpsert },
        incident: { update: mockTxIncidentUpdate },
      };
      return fn(tx as never);
    });
    cache = {
      removeById: vi.fn().mockResolvedValue(undefined),
      upsertFromIncidentRow: vi.fn().mockResolvedValue(undefined),
    };
    service = new IncidentService(cache as never);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("rejects CLOSED when RCA payload is missing", async () => {
    mockFindUnique.mockResolvedValue(resolvedIncident({ rca: null }));

    const result = await service.transitionStatus("inc-test-1", "CLOSED");

    expect(result).toEqual({
      ok: false,
      status: 400,
      body: { error: "RCA payload required to close incident" },
    });
    expect(mockTransaction).not.toHaveBeenCalled();
    expect(cache.removeById).not.toHaveBeenCalled();
  });

  it("rejects CLOSED when RCA fields are incomplete (empty fix)", async () => {
    const rca = makeRca({
      incidentId: "inc-test-1",
      fixApplied: "   ",
    });
    mockFindUnique.mockResolvedValue(resolvedIncident({ rca }));

    const result = await service.transitionStatus("inc-test-1", "CLOSED", closePayloadFromRca(rca));

    expect(result.ok).toBe(false);
    if (result.ok) throw new Error("expected error");
    expect(result.status).toBe(400);
    expect(result.body.error).toBe("Cannot close incident without a complete RCA");
    expect(mockTransaction).not.toHaveBeenCalled();
  });

  it("runs transactional RCA upsert + incident close and MTTR from submission time", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-04-30T11:30:00.000Z"));

    const rca = makeRca({ incidentId: "inc-test-1" });
    const row = resolvedIncident({ rca });
    mockFindUnique.mockResolvedValue(row);

    const submittedAt = new Date("2026-04-30T11:30:00.000Z");
    mockTxRcaUpsert.mockResolvedValue({ ...rca, submittedAt });
    mockTxIncidentUpdate.mockResolvedValue({
      ...row,
      status: "CLOSED" as IncidentStatus,
      endTime: rca.incidentEnd,
      mttr: 5400,
    });

    const payload = closePayloadFromRca(rca);
    const result = await service.transitionStatus("inc-test-1", "CLOSED", payload);

    expect(result).toEqual({
      ok: true,
      data: { id: "inc-test-1", status: "CLOSED" },
    });
    expect(mockTransaction).toHaveBeenCalledTimes(1);
    expect(mockTxRcaUpsert).toHaveBeenCalledWith({
      where: { incidentId: "inc-test-1" },
      create: {
        incidentId: "inc-test-1",
        category: rca.category,
        fixApplied: rca.fixApplied,
        preventionSteps: rca.preventionSteps,
        incidentStart: rca.incidentStart,
        incidentEnd: rca.incidentEnd,
        submittedAt,
      },
      update: {
        category: rca.category,
        fixApplied: rca.fixApplied,
        preventionSteps: rca.preventionSteps,
        incidentStart: rca.incidentStart,
        incidentEnd: rca.incidentEnd,
        submittedAt,
      },
    });
    expect(mockTxIncidentUpdate).toHaveBeenCalledWith({
      where: { id: "inc-test-1" },
      data: {
        status: "CLOSED",
        endTime: rca.incidentEnd,
        mttr: 5400,
      },
    });
    expect(cache.removeById).toHaveBeenCalledWith("inc-test-1");
  });
});
