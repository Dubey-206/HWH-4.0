# RunbookDrift (`HWH-4.0`) — End-to-End Engineering Summary

> **Repository:** `W:\Hackathons\HWH-4.0`
> **Current Git Branch:** `feature/shri-charan`
> **Document Purpose:** Complete chronological technical record from initial hackathon architecture through Windows migration audit, Corbel SRE UI integration, and gated implementation of **Live Debug Intelligence**, prepared for article generation.

---

## 1. Project Genesis & Core Thesis

**RunbookDrift** is a Hindsight-powered Site Reliability Engineering (SRE) incident response and operational intelligence platform built for the HWH-4.0 hackathon.

The project addresses a central limitation in stateless AI incident tools: **an LLM with the same prompt and model parameters behaves blindly unless it remembers what worked, what failed, and how the system evolved past outdated runbooks.**

RunbookDrift makes that difference tangible through:

1. **Dual-Bank Persistent Memory (Vectorize Hindsight Cloud):**
   - `service:{service_name}` — service-specific operational memory (incidents, fixes, failures, latency/queue lessons).
   - `postmortem_playbook` — cross-service postmortem knowledge distilled from real-world industry outages.
   - Isolated inside a single module (`backend/app/memory/hindsight_client.py`) using `HindsightMemoryAdapter` (`aretain`, `arecall`, `areflect`).
2. **Side-by-Side Memory Comparison (`POST /incidents/compare`):**
   - Runs **Stateless AI (No Historical Memory)** alongside **Hindsight-Enhanced AI (Historical Memory Enabled)** on the exact same incident input and model stack so judges and operators can directly compare generic advice vs. memory-grounded recommendations and harmful-action warnings.
3. **Runbook Drift Detection (`reflect()`):**
   - Compares static markdown runbooks (e.g., `demo/seed_data/runbook_checkout.md` / `RUNBOOK-CHK-04`) against accumulated operational memory to surface stale procedures and drift.
4. **Live Statuspage Feeds & Cached Offline Demo Mode:**
   - Integrates Statuspage feeds across **GitHub, Cloudflare, Supabase, and Vercel** (`demo/live_feed_snapshot.json` with 16 incidents across those 4 providers) plus deterministic offline replay (`DEMO_MODE=cached`, `demo/llm_cache.json` with 13 entries, `demo/snapshot_recalls.json` across 2 alerts, 10 services, and playbook recalls).

---

## 2. Original Baseline Architecture & Datasets

### 2.1 Technology Stack

| Layer | Technologies & Verified Versions | Manifest |
| --- | --- | --- |
| **Frontend** | Next.js `15.5.31` (`^15.1.0`), React `19.3.1` (`^19.0.0`), React DOM `19.3.1` (`^19.0.0`), TypeScript `5.9.3` (`^5.7.2`), Tailwind CSS `4.3.5` (`^4.0.0`), `lucide-react 0.469.0` | `frontend/package.json` & `frontend/package-lock.json` |
| **Backend** | Python (`requires-python = ">=3.11"`), FastAPI (`>=0.115.0`), Uvicorn (`>=0.32.0`), Pydantic (`>=2.9.0`), Pydantic Settings (`>=2.6.0`), SQLModel (`>=0.0.22`), HTTPX (`>=0.27.0`), Groq SDK (`>=0.13.0`), Hindsight Client (`>=0.4.0`), `python-dotenv` (`>=1.0.1`) | `backend/pyproject.toml` |
| **AI Inference (`GroqJSONClient`)** | Primary model `openai/gpt-oss-120b`, fallback `qwen/qwen3-32b`, 4-model cascade (including `qwen/qwen3.8-27b`, `openai/gpt-oss-20b`), `<think>` tag stripping, 1 JSON repair retry, `RateLimitError` backoff | `backend/app/ai/llm.py` |
| **Persistent Memory** | Vectorize Hindsight Cloud (`hindsight_client`) wrapped in `HindsightMemoryAdapter` | `backend/app/memory/hindsight_client.py` |
| **Local Storage** | SQLite + SQLModel | `backend/app/db.py` |

