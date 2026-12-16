from __future__ import annotations

import json

from fastapi import APIRouter

from app.ai.compare import load_runbook_document
from app.ai.drift import detect_runbook_drift
from app.config import (
    get_demo_mode,
    get_llm_cache_path,
    get_snapshot_recalls_path,
    set_demo_mode,
    settings,
)
from app.db import get_ui_metadata_snapshot
from app.memory.hindsight_client import PLAYBOOK_BANK, service_bank_id
from app.schemas import (
    DemoModeRequest,
    DemoStatusResponse,
    DriftRequest,
    RunbookDocument,
    RunbookDriftResponse,
)

router = APIRouter(tags=["runbook"])


def _build_demo_status() -> DemoStatusResponse:
    llm_path = get_llm_cache_path()
    snap_path = get_snapshot_recalls_path()
    cache_ready = False
    if llm_path.exists() and snap_path.exists():
        try:
            llm_data = json.loads(llm_path.read_text(encoding="utf-8"))
            snap_data = json.loads(snap_path.read_text(encoding="utf-8"))
            cache_ready = bool(llm_data.get("entries")) and bool(snap_data.get("alerts"))
        except Exception:
            cache_ready = False

    meta = get_ui_metadata_snapshot()
    return DemoStatusResponse(
        mode=get_demo_mode(),
        hindsight_configured=settings.hindsight_configured,
        groq_configured=settings.groq_configured,
        groq_model=settings.groq_model,
        groq_fallback_model=settings.groq_fallback_model,
        banks=[
            service_bank_id("checkout-api"),
            service_bank_id("payments-worker"),
            service_bank_id("inventory-sync"),
            service_bank_id("cloudflare-edge"),
            service_bank_id("github-platform"),
            service_bank_id("supabase-db"),
            service_bank_id("vercel-edge"),
            service_bank_id("gitlab-postgres"),
            service_bank_id("aws-s3-storage"),
            service_bank_id("discord-auth"),
            PLAYBOOK_BANK,
        ],
        cache_ready=cache_ready,
        last_seeded_at=meta["last_seeded_at"],
        last_outcome_at=meta["last_outcome_at"],
        seeded_count=meta["seeded_count"],
        live_retains_count=meta["live_retains_count"],
        total_runs=meta["total_runs"],
    )


@router.get("/demo/runbook", response_model=RunbookDocument)
async def get_demo_runbook() -> RunbookDocument:
    """Return the static company runbook document."""
    return load_runbook_document()


@router.post("/runbook/drift", response_model=RunbookDriftResponse)
async def post_runbook_drift(req: DriftRequest | None = None) -> RunbookDriftResponse:
    """Compare static runbook against Hindsight reflect() and generate a patch diff."""
    payload = req or DriftRequest()
    return await detect_runbook_drift(payload)


@router.get("/demo/status", response_model=DemoStatusResponse)
async def get_demo_status() -> DemoStatusResponse:
    """Return current runtime mode, credential readiness, banks, and UI metadata."""
    return _build_demo_status()


@router.post("/demo/mode", response_model=DemoStatusResponse)
async def post_demo_mode(req: DemoModeRequest) -> DemoStatusResponse:
    """Switch runtime DEMO_MODE between 'live' and 'cached'."""
    set_demo_mode(req.mode)
    return _build_demo_status()
