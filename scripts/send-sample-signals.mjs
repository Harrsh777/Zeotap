#!/usr/bin/env node
/**
 * Sends mock signals from mock-stack-failure.json to the ingestion API.
 * Usage: node scripts/send-sample-signals.mjs [--base http://localhost:4000]
 */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = dirname(fileURLToPath(import.meta.url));
const base =
  process.argv.find((a) => a.startsWith("--base="))?.split("=")[1] ??
  process.argv[process.argv.indexOf("--base") + 1] ??
  "http://localhost:4000";

const raw = readFileSync(join(__dirname, "mock-stack-failure.json"), "utf8");
const { signals } = JSON.parse(raw);

for (const body of signals) {
  const res = await fetch(`${base.replace(/\/$/, "")}/api/signal`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    console.error("Failed", body.componentId, await res.text());
    process.exit(1);
  }
  console.log("Accepted:", body.componentId, body.severity);
}

console.log("Done. Check MongoDB collection signals and Postgres incidents.");
