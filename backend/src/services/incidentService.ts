import type { Incident, IncidentStatus, Rca } from "@prisma/client";
import { prisma } from "../config/prisma.js";
import { incidentStateFromStatus } from "../domain/incidentState/IncidentState.js";
import { SignalModel } from "../models/signal.js";
import type { ActiveIncidentsCache, CachedIncidentSummary } from "./activeIncidentsCache.js";
import { sortIncidentsBySeverity } from "./activeIncidentsCache.js";
import { computeMttrSeconds, isRcaComplete } from "./rcaValidation.js";

export type ServiceError = { ok: false; status: number; body: Record<string, unknown> };
export type ServiceOk<T> = { ok: true; data: T };
export type ServiceResult<T> = ServiceOk<T> | ServiceError;

type IncidentWithRca = Incident & { rca: Rca | null };

/** RCA fields for upsert and for atomic close (same shape as POST /rca body). */
export type RcaUpsertInput = {
  category: string;
  fixApplied: string;
  preventionSteps: string;
  incidentStart: string;
  incidentEnd: string;
};

export class IncidentService {
  constructor(private readonly cache: ActiveIncidentsCache) {}

  async getActiveForDashboard(): Promise<{ incidents: CachedIncidentSummary[]; source: "redis" }> {
    let list = await this.cache.getCachedList();
    if (list === null) {
      list = await this.cache.rebuildFromDatabase();
    }
    return { incidents: sortIncidentsBySeverity(list), source: "redis" };
  }

  /**
   * Recently closed incidents for the dashboard (not in Redis active set).
   */
  async listClosedForDashboard(
    limit: number,
  ): Promise<{ incidents: ClosedIncidentSummaryDto[]; source: "postgresql" }> {
    const take = Math.min(100, Math.max(1, limit));
    const rows = await prisma.incident.findMany({
      where: { status: "CLOSED" },
      orderBy: { updatedAt: "desc" },
      take,
      select: {
        id: true,
        componentId: true,
        severity: true,
        status: true,
        startTime: true,
        endTime: true,
        mttr: true,
        updatedAt: true,
      },
    });
    const incidents: ClosedIncidentSummaryDto[] = rows.map((inc) => ({
      id: inc.id,
      componentId: inc.componentId,
      severity: inc.severity,
      status: "CLOSED",
      startTime: inc.startTime.toISOString(),
      endTime: inc.endTime?.toISOString() ?? null,
      mttr: inc.mttr,
      updatedAt: inc.updatedAt.toISOString(),
    }));
    return { incidents, source: "postgresql" };
  }

  async getById(id: string): Promise<ServiceResult<IncidentDetailDto>> {
    const incident = await prisma.incident.findUnique({
      where: { id },
      include: { rca: true },
    });
    if (!incident) {
      return { ok: false, status: 404, body: { error: "Incident not found" } };
    }
    return { ok: true, data: toDetailDto(incident) };
  }

  async listSignalsForIncident(incidentId: string): Promise<ServiceResult<SignalDto[]>> {
    const exists = await prisma.incident.findUnique({ where: { id: incidentId }, select: { id: true } });
    if (!exists) {
      return { ok: false, status: 404, body: { error: "Incident not found" } };
    }
    const docs = await SignalModel.find({ incidentId }).sort({ timestamp: -1 }).lean().exec();
    return {
      ok: true,
      data: docs.map((d) => ({
        id: String(d._id),
        componentId: d.componentId,
        incidentId: d.incidentId,
        payload: d.payload as Record<string, unknown>,
        timestamp: (d.timestamp as Date).toISOString(),
      })),
    };
  }

