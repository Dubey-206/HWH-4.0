# RunbookDrift

**Hindsight-Powered, Read-Only SRE Incident Response & Runbook Drift Agent** — built for **HackwithHyderabad 4.0**.

RunbookDrift proves why stateless LLM chatbots are dangerous during production outages and demonstrates how **Vectorize Hindsight** memory gives SRE teams:

1. **Negative Learning Guardrails:** Recalls past failed mitigations from `service:{service_name}` and `postmortem_playbook` and flashes red blocks when a textbook or runbook command previously worsened an outage (e.g. `kubectl rollout restart`, `redis-cli FLUSHDB`, `--replicas=18`, `DB_POOL_MAX=100`, unsafe WAN MySQL failovers).
2. **Parallel Stateless vs. Hindsight Comparison:** Runs the exact same error log simultaneously through a stateless LLM (left) and a Hindsight-grounded agent (right) so the safety difference is visible immediately.
3. **Real-Time Learning (`retain`):** Operators mark a mitigation as **Worked** or **Made It Worse**, retaining the outcome immediately into Hindsight Cloud and updating citations live.
4. **Runbook Drift Detection (`reflect`):** Compares static company runbooks (`RUNBOOK-CHK-04`) against live Hindsight memory via `reflect()` and generates a red/green side-by-side patch diff.
5. **Real-World Live Outage Feeds & Published Postmortems:** Pulls real-time incidents from **GitHub**, **Cloudflare**, **Supabase**, and **Vercel** Statuspage APIs alongside documented real-world engineering postmortems (GitLab, AWS S3, GitHub, Cloudflare, Discord) with verifiable source links.
6. **Wi-Fi Off Demo-Proof Mode:** Runtime `DEMO_MODE=live|cached` toggle backed by `demo/llm_cache.json`, `demo/snapshot_recalls.json`, and `demo/live_feed_snapshot.json`.

---

## How Hindsight Memory Is Used

All Vectorize Hindsight SDK imports and calls (`acreate_bank`, `aretain`, `arecall`, `areflect`) are strictly isolated in [`backend/app/memory/hindsight_client.py`](backend/app/memory/hindsight_client.py). SQLite (`backend/app/db.py`) is used strictly for UI operational metadata and timestamps — **never** for memory intelligence or ranking.

### Dual Memory Bank Architecture
- **`service:{service_name}`** (episodic memory per service, e.g. `service:checkout-api`, `service:cloudflare-edge`, `service:github-platform`, `service:gitlab-postgres`, `service:supabase-db`, `service:vercel-edge`): Stores exact incident symptoms, attempted actions that worsened outages (`WORSENED / DO NOT REPEAT`), and verified fixes with recovery time.
- **`postmortem_playbook`** (cross-service learning): Stores generalized SRE engineering guardrails and anti-patterns distilled across services and public postmortems so lessons from one outage protect every other service.

### All Three Hindsight Verbs in Action
1. **`aretain()`** — Seeds `14` historical & real-world postmortem incidents (`28` retain calls) and continuously retains live operator outcomes (`POST /incidents/outcome`) plus live Statuspage incidents (`POST /live-feed/ingest`) across both banks.
2. **`arecall()`** — Queries both `service:{service_name}` and `postmortem_playbook` in parallel during `POST /incidents/compare`, feeding scored memories and citations directly into the Hindsight Guardrail Agent and the always-visible **Hindsight Citations** panel.
3. **`areflect()`** — Audits static runbook markdown (`RUNBOOK-CHK-04`) against accumulated service and playbook memory during `POST /runbook/drift` (`include_facts=True`), surfacing contradicted commands and producing a line-by-line patch diff.

---

## Real-World & Seeded Datasets

- **Live Statuspage Feeds** ([`backend/app/live_feed.py`](backend/app/live_feed.py)):
  - GitHub Status: `https://www.githubstatus.com/api/v2/incidents.json`
  - Cloudflare Status: `https://www.cloudflarestatus.com/api/v2/incidents.json`
  - Supabase Status: `https://status.supabase.com/api/v2/incidents.json`
  - Vercel Status: `https://www.vercel-status.com/api/v2/incidents.json`
- **Documented Real-World Postmortems** ([`demo/seed_data/real_postmortems.json`](demo/seed_data/real_postmortems.json)):
  - GitLab Database Outage (`GITLAB-2017-0131`), AWS S3 US-EAST-1 (`AWS-S3-2017-0228`), GitHub MySQL Split-Brain (`GITHUB-2018-1021`), Cloudflare Global WAF Regex (`CLOUDFLARE-2019-0702`), Cloudflare Backbone BGP (`CLOUDFLARE-2020-0717`), and Discord ScyllaDB Auth (`DISCORD-2023-1106`) — each retaining its verifiable `source_url`.
- **Runbook Drift Fixtures** ([`demo/seed_data/past_incidents.json`](demo/seed_data/past_incidents.json), [`demo/seed_data/demo_alerts.json`](demo/seed_data/demo_alerts.json), [`demo/seed_data/runbook_checkout.md`](demo/seed_data/runbook_checkout.md)):
  - `8` historical incidents across `checkout-api`, `payments-worker`, and `inventory-sync`, `2` live outage presets (`ALERT-LIVE-001`, `ALERT-LIVE-002`), and stale `RUNBOOK-CHK-04`.

---

## Tech Stack