### 2.2 Baseline Seed & Snapshot Datasets

- **Historical Seed Incidents:** `demo/seed_data/past_incidents.json` (`8` incidents).
- **Real-World Postmortems:** `demo/seed_data/real_postmortems.json` (`6` incidents covering **GitLab, AWS S3, GitHub MySQL, Cloudflare WAF, Cloudflare BGP, and Discord ScyllaDB**).
- **Demo Alert Presets:** `demo/seed_data/demo_alerts.json` (`2` presets: `ALERT-LIVE-001`, `ALERT-LIVE-002`).
- **Sample Runbook:** `demo/seed_data/runbook_checkout.md` (`RUNBOOK-CHK-04`).
- **Cached Snapshots:**
  - `demo/llm_cache.json` (`13` cached LLM responses).
  - `demo/live_feed_snapshot.json` (`16` Statuspage incidents across GitHub, Cloudflare, Supabase, Vercel).
  - `demo/snapshot_recalls.json` (`2` alerts, `10` services, and `postmortem_playbook`).

### 2.3 Baseline Verification Rule

- `backend/tests/test_api_and_pipeline.py` enforces **Hindsight SDK single-file isolation** (`test_hindsight_sdk_isolated_to_single_file`), verifying across `6` baseline tests that `hindsight_client` is imported nowhere outside `backend/app/memory/hindsight_client.py`.

---

## 3. Chronological Engineering Progression

### Stage A — Read-Only Windows Migration Audit & Environment Setup

After migrating the codebase from its prior environment to Windows (`W:\Hackathons\HWH-4.0`), a strict read-only inspection uncovered several OS and runtime blockers before dependencies were installed:

1. **Missing `.env` File:** Only `.env.example` existed (`HINDSIGHT_API_KEY`, `HINDSIGHT_BASE_URL`, `GROQ_API_KEY`, `GROQ_MODEL`, `GROQ_FALLBACK_MODEL`, `DEMO_MODE`, `NEXT_PUBLIC_API_URL`), meaning live Groq and Hindsight Cloud calls were unconfigured without user-supplied keys, whereas `DEMO_MODE=cached` enabled offline demo operation.
2. **POSIX Tooling (`Makefile`):** Existing automation targets (`dev`, `seed`, `freeze-demo`, `demo-cached`, `test`) assumed POSIX shell syntax rather than Windows PowerShell 5.1.
3. **PowerShell Execution Policy & `npm.ps1`:** Running `npm` directly in Windows PowerShell failed on `npm.ps1` policy checks; `npm.cmd` executed cleanly.
4. **Python 3.14.4 vs. Python 3.13.14 ABI Compatibility:** Global Python `3.14.4` hit an ABI mismatch with `pydantic_core`; creating `backend\.venv` with **Python `3.13.14`** resolved backend installation cleanly.
5. **Fresh Dependency Installation:** Populated `backend\.venv` and `frontend\node_modules` without altering project source contracts.

---

### Stage B — Corbel Design System & shadcn Structure Integration

To establish a cohesive enterprise SRE UI foundation without sacrificing Tailwind v4 + Next.js App Router conventions:

- **Added shadcn/Tailwind Utilities:**
  - `frontend/components.json`
  - `frontend/lib/utils.ts`
  - Installed UI dependencies in `frontend/package.json`: `motion` (`^15.0.3`), `clsx` (`^2.1.1`), `tailwind-merge` (`^3.7.3`).
- **Integrated & Adapted Corbel Dashboard Component:**
  - Created `frontend/components/ui/corbel-sales-dashboard.tsx`, resolved a multiline CSV regex/join issue, and adapted subheadings toward SRE observability.
- **Reskinned Existing RunbookDrift Views:**
  - Updated `frontend/app/layout.tsx`, `frontend/app/globals.css`, `frontend/app/page.tsx`, and existing workflow components (`AlertInput.tsx`, `CompareView.tsx`, `DriftModal.tsx`, `MemoryPanel.tsx`, `OutcomeBar.tsx`) while preserving Triage, Feed, Drift, Banks, Settings, and Memory Impact (`POST /incidents/compare`) behavior.

---

