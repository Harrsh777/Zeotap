# Incident Management System (IMS)

This repo was built for an **engineering assignment**: show how I’d design an incident pipeline end-to-end—**scalability, async boundaries, and a clear source of truth**—not ship a production SaaS. Product expectations live in [`docs/CLIENT_SPEC.md`](docs/CLIENT_SPEC.md).

The stack ingests noisy **signals**, debounces them into **incidents**, keeps a hot cache for the dashboard, and only allows **CLOSED** when an RCA is complete.

---

## Architecture

The diagram below is the **steady-state mental model** after a few iterations (early drafts had fewer boxes; the ingest path stayed: accept → queue → worker → stores). Mermaid is tidy on purpose so reviewers can scan it fast—it’s not pretending I drew it on a napkin first.

```mermaid
flowchart TB
  subgraph clients[Clients]
    UI[React dashboard]
    Scripts[Load / simulation scripts]
  end

  subgraph api[API — Express]
    RL[Rate limiter]
    SIG[POST /api/signal]
    INC[Incidents + RCA REST]
    RL --> SIG
  end

  subgraph async[Async processing]
    Q[BullMQ — signalQueue]
    W[Workers concurrency 20]
    DEB[Debounce — Redis SET NX + 10s TTL per componentId]
    Q --> W
    W --> DEB
  end

  subgraph data[Data stores]
    PG[(PostgreSQL — incidents + RCA)]
    MG[(MongoDB — raw signals)]
    RD[(Redis — BullMQ + active incident cache)]
  end

  UI --> INC
  Scripts --> SIG
  SIG --> Q
  INC --> PG
  INC --> RD
  DEB --> PG
  W --> MG
  Q --> RD
  DEB --> RD
```

| Path | What actually happens |
|------|------------------------|
| **Ingest** | `POST /api/signal` pushes work to BullMQ. Workers collapse traffic to **one new Postgres incident per `componentId` per 10s window** and dump every raw payload into **MongoDB** for audit / drill-down. |
| **Active list** | `GET /api/incidents/active` hits Redis (`ims:active_incidents`); cache miss → **rebuild from Postgres** then fill Redis (slower path, but consistent). |
| **Close** | **CLOSED** needs a full RCA. MTTR = incident **start** (first signal) → **RCA submit** time (`submitted_at`), not the “incident end” datetime on the form. |

**Why Redis for both queue and cache:** One operational dependency to run locally (Docker), and the same store powers BullMQ, debounce keys, and the active-incident snapshot. **Tradeoff:** Redis becomes a single point of pressure—if it’s unhappy, queue + cache + debounce all hurt together.

---

## Tech stack

| Layer | Technology |
|-------|------------|
| API | Node.js 20+, TypeScript, Express |
| Queue | BullMQ + Redis |
| Signals (audit / volume) | MongoDB |
| Source of truth | PostgreSQL (Prisma) |
| Hot cache | Redis (ioredis) |
| UI | React, Vite, Tailwind, Axios |

I stayed on **Node + TypeScript** so the API, worker, and shared types live in one ecosystem; **Prisma** over raw SQL for speed of iteration on the schema.

---

## Prerequisites

- **Node.js** 20 or newer
- **Docker Desktop** (or compatible engine) with **Compose v2**

---

## Run locally

Working directory: **`ims-system`** (app root).  
Shell note: **`npm` commands are the same in bash, PowerShell, and cmd**—only copy/env snippets differ on Windows (see step 3).

### 1. Start databases

```bash
docker compose up -d
```

Wait until **PostgreSQL** `5432`, **Redis** `6379`, **MongoDB** `27017` are up.

### 2. Install dependencies

```bash
npm run install:all
```

That installs root, `backend/`, and `frontend/`, or install each package yourself.

### 3. Configure the backend

```bash
cd backend
cp .env.example .env
```

Windows:

```powershell
cd backend
copy .env.example .env
```

Edit **`.env`** if ports or credentials differ from `.env.example`.

### 4. Database schema

```bash
cd backend
npx prisma generate
npx prisma migrate dev
```

First run: pick a migration name (e.g. `init`) or use existing migrations.

### 5. API + worker

```bash
cd backend
npm run dev
```

API: **http://localhost:4000** — smoke **http://localhost:4000/health** after deps are healthy.

### 6. UI

Second terminal:

```bash
cd frontend
npm run dev
```

App: **http://localhost:5173**  
Vite proxies `/api`, `/health`, `/metrics` to the backend (`frontend/vite.config.ts`). Optional: **`VITE_API_URL`** in `frontend/.env` for a non-default API origin.

---

## Environment variables (backend)

| Variable | Required | Description |
|----------|----------|-------------|
| `DATABASE_URL` | Yes | PostgreSQL (Docker defaults in `.env.example`). |
| `REDIS_URL` | Yes | BullMQ + active-incident cache + timeseries hot path. |
| `MONGODB_URI` | Yes | Raw signals + timeseries bucket collection. |
| `PORT` | No | HTTP port (default **4000**). |
| `NODE_ENV` | No | e.g. `development`, `production`. |
| `SIGNAL_RATE_LIMIT_RPS` | No | Cap on `POST /api/signal` per second (1s window). Default **100**. Set **0** to turn off (load tests). |

---

## Root npm scripts

From **`ims-system/`**:

| Script | Purpose |
|--------|---------|
| `npm run install:all` | Install root, backend, frontend. |
| `npm run docker:up` / `docker:down` | Compose helpers. |
| `npm run dev:backend` / `dev:frontend` | Dev servers from repo root. |
| `npm test` | Backend unit tests (`cd backend && npm test`). |

