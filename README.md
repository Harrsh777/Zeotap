# Incident Management System (IMS)

Full-stack system for ingesting high-volume **signals**, debouncing them into **incidents**, caching active state for the dashboard, and closing work only with a complete **Root Cause Analysis (RCA)**.

Product and API expectations are summarized in [`docs/CLIENT_SPEC.md`](docs/CLIENT_SPEC.md).

---

## Architecture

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

| Path | Behavior |
|------|----------|
| **Ingest** | `POST /api/signal` enqueues work; workers create **one Postgres incident per `componentId` per 10s window** and persist every raw signal in **MongoDB** linked to that incident. |
| **Active list** | `GET /api/incidents/active` reads Redis (`ims:active_incidents`); on miss it **rebuilds from PostgreSQL** and refreshes the cache. |
| **Close** | Transition to **CLOSED** requires a **complete RCA** (category, fix, prevention, valid timestamps). MTTR uses incident start and RCA end time. |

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

---

## Prerequisites

- **Node.js** 20 or newer
- **Docker Desktop** (or compatible engine) with **Compose v2**

---

## Run locally

All paths below assume you are in the **`ims-system`** directory (repository root for this app).

### 1. Start databases

```bash
docker compose up -d
```

Wait until services are healthy: **PostgreSQL** `5432`, **Redis** `6379`, **MongoDB** `27017`.

### 2. Install dependencies

From `ims-system/`:

```bash
npm run install:all
```

This installs root, `backend/`, and `frontend/` packages. Alternatively: run `npm install` in each of those three places yourself.

### 3. Configure the backend

```bash
cd backend
cp .env.example .env
```

On Windows (PowerShell or CMD):

```powershell
cd backend
copy .env.example .env
```

Edit **`.env`** if your Docker ports or credentials differ from the defaults in `.env.example`.

### 4. Database schema

```bash
cd backend
npx prisma generate
npx prisma migrate dev
```

Use a migration name when prompted the first time (e.g. `init`), or rely on your existing migration history.

### 5. Start the API and worker

The dev server runs the HTTP API and BullMQ worker together.

```bash
cd backend
npm run dev
```

API base URL: **http://localhost:4000**  
Check **http://localhost:4000/health** once dependencies are up.

### 6. Start the UI

In a **second** terminal:

```bash
cd frontend
npm run dev
```

App: **http://localhost:5173**

In development, Vite proxies `/api`, `/health`, and `/metrics` to `http://localhost:4000` (see `frontend/vite.config.ts`). For a custom API origin, set **`VITE_API_URL`** in `frontend/.env` (optional).

---

## Environment variables (backend)

| Variable | Required | Description |
|----------|----------|-------------|
| `DATABASE_URL` | Yes | PostgreSQL connection string (matches Docker Compose by default). |
| `REDIS_URL` | Yes | Redis URL for BullMQ and the active-incidents cache. |
| `MONGODB_URI` | Yes | MongoDB connection string for raw signals. |
| `PORT` | No | HTTP port (default **4000**). |
| `NODE_ENV` | No | Typical values: `development`, `production`. |
| `SIGNAL_RATE_LIMIT_RPS` | No | Max `POST /api/signal` requests per second (1s window). Default **100**. Set to **0** to disable (e.g. load testing). |

---

## Root npm scripts

From **`ims-system/`**:

| Script | Purpose |
|--------|---------|
| `npm run install:all` | Install dependencies for root, backend, and frontend. |
| `npm run docker:up` | `docker compose up -d` |
| `npm run docker:down` | `docker compose down` |
| `npm run dev:backend` | Start backend dev server from repo root. |
| `npm run dev:frontend` | Start frontend dev server from repo root. |
| `npm test` | Run backend unit tests. |

---

## Production-style builds (optional)

```bash
cd backend && npm run build && npm run start
```

```bash
cd frontend && npm run build && npm run preview
```

For production, point the UI at the real API (e.g. `VITE_API_URL`) and serve the built static assets behind your reverse proxy.

---

## API reference

| Method | Path | Purpose |
|--------|------|---------|
| GET | `/health` | Dependency checks (Redis, MongoDB, Postgres). |
| POST | `/api/signal` | Ingest `{ componentId, message, severity }` (queued). |
| GET | `/api/incidents/active` | Active incidents (cache-backed). |
| GET | `/api/incidents/:id` | Incident detail + RCA. |
| PATCH | `/api/incidents/:id/status` | Lifecycle updates (CLOSED requires complete RCA). |
| POST | `/api/incidents/:id/rca` | Create or update RCA. |

---

## Backpressure and resilience

- **Queue-bound ingest:** Under load, work accumulates in **Redis/BullMQ** instead of blocking the API on database writes. Tune Redis memory and job retention (`removeOnComplete` / `removeOnFail`) for production.
- **Workers:** Default concurrency is **20**; align with DB pool sizes and Mongo write capacity when scaling.
- **Retries:** Jobs use multiple attempts with exponential backoff for transient failures.
- **Rate limiting:** `POST /api/signal` is rate-limited (configurable via `SIGNAL_RATE_LIMIT_RPS`).
- **Cache:** If Redis is unavailable or cold, active incidents are **rebuilt from Postgres** at higher latency.

---

## Tests

```bash
cd backend
npm test
```

---

## Simulation scripts

From **`ims-system/`** (with the API running):

```bash
# Many concurrent accepts (adjust count / URL)
node scripts/simulate-resilience.mjs burst --count=1000 --base=http://localhost:4000

# Debounce behavior: many signals, bounded incidents per component per window
node scripts/burst-debounce-test.mjs 50 --base http://localhost:4000

# Optional chaos-style probes (Docker; API may error until dependencies recover)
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