### Stage C — Live Debug Intelligence (Major Module, Gates 1–3 on `feature/shri-charan`)

Rather than bolting unauthenticated log dumping onto existing Statuspage feeds, **Live Debug Intelligence** was designed and built through three gated milestones strictly on branch `feature/shri-charan`, keeping Statuspage status monitoring and application-log monitoring cleanly separated.

#### Gate 1 — Security Foundation & Hardening
Built and verified first with dedicated security tests (`backend/tests/test_debug_security.py`):
- **Fail-Closed Token Configuration (`backend/app/config.py` & `.env.example`):**
  - Added `DEBUG_INGEST_TOKEN` placeholder in `.env.example` (`rbd_your_local_debug_token_change_me`) plus `require_configured_debug_token()` and `debug_token_configured` in `backend/app/config.py`.
  - No ephemeral fallback secret is exposed on unauthenticated endpoints; `/debug/security/status` returns HTTP `503` when `DEBUG_INGEST_TOKEN` is unset.
- **Two-Stage Secret & Prompt-Injection Redaction (`backend/app/debug/sanitizer.py`):**
  - Sanitizes sensitive patterns (tokens, credentials, keys, sensitive headers) before persistence, SSE streaming, UI rendering, Groq inference, or Hindsight storage.
  - Applies prompt-injection containment and acknowledges the documented residual risk that pattern-based redaction cannot guarantee 100% secret detection on arbitrary unknown formats.
- **Session Cookies, Revocation, CORS/CSRF & Rate Limiting (`backend/app/debug/security.py`):**
  - Session cookie `rbd_debug_session` (HttpOnly cookie authentication for browser UI and SSE streams—never placing tokens in URL query parameters or `NEXT_PUBLIC_*` env vars).
  - `jti`-based session revocation on logout (`/debug/auth/logout`) and configurable TTL (`debug_session_ttl_seconds = 3600`).
  - CSRF checks combining origin validation and `X-Requested-With: RunbookDrift`.
  - Single-process `SlidingWindowRateLimiter` (`debug_rate_limit_requests = 60`, `debug_rate_limit_window_seconds = 60`), documented as requiring shared/distributed rate limiting prior to multi-worker production deployment.
- **Read-Only Collector Boundaries & Disabled Process Wrapping (`backend/app/debug/collector_guard.py`):**
  - Enforces resolved workspace directory boundaries, path-traversal blocking, Windows reparse point (`FILE_ATTRIBUTE_REPARSE_POINT`) and symlink-chain protection, and sensitive-file exclusions.
  - **Process wrapping is completely disabled** in this release (`--wrap-cmd` disabled); no shell commands, restarts, code edits, or deployments execute automatically.
- **Payload & Batch Limits (`backend/app/config.py`):**
  - `debug_max_payload_bytes = 65536` (64 KB), `debug_max_batch_size = 50`, `debug_max_upload_bytes = 524288` (512 KB).

#### Gate 2 — Backend Processing Pipeline & Collector
Added `python-multipart>=0.0.12` to `backend/pyproject.toml` and implemented the modular backend pipeline without breaking existing endpoints or Hindsight isolation:

1. **Persistence Models (`backend/app/db.py`):**
   - Added SQLModel tables: `DebugProjectRow`, `DebugErrorGroupRow`, `DebugLogEventRow`, `DebugReportRow`, `DebugTimelineEventRow`.
2. **Typed Contracts (`backend/app/debug/schemas.py`):**
   - Normalized payloads for structured application logs, grouped errors, ranked hypotheses, timeline events, memory provenance, analytics, and exportable debug reports.
3. **Ingestion, Normalization & Deduplicated Grouping (`backend/app/debug/normalizer.py`, `backend/app/debug/store.py`):**
   - Validates and normalizes timestamps, service, environment, log level, exception type, message, stack trace, trace/request ID, and source file/line metadata (Python and Node.js error formats prioritized).
   - Groups duplicate/recurring events instead of storing duplicate log lines as redundant Hindsight memories.
4. **Live SSE Streaming (`backend/app/debug/stream.py`):**
   - `DebugEventBroadcaster` pushes sanitized real-time log and timeline events over cookie-authenticated `/debug/stream`.
