export function severityRank(severity: string): number {
  const order: Record<string, number> = { P0: 0, P1: 1, P2: 2, P3: 3 };
  return order[severity] ?? 99;
}

/** Aligns with component-based criticality: RDBMS-style incidents or P0/P1. */
export function isSevereIncident(i: { componentId: string; severity: string }): boolean {
  if (i.componentId.toUpperCase().includes("RDBMS")) return true;
  return severityRank(i.severity) <= severityRank("P1");
}
