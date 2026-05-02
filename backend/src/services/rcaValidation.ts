import type { Rca } from "@prisma/client";

export function isRcaComplete(rca: Rca): boolean {
  const cat = rca.category?.trim() ?? "";
  const fix = rca.fixApplied?.trim() ?? "";
  const prev = rca.preventionSteps?.trim() ?? "";
  if (cat.length === 0 || fix.length === 0 || prev.length === 0) {
    return false;
  }
  return (
    !Number.isNaN(rca.incidentStart.getTime()) && !Number.isNaN(rca.incidentEnd.getTime())
  );
}

/** MTTR in seconds: first signal (incident start) → RCA submission time. */
export function computeMttrSeconds(incidentStartTime: Date, rcaSubmittedAt: Date): number {
  return Math.max(0, Math.round((rcaSubmittedAt.getTime() - incidentStartTime.getTime()) / 1000));
}
