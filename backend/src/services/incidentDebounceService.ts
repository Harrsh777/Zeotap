import { randomUUID } from "node:crypto";
import type { Redis } from "ioredis";
import { prisma } from "../config/prisma.js";
import { recordFailedDbWrite, recordIncidentCreated } from "../metrics/throughput.js";
import { retry } from "../utils/retry.js";

/** Window from first signal in a burst: one Postgres incident per component. */
export const INCIDENT_DEBOUNCE_TTL_SEC = 10;

const debounceKey = (componentId: string) => `ims:incident_debounce:${componentId}`;

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Redis SET NX + TTL ensures one incident id per component for 10s across concurrent workers.
 * All signals in that window link to the same incident row.
 */
export type DebounceHooks = {
  onNewIncident?: (incidentId: string) => Promise<void>;
};

export async function resolveIncidentIdForSignal(
  redis: Redis,
  input: { componentId: string; severity: string; receivedAt: Date },
  hooks?: DebounceHooks,
): Promise<string> {
  const k = debounceKey(input.componentId);

  for (let attempt = 0; attempt < 12; attempt++) {
    const cached = await redis.get(k);
    if (cached) {
      return cached;
    }

    const newId = randomUUID();
    const setResult = await redis.set(k, newId, "EX", INCIDENT_DEBOUNCE_TTL_SEC, "NX");

    if (setResult === "OK") {
      try {
        await retry(() =>
          prisma.incident.create({
            data: {
              id: newId,
              componentId: input.componentId,
              severity: input.severity,
              status: "OPEN",
              startTime: input.receivedAt,
            },
          }),
        );
        recordIncidentCreated();
        await hooks?.onNewIncident?.(newId);
        return newId;
      } catch (err) {
        recordFailedDbWrite();
        await redis.del(k);
        throw err;
      }
    }

    await sleep(20 + attempt * 15);
  }

  throw new Error(`debounce: could not resolve incident for ${input.componentId}`);
}
