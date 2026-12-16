from __future__ import annotations

from fastapi import APIRouter, Query

from app.ai.compare import compare_incident, load_demo_alerts
from app.config import get_demo_mode
from app.db import record_outcome_metadata
from app.live_feed import fetch_live_public_incidents
from app.memory.hindsight_client import PLAYBOOK_BANK, hindsight_memory, service_bank_id
from app.schemas import (
    CompareRequest,
    CompareResponse,
    DemoAlert,
    LiveFeedIngestRequest,
    LiveFeedIngestResponse,
    LiveFeedResponse,
    OutcomeRequest,
    OutcomeResponse,
)

router = APIRouter(tags=["incidents"])


@router.get("/demo/alerts", response_model=list[DemoAlert])
async def get_demo_alerts() -> list[DemoAlert]:
    """Return the preset live demo alerts."""
    return load_demo_alerts()


@router.get("/live-feed/incidents", response_model=LiveFeedResponse)
async def get_live_feed_incidents(
    provider: str = Query(default="all"),
    limit: int = Query(default=12, ge=1, le=40),
) -> LiveFeedResponse:
    """Fetch real-time public engineering incidents (GitHub, Cloudflare, Supabase, Vercel)."""
    return await fetch_live_public_incidents(provider_filter=provider, limit=limit)


@router.post("/live-feed/ingest", response_model=LiveFeedIngestResponse)
async def post_live_feed_ingest(req: LiveFeedIngestRequest) -> LiveFeedIngestResponse:
    """Ingest real-world Statuspage incidents into Hindsight memory banks via retain()."""
    if not req.incidents:
        return LiveFeedIngestResponse(
            status="ok",
            mode=get_demo_mode(),
            ingested_count=0,
            retained_live=False,
            banks_updated=[],
            new_citations=[],
            message="No incidents selected for ingestion.",
        )

    retained_live, new_citations, banks = await hindsight_memory.retain_live_feed_incidents(
        req.incidents
    )
    verb = "retained live to Hindsight Cloud" if retained_live else "retained in offline cached session"
    return LiveFeedIngestResponse(
        status="ok",
        mode=get_demo_mode(),
        ingested_count=len(req.incidents),
        retained_live=retained_live,
        banks_updated=banks,
        new_citations=new_citations,
        message=f"Ingested {len(req.incidents)} real-world incidents ({verb}) across {', '.join(banks)}.",
    )


@router.post("/incidents/compare", response_model=CompareResponse)
async def post_incidents_compare(req: CompareRequest) -> CompareResponse:
    """Run Stateless LLM vs. Hindsight-grounded incident analysis in parallel."""
    return await compare_incident(req)


@router.post("/incidents/outcome", response_model=OutcomeResponse)
async def post_incidents_outcome(req: OutcomeRequest) -> OutcomeResponse:
    """Retain live incident outcome into Hindsight memory and return updated citations."""
    retained_live, new_citations = await hindsight_memory.retain_incident_outcome(
        service=req.service,
        action_taken=req.action_taken,
        outcome=req.outcome,
        resolution_minutes=req.resolution_minutes,
        alert_id=req.alert_id,
        notes=req.notes,
    )
    recorded_at = record_outcome_metadata(
        run_id=req.run_id,
        outcome_status=req.outcome,
        action_taken=req.action_taken,
        resolution_minutes=req.resolution_minutes,
    )

    recalled = await hindsight_memory.recall_for_incident(
        service=req.service,
        log_text=f"service={req.service} action={req.action_taken} outcome={req.outcome}",
        alert_id=req.alert_id,
    )
    merged = list(new_citations)
    seen = {(c.bank_id, c.summary[:120].lower()) for c in merged}
    for cit in recalled:
        key = (cit.bank_id, cit.summary[:120].lower())
        if key not in seen:
            seen.add(key)
            merged.append(cit)

    banks = [service_bank_id(req.service), PLAYBOOK_BANK]
    verb = "retained live to Hindsight Cloud" if retained_live else "retained in offline cached session"
    msg = (
        f"Outcome '{req.outcome.upper()}' {verb} across {', '.join(banks)}."
    )
    return OutcomeResponse(
        status="ok",
        mode=get_demo_mode(),
        retained_live=retained_live,
        banks_updated=banks,
        recorded_at=recorded_at,
        message=msg,
        new_citations=new_citations,
        memory_citations=merged[:12],
    )
