#!/usr/bin/env node
/**
 * Load and optional chaos simulation for the IMS API (burst ingest + dependency probes).
 *
 * Usage:
 *   node scripts/simulate-resilience.mjs burst [--count=1000] [--base=http://localhost:4000]
 *   node scripts/simulate-resilience.mjs chaos [--base=http://localhost:4000]
 *
 * burst: concurrent POST /api/signal (default 1000) — watch API + worker throughput.
 * chaos: optional Docker Compose stop/start for postgres + redis while probing the API
 *        (requires Docker, run from repo root context; script cwd should be ims-system).
 */
import { execFileSync, spawnSync } from "node:child_process";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = join(__dirname, "..");

function parseArgs(argv) {
  const baseArg = argv.find((a) => a.startsWith("--base="))?.split("=")[1];
  const baseIdx = argv.indexOf("--base");
  const base = baseArg ?? (baseIdx >= 0 ? argv[baseIdx + 1] : null) ?? "http://localhost:4000";
  const countArg = argv.find((a) => a.startsWith("--count="))?.split("=")[1];
  const count = parseInt(countArg ?? "1000", 10);
  return { base: base.replace(/\/$/, ""), count };
}

function hasDockerCompose() {
  const r = spawnSync("docker", ["compose", "version"], { encoding: "utf8" });
  return r.status === 0;
}

function compose(args) {
  execFileSync("docker", ["compose", ...args], { cwd: REPO_ROOT, stdio: "inherit" });
}

async function burst(base, count) {
  const url = `${base}/api/signal`;
  const t0 = performance.now();
  /** One component → debounce collapses to one Incident per 10s window; still N Mongo signal docs. */
  const body = {
    componentId: "SIM_BURST_COMPONENT",
    message: "Resilience simulation burst",
    severity: "P2",
  };

  const requests = Array.from({ length: count }, (_, i) =>
    fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...body, message: `${body.message} #${i}` }),
    }),
  );

  const settled = await Promise.allSettled(requests);
  const ms = Math.round(performance.now() - t0);
  const results = settled.map((s) => (s.status === "fulfilled" ? s.value : null));
  const networkErrors = settled.filter((s) => s.status === "rejected").length;
  const ok = results.filter((r) => r?.ok).length;
  const httpFail = results.filter((r) => r && !r.ok).length;
  const fail = networkErrors + httpFail;
  const statuses = [...new Set(results.filter((r) => r && !r.ok).map((r) => r.status))];

  console.log(
    `Burst: ${count} POSTs in ${ms}ms — HTTP OK: ${ok}, HTTP error responses: ${httpFail}, network errors: ${networkErrors}`,
  );
  if (statuses.length) {
    console.log("Non-OK status codes:", statuses.join(", "));
  }
  if (fail > 0) {
    process.exitCode = 1;
  }
}

async function probe(base, label) {
  const healthUrl = `${base}/health`;
  const dashUrl = `${base}/api/incidents/active`;
  try {
    const [h, d] = await Promise.all([fetch(healthUrl), fetch(dashUrl)]);
    console.log(`  [${label}] GET /health → ${h.status}, GET /api/incidents/active → ${d.status}`);
  } catch (e) {
    console.log(`  [${label}] probe error:`, e instanceof Error ? e.message : e);
  }
}

async function chaos(base) {
  if (!hasDockerCompose()) {
    console.error("docker compose not available; run burst only or install Docker.");
    process.exit(1);
  }

  console.log("\n--- Chaos: baseline ---");
  await probe(base, "baseline");

  console.log("\n--- Stopping PostgreSQL (RDBMS failure) ---");
  compose(["stop", "postgres"]);
  await probe(base, "postgres down");

  console.log("\n--- Starting PostgreSQL ---");
  compose(["start", "postgres"]);
  await new Promise((r) => setTimeout(r, 3000));
  await probe(base, "postgres up");

  console.log("\n--- Stopping Redis (queue + cache failure) ---");
  compose(["stop", "redis"]);
  await probe(base, "redis down");

  console.log("\n--- Starting Redis ---");
  compose(["start", "redis"]);
  await new Promise((r) => setTimeout(r, 2000));
  await probe(base, "redis up");

  console.log("\nChaos sequence finished. Verify API/worker logs for retries and recovery.");
}

const mode = process.argv[2] ?? "burst";
const rest = process.argv.slice(3);
const { base, count } = parseArgs(rest);

if (mode === "burst") {
  await burst(base, count);
} else if (mode === "chaos") {
  await chaos(base);
} else {
  console.error("Unknown mode:", mode, "(use: burst | chaos)");
  process.exit(1);
}