5. **Groq Investigation + Hindsight Memory Integration (`backend/app/debug/investigator.py`, `backend/app/memory/hindsight_client.py`):**
   - Uses existing `GroqJSONClient` to generate ranked root-cause hypotheses with explicit separation of **confirmed facts**, **AI-generated hypotheses (with supporting/missing evidence & verification steps)**, **historical evidence**, and **recommended actions**.
   - Extends `HindsightMemoryAdapter` with `recall_for_debug_group()` (querying `service:{service_name}` and `postmortem_playbook` with real provenance) and deduplicated `retain_debug_outcome()` (retaining only operator-verified sanitized outcomes).
6. **REST & SSE Endpoints (`backend/app/routes/debug.py`, registered in `backend/app/main.py`):**
   - `POST /debug/auth/session`, `POST /debug/auth/logout`, `GET /debug/security/status`
   - `POST /debug/ingest`, `POST /debug/upload`
   - `GET /debug/stream`
   - `GET /debug/events`, `GET /debug/groups`, `GET /debug/groups/{group_id}`
   - `POST /debug/groups/{group_id}/investigate`, `POST /debug/groups/{group_id}/outcome`
   - `GET /debug/reports/{report_id}/export`
   - `GET /debug/analytics`, `GET|POST /debug/projects`
7. **Local Developer Collector (`collector/runbookdrift_collector.py`):**
   - Read-only, explicitly project-scoped incremental log tailer forwarding structured events to `/debug/ingest` with `DEBUG_INGEST_TOKEN` header auth (`--wrap-cmd` disabled).

#### Gate 3 — Frontend SRE Command Center Integration
Integrated Live Debug Intelligence into the dark Corbel workspace (`frontend/app/page.tsx` defaulted to `"dark"`, added `debug` tab in `PillTabs` and the Corbel dock) using zero extra UI chart/framework dependencies:

- `frontend/app/lib/debugApi.ts` — Cookie-authenticated fetch wrapper + authenticated `fetch` SSE stream consumer with `X-Requested-With: RunbookDrift` header (no URL tokens, no `NEXT_PUBLIC_*` secrets).
- `frontend/app/components/debug/DebugWorkspace.tsx` — Top bar controls (mode switcher for Application vs. Local Developer monitoring, service/environment/time-range filters, connection badge), KPI summary cards computed strictly from backend analytics, and responsive layout across desktop/tablet/mobile with loading, disconnected, error, and empty states.
- `frontend/app/components/debug/DebugCharts.tsx` — Analytics charts backed solely by `/debug/analytics` real backend data (and honest empty states when counts are zero/insufficient).
- `frontend/app/components/debug/LogExplorer.tsx` — Searchable, filterable, pause/resume live log explorer with severity badges, error grouping view, and expandable sanitized stack traces.
- `frontend/app/components/debug/InvestigationPanel.tsx` — Displays ranked root-cause hypotheses, supporting/missing evidence, recommended debugging steps, Hindsight citations with provenance, investigation timeline (`DebugTimelineEventRow`), and operator outcome retention feedback.
- `frontend/app/components/debug/DebugReportSheet.tsx` — Structured report viewer & export sheet (`/debug/reports/{report_id}/export`) clearly separating confirmed facts, AI hypotheses, historical evidence, and recommended actions.
- `frontend/app/components/debug/LocalCollectorModal.tsx` — Operator token session unlock (`POST /debug/auth/session`), project registration guidance, log upload, and exact read-only `collector/runbookdrift_collector.py` command builder.

---

## 4. Complete Modified & Created File Inventory (`feature/shri-charan`)

### Backend & Collector
- **Modified:**
  - `.env.example`
  - `backend/pyproject.toml`
  - `backend/app/config.py`
  - `backend/app/db.py`
  - `backend/app/memory/hindsight_client.py`
  - `backend/app/main.py`
