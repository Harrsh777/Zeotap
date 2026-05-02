import type { Redis } from "ioredis";
import type { Incident, IncidentStatus } from "@prisma/client";
import { prisma } from "../config/prisma.js";

/** Redis key for the active-incidents list used by the dashboard hot path. */
export const ACTIVE_INCIDENTS_CACHE_KEY = "ims:active_incidents";

const SEVERITY_ORDER: Record<string, number> = {
  P0: 0,
  P1: 1,
  P2: 2,
  P3: 3,
};

export type CachedIncidentSummary = {
  id: string;
  componentId: string;
  severity: string;
  status: IncidentStatus;
  startTime: string;
  updatedAt: string;
};

export function sortIncidentsBySeverity<T extends { severity: string }>(rows: T[]): T[] {
  return [...rows].sort(
    (a, b) => (SEVERITY_ORDER[a.severity] ?? 99) - (SEVERITY_ORDER[b.severity] ?? 99),
  );
}

function toSummary(inc: Incident): CachedIncidentSummary {
  return {
    id: inc.id,
    componentId: inc.componentId,
    severity: inc.severity,
    status: inc.status,
    startTime: inc.startTime.toISOString(),
    updatedAt: inc.updatedAt.toISOString(),
  };
}

export class ActiveIncidentsCache {
  constructor(private readonly redis: Redis) {}

  async getCachedList(): Promise<CachedIncidentSummary[] | null> {
    const raw = await this.redis.get(ACTIVE_INCIDENTS_CACHE_KEY);
    if (raw == null) {
      return null;
    }
    try {
      const parsed = JSON.parse(raw) as CachedIncidentSummary[];
      return sortIncidentsBySeverity(parsed);
    } catch {
      return null;
    }
  }

  private async writeList(list: CachedIncidentSummary[]): Promise<void> {
    await this.redis.set(ACTIVE_INCIDENTS_CACHE_KEY, JSON.stringify(sortIncidentsBySeverity(list)));
  }

  async rebuildFromDatabase(): Promise<CachedIncidentSummary[]> {
    const rows = await prisma.incident.findMany({
      where: { NOT: { status: "CLOSED" } },
    });
    const list = sortIncidentsBySeverity(rows.map(toSummary));
    await this.writeList(list);
    return list;
  }

  async upsertFromIncidentRow(inc: Incident): Promise<void> {
    if (inc.status === "CLOSED") {
      await this.removeById(inc.id);
      return;
    }
    let list = await this.getCachedList();
    if (!list) {
      list = await this.rebuildFromDatabase();
    }
    const merged = list.filter((x) => x.id !== inc.id);
    merged.push(toSummary(inc));
    await this.writeList(merged);
  }

  async removeById(id: string): Promise<void> {
    const list = await this.getCachedList();
    if (!list) {
      return;
    }
    await this.writeList(list.filter((x) => x.id !== id));
  }

  async hydrateFromDbById(id: string): Promise<void> {
    const inc = await prisma.incident.findUnique({ where: { id } });
    if (!inc) {
      return;
    }
    await this.upsertFromIncidentRow(inc);
  }
}