  async transitionStatus(
    id: string,
    nextStatus: IncidentStatus,
    closeRca?: RcaUpsertInput,
  ): Promise<ServiceResult<{ id: string; status: IncidentStatus }>> {
    const incident = await prisma.incident.findUnique({
      where: { id },
      include: { rca: true },
    });
    if (!incident) {
      return { ok: false, status: 404, body: { error: "Incident not found" } };
    }

    const state = incidentStateFromStatus(incident.status);
    if (!state.canTransitionTo(nextStatus)) {
      return {
        ok: false,
        status: 400,
        body: {
          error: "Invalid transition",
          from: incident.status,
          to: nextStatus,
        },
      };
    }

    if (nextStatus === "CLOSED") {
      if (!closeRca) {
        return { ok: false, status: 400, body: { error: "RCA payload required to close incident" } };
      }
      const incidentStart = new Date(closeRca.incidentStart);
      const incidentEnd = new Date(closeRca.incidentEnd);
      if (Number.isNaN(incidentStart.getTime()) || Number.isNaN(incidentEnd.getTime())) {
        return { ok: false, status: 400, body: { error: "Invalid incidentStart or incidentEnd" } };
      }
      const category = closeRca.category.trim();
      const fixApplied = closeRca.fixApplied.trim();
      const preventionSteps = closeRca.preventionSteps.trim();
      const previewRca: Rca = {
        id: incident.rca?.id ?? "pending",
        incidentId: id,
        category,
        fixApplied,
        preventionSteps,
        incidentStart,
        incidentEnd,
        submittedAt: new Date(0),
      };
      if (!isRcaComplete(previewRca)) {
        return {
          ok: false,
          status: 400,
          body: { error: "Cannot close incident without a complete RCA" },
        };
      }

      const submittedAt = new Date();
      const updated = await prisma.$transaction(async (tx) => {
        await tx.rca.upsert({
          where: { incidentId: id },
          create: {
            incidentId: id,
            category,
            fixApplied,
            preventionSteps,
            incidentStart,
            incidentEnd,
            submittedAt,
          },
          update: {
            category,
            fixApplied,
            preventionSteps,
            incidentStart,
            incidentEnd,
            submittedAt,
          },
        });
        const mttr = computeMttrSeconds(incident.startTime, submittedAt);
        return tx.incident.update({
          where: { id },
          data: {
            status: "CLOSED",
            endTime: incidentEnd,
            mttr,
          },
        });
      });
      await this.cache.removeById(id);
      return { ok: true, data: { id: updated.id, status: updated.status } };
    }

    const updated = await prisma.incident.update({
      where: { id },
      data: { status: nextStatus },
    });
    await this.cache.upsertFromIncidentRow(updated);
    return { ok: true, data: { id: updated.id, status: updated.status } };
  }

  async upsertRca(
    incidentId: string,
    input: {
      category: string;
      fixApplied: string;
      preventionSteps: string;
      incidentStart: string;
      incidentEnd: string;
    },
  ): Promise<ServiceResult<{ id: string }>> {
    const incident = await prisma.incident.findUnique({ where: { id: incidentId } });
    if (!incident) {
      return { ok: false, status: 404, body: { error: "Incident not found" } };
    }
    if (incident.status === "CLOSED") {
      return { ok: false, status: 400, body: { error: "Incident is already closed" } };
    }

    const incidentStart = new Date(input.incidentStart);
    const incidentEnd = new Date(input.incidentEnd);
    if (Number.isNaN(incidentStart.getTime()) || Number.isNaN(incidentEnd.getTime())) {
      return { ok: false, status: 400, body: { error: "Invalid incidentStart or incidentEnd" } };
    }

    const submittedAt = new Date();
    const rca = await prisma.rca.upsert({
      where: { incidentId },
      create: {
        incidentId,
        category: input.category.trim(),
        fixApplied: input.fixApplied.trim(),
        preventionSteps: input.preventionSteps.trim(),
        incidentStart,
        incidentEnd,
        submittedAt,
      },
      update: {
        category: input.category.trim(),
        fixApplied: input.fixApplied.trim(),
        preventionSteps: input.preventionSteps.trim(),
        incidentStart,
        incidentEnd,
        submittedAt,
      },
    });

    const refreshed = await prisma.incident.findUniqueOrThrow({ where: { id: incidentId } });
    await this.cache.upsertFromIncidentRow(refreshed);

    return { ok: true, data: { id: rca.id } };
  }
}

/** Dashboard row for closed incidents (PostgreSQL). */
export type ClosedIncidentSummaryDto = {
  id: string;
  componentId: string;
  severity: string;
  status: "CLOSED";
  startTime: string;
  endTime: string | null;
  mttr: number | null;
  updatedAt: string;
};

export type IncidentDetailDto = {
  id: string;
  componentId: string;
  severity: string;
  status: IncidentStatus;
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

export type SignalDto = {
  id: string;
  componentId: string;
  incidentId: string;
  payload: Record<string, unknown>;
  timestamp: string;
};

function toDetailDto(row: IncidentWithRca): IncidentDetailDto {
  return {
    id: row.id,
    componentId: row.componentId,
    severity: row.severity,
    status: row.status,
    startTime: row.startTime.toISOString(),
    endTime: row.endTime?.toISOString() ?? null,
    mttr: row.mttr,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    rca: row.rca
      ? {
          category: row.rca.category,
          fixApplied: row.rca.fixApplied,
          preventionSteps: row.rca.preventionSteps,
          incidentStart: row.rca.incidentStart.toISOString(),
          incidentEnd: row.rca.incidentEnd.toISOString(),
          submittedAt: row.rca.submittedAt.toISOString(),
        }
      : null,
  };
}
