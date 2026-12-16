from __future__ import annotations

import asyncio
import json
import sys
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parents[2]
BACKEND_DIR = REPO_ROOT / "backend"
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from app.config import SEED_DATA_DIR, settings  # noqa: E402
from app.db import record_seed_metadata  # noqa: E402
from app.memory.hindsight_client import hindsight_memory  # noqa: E402


async def run_seed() -> None:
    if not settings.hindsight_configured:
        raise SystemExit(
            "ERROR: HINDSIGHT_API_KEY is not configured in .env. "
            "Add your key before running `make seed`."
        )

    incidents = json.loads((SEED_DATA_DIR / "past_incidents.json").read_text(encoding="utf-8"))
    real_path = SEED_DATA_DIR / "real_postmortems.json"
    if real_path.exists():
        real_incidents = json.loads(real_path.read_text(encoding="utf-8"))
        incidents.extend(real_incidents)

    print(f"Seeding {len(incidents)} incidents (including verified real-world postmortems) into Hindsight ({settings.hindsight_base_url})...")
    try:
        summary = await hindsight_memory.seed_incidents(incidents)
        ts = record_seed_metadata(summary["incidents_seeded"])
        print(
            f"Seeded {summary['incidents_seeded']} incidents ({summary['retained_items']} retain calls) "
            f"into banks: {', '.join(summary['banks'])} at {ts}"
        )
    finally:
        await hindsight_memory.close()


if __name__ == "__main__":
    asyncio.run(run_seed())
