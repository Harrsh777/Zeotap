# Engineering Challenge: Mission-Critical Incident Management System (IMS)

**Purpose:** Single source of truth for what the client expects. Use this when designing APIs, data models, and the UI.

## 1. Overview

Build a resilient **Incident Management System (IMS)** that monitors a complex distributed stack (APIs, MCP Hosts, Distributed Caches, Async Queues, RDBMS, NoSQL) and manages failure mediation workflow.

In production, **signals** (errors / latency spikes) arrive at high volume. The system must:

- Ingest signals intelligently
- Process and store them
- Alert the right responders
- Provide a **workflow-driven UI** to track incidents to **Closed** with mandatory **Root Cause Analysis (RCA)**

## 2. Technical Architecture

### A. Ingestion & In-Memory Processing (Producer)

| Requirement | Detail |
|-------------|--------|
| Signal ingestion | High-throughput; choose appropriate protocol and formats |
| Memory / bursts | Handle bursts up to **~10,000 signals/sec** without crashing if persistence is slow (backpressure, buffering, queues) |
| Debouncing | If **100 signals** for the same **Component ID** (e.g. `CACHE_CLUSTER_01`) arrive within **10 seconds**, create **one Work Item**; link all 100 signals in **NoSQL** |

### B. Distribution & Persistence (Storage)

| Layer | Role |
|-------|------|
| **Data lake sink** | High-volume raw error payloads; audit log; must be queryable |
| **Source of truth** | Structured Work Items + RCA; **transactional** state transitions |
| **Hot-path cache** | Real-time dashboard state; avoid hitting SoT on every UI refresh |
| **Aggregations sink** | Time-series aggregations |

### C. Workflow Engine (Design Patterns)

- **Alerting strategy:** Different component failures → different alert severities (e.g. P0 RDBMS, P2 Cache). Use a **strategy** (or equivalent) pattern to swap alerting logic.
- **Work item state:** Lifecycle **OPEN → INVESTIGATING → RESOLVED → CLOSED** with an appropriate **state** pattern for transitions.

## 3. Functional Requirements

### Backend

1. **Async processing** end-to-end.
2. **Mandatory RCA:** Reject transition to **CLOSED** if RCA is missing or incomplete.
3. **MTTR:** Auto-calculate Mean Time To Repair from **start_time** (first signal) to **end_time** (RCA submission).

### Incident Dashboard (UI)

Simple, responsive frontend (React / Vue / HTMX):

- **Live feed:** Active incidents sorted by severity.
- **Incident detail:** Click incident → raw signals (from NoSQL) + current status.
- **RCA form:** Incident start/end (datetime), root cause category (dropdown), fix applied & prevention (text areas).

## 4. Technical Constraints & Resilience

- **Concurrency:** Modern concurrency primitives.
- **Rate limiting** on ingestion API (avoid cascading failures).
- **Observability:** `/health` endpoint; print **signals/sec** to console every **5 seconds**.

## 5. Evaluation Rubric (Weights)

| Category | Weight |
|----------|--------|
| Concurrency & scaling | 10% |
| Data handling | 20% |
| LLD / code quality | 20% |
| UI/UX & integration | 20% |
| Resilience & testing | 10% |
| Documentation | 10% |
| Tech stack design | 10% |

## 6. Submission Guidelines

1. Monorepo with `/backend` and `/frontend`.
2. **README.md:** Architecture diagram, Docker Compose setup, **how backpressure was handled**.
3. **Sample data:** Script or JSON mocking a failure across the stack (e.g. RDBMS outage then MCP failure).
4. **Prompts/spec/plans:** Check in all markdowns and prompts used to build the repo.
5. Bonus: creative additions.

## 7. Mental Model (Pipeline)

**Signal → Queue → Worker → DB → Cache → UI**

One line: *A system that receives massive error events → groups them → tracks incidents → lets engineers resolve them.*
