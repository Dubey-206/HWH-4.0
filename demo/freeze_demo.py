from __future__ import annotations

import asyncio
import json
import sys
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parents[1]
BACKEND_DIR = REPO_ROOT / "backend"
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from app.ai.compare import compare_incident, load_demo_alerts, load_runbook_document  # noqa: E402
from app.ai.drift import detect_runbook_drift  # noqa: E402
from app.ai.llm import llm_client  # noqa: E402
from app.config import (  # noqa: E402
    SEED_DATA_DIR,
    get_live_feed_snapshot_path,
    get_llm_cache_path,
    get_snapshot_recalls_path,
    set_demo_mode,
    settings,
)
from app.db import init_db  # noqa: E402
from app.live_feed import fetch_live_public_incidents  # noqa: E402
from app.memory.hindsight_client import hindsight_memory, use_snapshot_memory  # noqa: E402
from app.schemas import CompareRequest, DriftRequest  # noqa: E402


async def freeze_all() -> None:
    if not settings.hindsight_configured or not settings.groq_configured:
        raise SystemExit(
            "ERROR: Both HINDSIGHT_API_KEY and GROQ_API_KEY must be set in .env to run `make freeze-demo`."
        )

    init_db()
    set_demo_mode("live")

    alerts = json.loads((SEED_DATA_DIR / "demo_alerts.json").read_text(encoding="utf-8"))
    incidents = json.loads((SEED_DATA_DIR / "past_incidents.json").read_text(encoding="utf-8"))
    real_path = SEED_DATA_DIR / "real_postmortems.json"
    if real_path.exists():
        incidents.extend(json.loads(real_path.read_text(encoding="utf-8")))

    services = sorted({inc["service"] for inc in incidents} | {"supabase-db", "vercel-edge"})
    runbook = load_runbook_document()

    try:
        print("1/4 Capturing live public Statuspage incidents (GitHub, Cloudflare, Supabase, Vercel)...")
        live_feed = await fetch_live_public_incidents(limit=16, force_live=True)
        live_feed_path = get_live_feed_snapshot_path()
        live_feed_path.write_text(
            json.dumps(live_feed.model_dump(), indent=2), encoding="utf-8"
        )
        print(f"    Saved {len(live_feed.incidents)} live incidents to {live_feed_path}")

        print("2/4 Capturing live Hindsight recall & reflect snapshots...")
        snapshot = await hindsight_memory.capture_snapshots_for_freeze(
            alerts=alerts,
            runbook_markdown=runbook.content,
            services=services,
        )
        snap_path = get_snapshot_recalls_path()
        snap_path.write_text(json.dumps(snapshot, indent=2), encoding="utf-8")
        print(f"    Saved {snap_path}")

        print("3/4 Freezing live Groq compare responses for preset alerts & live Statuspage samples...")
        llm_cache_path = get_llm_cache_path()
        if llm_cache_path.exists():
            llm_cache_path.unlink()

        with use_snapshot_memory():
            for idx, alert in enumerate(load_demo_alerts()):
                if idx > 0:
                    await asyncio.sleep(6)
                resp = await compare_incident(
                    CompareRequest(
                        service=alert.service,
                        alert_id=alert.id,
                        runbook_id=alert.runbook_id,
                        log_text=alert.log_text,
                    ),
                    persist_cache=True,
                )
                print(
                    f"    Froze {alert.id}: stateless={resp.stateless.model_used}, "
                    f"hindsight={resp.hindsight.model_used}, blocked={len(resp.hindsight.blocked_actions)}"
                )

            # Freeze 1 sample per external Statuspage provider (if available) for offline demo parity
            seen_services: set[str] = set()
            for item in live_feed.incidents:
                if item.service in seen_services:
                    continue
                seen_services.add(item.service)
                await asyncio.sleep(6)
                resp = await compare_incident(
                    CompareRequest(
                        service=item.service,
                        runbook_id=None,
                        log_text=item.log_text,
                    ),
                    persist_cache=True,
                )
                print(
                    f"    Froze live feed {item.provider} ({item.service}): "
                    f"blocked={len(resp.hindsight.blocked_actions)}"
                )

            await asyncio.sleep(6)
            print("4/4 Freezing live Groq Runbook Drift diff response...")
            drift = await detect_runbook_drift(
                DriftRequest(service="checkout-api", runbook_id=runbook.runbook_id),
                persist_cache=True,
            )
            print(
                f"    Froze drift for {drift.runbook_id}: score={drift.drift_score}, "
                f"stale_sections={len(drift.stale_sections)}, diff_rows={len(drift.diff_rows)}"
            )
    finally:
        await hindsight_memory.close()
        await llm_client.close()


if __name__ == "__main__":
    asyncio.run(freeze_all())