---

## Production-style builds (optional)

```bash
cd backend && npm run build && npm run start
```

```bash
cd frontend && npm run build && npm run preview
```

For real deploys, set **`VITE_API_URL`** and put the static build behind your proxy.

---

## API reference

| Method | Path | Purpose |
|--------|------|---------|
| GET | `/health` | Redis, MongoDB, Postgres checks. |
| POST | `/api/signal` | Ingest signal (queued). |
| GET | `/api/incidents/active` | Active incidents (cache-backed). |
| GET | `/api/incidents/:id` | Detail + RCA. |
| PATCH | `/api/incidents/:id/status` | Lifecycle (CLOSED needs RCA). |
| POST | `/api/incidents/:id/rca` | Upsert RCA. |
| GET | `/metrics/timeseries` | Per-component signal counts (1h / 24h ranges). |

---

## Backpressure & resilience (how it behaves under load)

- **Queue first:** The HTTP handler tries not to do heavy writes inline—work piles up in **BullMQ** when Postgres/Mongo can’t keep up. That’s the main backpressure lever; tune Redis memory and job retention (`removeOnComplete` / `removeOnFail`) before you pretend this is production-grade.
- **Workers:** Concurrency defaults to **20**; bumping it without widening DB pools just moves the bottleneck.
- **Retries:** Jobs retry with backoff on transient failures—not a guarantee of exactly-once semantics everywhere.
- **Rate limit vs “10k signals/sec”:** The spec talks about **burst resilience** on the processing side; the **HTTP layer defaults to 100 req/s** so you don’t accidentally DOS yourself while developing. For local soak tests, set `SIGNAL_RATE_LIMIT_RPS=0`. **Tradeoff:** real 10k RPS at the edge would need horizontal API replicas + a shared limiter story—out of scope here.
- **Active cache:** If Redis is down or cold, we fall back to Postgres for the active list—correct but slower.

---

## Limitations (intentional gaps)

- **Timeseries:** There *is* a `/metrics/timeseries` path—minute buckets in **Redis** with **Mongo** as backing store for rollups. It’s **not** Prometheus/Grafana/Cortex; good enough for the assignment dashboard, not a fleet-wide observability platform.
- **No separate “aggregations sink” product:** The spec mentions time-series aggregations as a layer—we implemented a minimal version instead of a second dedicated pipeline.
- **Single-region, single compose file:** No K8s manifests, no multi-AZ story.
- **Authn/z:** API is open on localhost; production would need tokens and likely per-tenant isolation.

---

## Known issues / TODOs / future work

- **Load testing:** Remember to disable or raise rate limits when simulating huge ingest.
- **Worker scaling:** Only one worker process in dev; horizontal workers need idempotent debounce + DB constraints verified under concurrency.
- **UI polish:** Functional first; accessibility and deep empty states are thin.
- **Docs drift:** If behavior changes, sync this README and `CLIENT_SPEC.md`.

---

## Tests

From **`ims-system/`**:

```bash
npm test
```

Or:

```bash
cd backend
npm test
```

**PowerShell:** same commands—no different syntax needed unless you’re chaining shell-specific operators.

---

## Manual verification (PowerShell)

Use these with the **backend running** (`npm run dev` in `backend/`, default **http://localhost:4000**). Confirm results in the UI (**http://localhost:5173**) or **`GET http://localhost:4000/api/incidents/active`** (browser or another terminal).

### 1. Basic signal (sanity check)

```powershell
Invoke-RestMethod -Uri "http://localhost:4000/api/signal" `
  -Method Post `
  -ContentType "application/json" `
  -Body '{"componentId":"CACHE_CLUSTER_01","severity":"P2","message":"Basic test signal"}'
```

### 2. Debounce (same component, rapid fire)

**Expect:** roughly **one** incident for `CACHE_CLUSTER_01` in the current debounce window (10s), not twenty—workers collapse bursts per component.

```powershell
1..20 | ForEach-Object {
  Invoke-RestMethod -Uri "http://localhost:4000/api/signal" `
    -Method Post `
    -ContentType "application/json" `
    -Body '{"componentId":"CACHE_CLUSTER_01","severity":"P2","message":"Debounce test"}'
}
```

### 3. Multiple components (distinct incidents)

**Expect:** **three** incidents (one per component), assuming names don’t collide with existing open incidents.

```powershell
$components = @("CACHE_CLUSTER_01", "RDBMS_MAIN", "API_GATEWAY")

foreach ($c in $components) {
  Invoke-RestMethod -Uri "http://localhost:4000/api/signal" `
    -Method Post `
    -ContentType "application/json" `
    -Body "{`"componentId`":`"$c`",`"severity`":`"P1`",`"message`":`"Multi component test`"}"
}
```

If you already had incidents from steps 1–2, total active count reflects **all** open rows—reset Postgres/Mongo or close incidents if you need a clean count.

---

## Simulation scripts

With the API running, from **`ims-system/`**:

```bash
node scripts/simulate-resilience.mjs burst --count=1000 --base=http://localhost:4000
node scripts/burst-debounce-test.mjs 50 --base http://localhost:4000
node scripts/simulate-resilience.mjs chaos --base=http://localhost:4000
```

---

## Repository layout

```
ims-system/
  backend/       API, Prisma, BullMQ workers
  frontend/      Vite + React dashboard
  docs/          Product specification (CLIENT_SPEC.md)
  scripts/       Load and resilience helpers
```

---

## License

Use and distribution terms are defined by the project owner.