- **Created:**
  - `backend/app/debug/__init__.py`
  - `backend/app/debug/sanitizer.py`
  - `backend/app/debug/security.py`
  - `backend/app/debug/collector_guard.py`
  - `backend/app/debug/schemas.py`
  - `backend/app/debug/normalizer.py`
  - `backend/app/debug/store.py`
  - `backend/app/debug/stream.py`
  - `backend/app/debug/investigator.py`
  - `backend/app/routes/debug.py`
  - `collector/runbookdrift_collector.py`
  - `backend/tests/test_debug_security.py`
  - `backend/tests/test_debug_intelligence.py`

### Frontend
- **Modified:**
  - `frontend/package.json` & `frontend/package-lock.json`
  - `frontend/app/layout.tsx`, `frontend/app/globals.css`, `frontend/app/page.tsx`
  - `frontend/app/components/{AlertInput,CompareView,DriftModal,MemoryPanel,OutcomeBar}.tsx`
- **Created:**
  - `frontend/components.json`
  - `frontend/lib/utils.ts`
  - `frontend/components/ui/corbel-sales-dashboard.tsx`
  - `frontend/app/lib/debugApi.ts`
  - `frontend/app/components/debug/DebugWorkspace.tsx`
  - `frontend/app/components/debug/DebugCharts.tsx`
  - `frontend/app/components/debug/LogExplorer.tsx`
  - `frontend/app/components/debug/InvestigationPanel.tsx`
  - `frontend/app/components/debug/DebugReportSheet.tsx`
  - `frontend/app/components/debug/LocalCollectorModal.tsx`

---

## 5. Verification Status & Remaining Live Prerequisites

### Verified Passing Checks
- **Backend Automated Test Suite (`pytest`):**
  - Command: `cd backend; .\.venv\Scripts\python.exe -m pytest -v`
  - Result: **`24 passed, 0 failed, 0 skipped`** in `5.57s` (`1` Starlette `httpx` deprecation warning):
    - `6` tests in `backend/tests/test_api_and_pipeline.py` (including Hindsight single-file isolation).
    - `11` tests in `backend/tests/test_debug_security.py` (auth/session cookies, CSRF, redaction, prompt injection containment, path traversal & symlink checks, disabled process wrapping, oversized payloads, rate limiting).
    - `7` tests in `backend/tests/test_debug_intelligence.py` (ingestion, normalization, error grouping, mocked Groq + Hindsight investigation, outcome retention, analytics, report export, SSE streaming).
- **Frontend TypeScript Check:**
  - Command: `cd frontend; .\node_modules\.bin\tsc.cmd --noEmit`
  - Result: **Exit code `0`**.
- **Frontend Production Build:**
  - Command: `cd frontend; npm.cmd run build`
  - Result: **`Compiled successfully in 6.0s`**, `4/4` static pages generated, Route `/` `95.5 kB` / `198 kB` First Load JS.
- **Localhost Runtime Probes:**
  - Frontend (`http://localhost:3000`): HTTP `200` (`task-134`).
  - Backend Health (`http://127.0.0.1:8000/health`): `ok` (`task-331`).
  - Demo Status (`http://127.0.0.1:8000/demo/status`): `mode=cached`, `cache_ready=True`.
  - Debug Security Status (`http://127.0.0.1:8000/debug/security/status`): HTTP `503` (expected fail-closed state because `DEBUG_INGEST_TOKEN` is not yet configured in `.env`).

### Pending Items Requiring Operator Environment Setup
1. **Local `.env` Credentials:** Create `.env` from `.env.example` with local `DEBUG_INGEST_TOKEN`, `GROQ_API_KEY`, and `HINDSIGHT_API_KEY` (`HINDSIGHT_BASE_URL`) to run live end-to-end Groq + Hindsight Cloud investigations and unlock the Live Debug UI session.
2. **Browser Screenshot Verification:** Browser automation visual capture requires Chrome Remote Debugging to be enabled in the local browser environment.
3. **Production Deployment Caveat:** In-memory rate limiting (`SlidingWindowRateLimiter`) and local SQLite persistence are scoped for single-process hackathon/local development and must be backed by shared storage before multi-worker production deployment.
4. **Git State:** All changes remain uncommitted on branch `feature/shri-charan`; no commits, pushes, or merges have been made.
