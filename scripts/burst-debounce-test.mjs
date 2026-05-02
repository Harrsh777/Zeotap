#!/usr/bin/env node
/**
 * Fire N quick POSTs for the same componentId to verify debouncing:
 * - Mongo `signals`: N documents
 * - Postgres `incidents`: 1 row (within 10s window)
 *
 * Usage: node scripts/burst-debounce-test.mjs [count] [--base http://localhost:4000]
 */
const args = process.argv.slice(2);
const baseArg = args.find((a) => a.startsWith("--base="))?.split("=")[1];
const baseIdx = args.indexOf("--base");
const base = baseArg ?? (baseIdx >= 0 ? args[baseIdx + 1] : null) ?? "http://localhost:4000";
const count = parseInt(args.find((a) => !a.startsWith("--")) ?? "10", 10);

const url = `${base.replace(/\/$/, "")}/api/signal`;
const body = {
  componentId: "CACHE_CLUSTER_01",
  message: "Cache miss spike burst",
  severity: "P2",
};

const requests = Array.from({ length: count }, () =>
  fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  }),
);

const results = await Promise.all(requests);
const failed = results.filter((r) => !r.ok);
if (failed.length) {
  console.error("Some requests failed:", failed.map((r) => r.status));
  process.exit(1);
}
console.log(`Sent ${count} accepts. Check worker logs for "Processing signal..." and DB counts.`);