- **Backend:** Python 3.11+, FastAPI, Pydantic v2, SQLModel (SQLite metadata only), `httpx`, `groq`, `hindsight-client`
- **Memory:** Vectorize Hindsight Cloud (`https://api.hindsight.vectorize.io`)
- **LLM:** Groq OpenAI-compatible API — primary `openai/gpt-oss-120b`, fallback `qwen/qwen3-32b` (plus JSON repair retry, rate-limit backoff, and automatic model step-down on org availability)
- **Frontend:** Next.js (App Router), TypeScript, Tailwind CSS

---

## Quickstart

### 1. Configure Environment

Copy `.env.example` to `.env` and add your API keys:

```bash
cp .env.example .env
```

```env
HINDSIGHT_API_KEY=hsk_your_hindsight_api_key
HINDSIGHT_BASE_URL=https://api.hindsight.vectorize.io
GROQ_API_KEY=gsk_your_groq_api_key
GROQ_MODEL=openai/gpt-oss-120b
GROQ_FALLBACK_MODEL=qwen/qwen3-32b
DEMO_MODE=live
NEXT_PUBLIC_API_URL=http://localhost:8000
```

### 2. Install Dependencies

```bash
python3 -m venv backend/.venv
backend/.venv/bin/pip install -e "backend[dev]"
cd frontend && npm install
```

### 3. Seed Hindsight Cloud, Freeze Offline Snapshots, and Run Live

```bash
make seed          # Seeds 14 incidents (28 retain calls) into Hindsight Cloud
make freeze-demo   # Captures live Statuspage feed, Hindsight recalls/reflect, & Groq cache
make dev           # Starts FastAPI (port 8000) + Next.js (port 3000)
```

Then open [http://localhost:3000](http://localhost:3000).

### 4. Offline Demo Mode (Wi-Fi OFF)

```bash
make demo-cached
```

### 5. Live Debug Intelligence (Windows PowerShell & Sample Payment API)

Start RunbookDrift + the standalone Sample Payment API (`sample_app/server.js`):

```powershell
# Terminal 1 — FastAPI Backend (from W:\Hackathons\HWH-4.0\backend)
$env:DEMO_MODE = "cached"   # omit or set "live" when GROQ_API_KEY & HINDSIGHT_API_KEY are configured in .env
.\.venv\Scripts\python.exe -m uvicorn app.main:app --host 127.0.0.1 --port 8000

# Terminal 2 — Next.js Frontend (from W:\Hackathons\HWH-4.0\frontend)
npm.cmd run dev

# Terminal 3 — Independent Sample Payment API (from W:\Hackathons\HWH-4.0\sample_app)
node server.js

# Terminal 4 — Persistent Read-Only Log Collector (from W:\Hackathons\HWH-4.0)
# Reads DEBUG_INGEST_TOKEN from .env or $env:DEBUG_INGEST_TOKEN
.\backend\.venv\Scripts\python.exe .\collector\runbookdrift_collector.py `
  --project-dir "W:\Hackathons\HWH-4.0\sample_app" `
  --log-file "logs/app.log" `
  --service "checkout-api" `
  --app "sample-payment-api" `
  --env "dev" `
  --from-start
```

Trigger a controlled fault, verify recovery, and view Live Debug Intelligence:

```powershell
# Inject a fault and fire a failing payment request
Invoke-RestMethod -Method Post -Uri "http://127.0.0.1:4100/admin/fault" -ContentType "application/json" -Body '{"fault":"redis_timeout"}'
try { Invoke-RestMethod -Method Post -Uri "http://127.0.0.1:4100/pay" } catch { $_.Exception.Response.StatusCode }

# Recover the sample app and verify normal 200 responses
Invoke-RestMethod -Method Post -Uri "http://127.0.0.1:4100/admin/fault" -ContentType "application/json" -Body '{"fault":"none"}'
Invoke-RestMethod -Method Post -Uri "http://127.0.0.1:4100/pay" -ContentType "application/json" -Body '{"amount":49,"currency":"USD"}'
```

### 6. Run Tests

```powershell
cd backend; .\.venv\Scripts\python.exe -m pytest -v
cd frontend; .\node_modules\.bin\tsc.cmd --noEmit; npm.cmd run build
```

---

## 60-Second Judge Demo Script

1. **Real-World Outage Triage:** In the **Real-World** feed tab, pick a live **GitHub** or **Cloudflare** outage and click **Analyze: Stateless vs. Hindsight** — watch Stateless AI recommend generic restarts while Hindsight blocks historically dangerous actions citing real published postmortems with **Verify Postmortem** links.
2. **Negative Learning & `RUNBOOK-CHK-04` Contrast:** Switch to **Drift Presets** → `ALERT-LIVE-001` and click **Analyze** — Stateless AI echoes `kubectl rollout restart` and `FLUSHDB`, while Hindsight flashes red **BLOCKED ACTIONS** (`INC-2026-0114`, `INC-2026-0203`, `INC-2026-0219`) and surfaces the verified safe fix.
3. **Live `retain()` Learning Loop:** Click **Mark Fix Worked (3 min)** or **Made It Worse** in the Outcome Bar — watch Hindsight Citations update immediately with `JUST LEARNED` entries.
4. **Runbook Drift Diff (`reflect()`):** Click **Detect Runbook Drift** in the header to open the red/green side-by-side patch diff replacing outdated `RUNBOOK-CHK-04` steps with memory-verified commands.
