from __future__ import annotations

import asyncio
import json
import re
import uuid
from datetime import datetime, timezone
from typing import Any, Optional

from app.ai.llm import llm_client
from app.config import SEED_DATA_DIR, get_demo_mode
from app.db import record_compare_run
from app.memory.hindsight_client import hindsight_memory
from app.schemas import (
    BlockedAction,
    BusinessImpact,
    CompareRequest,
    CompareResponse,
    DemoAlert,
    HindsightAnalysis,
    HindsightLLMOutput,
    MemoryCitation,
    RunbookDocument,
    StatelessAnalysis,
    StatelessLLMOutput,
)

SERVICE_NAME_RE = re.compile(r"service=([a-zA-Z0-9_-]+)")


def load_demo_alerts() -> list[DemoAlert]:
    path = SEED_DATA_DIR / "demo_alerts.json"
    raw = json.loads(path.read_text(encoding="utf-8"))
    return [DemoAlert.model_validate(item) for item in raw]


def load_runbook_document() -> RunbookDocument:
    path = SEED_DATA_DIR / "runbook_checkout.md"
    content = path.read_text(encoding="utf-8")
    return RunbookDocument(
        runbook_id="RUNBOOK-CHK-04",
        title="Checkout Service High Latency & Connection Saturation",
        service="checkout-api",
        last_updated="2025-02-14",
        owner="@sre-platform",
        content=content,
    )


def infer_service_and_impact(req: CompareRequest) -> tuple[str, BusinessImpact, Optional[str]]:
    alerts = {a.id: a for a in load_demo_alerts()}
    if req.alert_id and req.alert_id in alerts:
        alert = alerts[req.alert_id]
        return req.service or alert.service, alert.business_impact, alert.id

    for alert in alerts.values():
        if req.log_text.strip() == alert.log_text.strip():
            return req.service or alert.service, alert.business_impact, alert.id

    service = req.service
    if not service:
        match = SERVICE_NAME_RE.search(req.log_text)
        if match:
            service = match.group(1)
        else:
            lower = req.log_text.lower()
            if "cloudflare" in lower or "waf" in lower or "r2" in lower:
                service = "cloudflare-edge"
            elif "github" in lower or "webhooks" in lower or "copilot" in lower:
                service = "github-platform"
            elif "supabase" in lower:
                service = "supabase-db"
            elif "vercel" in lower:
                service = "vercel-edge"
            elif "gitlab" in lower:
                service = "gitlab-postgres"
            elif "s3" in lower or "us-east-1" in lower:
                service = "aws-s3-storage"
            elif "discord" in lower or "scylladb" in lower:
                service = "discord-auth"
            elif "payments-worker" in lower or "stripe" in lower or "ledger" in lower:
                service = "payments-worker"
            elif "inventory-sync" in lower or "sku" in lower or "inventory_items" in lower:
                service = "inventory-sync"
            else:
                service = "checkout-api"

    if service == "payments-worker":
        impact = BusinessImpact(
            revenue_at_risk_per_min=14500,
            affected_customers_per_min=420,
            sla_tier="Tier-0 Settlement Critical",
            blast_radius="payments-worker, Stripe webhook ingestion, ledger settlement",
        )
    elif service == "inventory-sync":
        impact = BusinessImpact(
            revenue_at_risk_per_min=9200,
            affected_customers_per_min=310,
            sla_tier="Tier-1 Fulfillment Critical",
            blast_radius="inventory-sync, catalog reservations, checkout availability",
        )
    elif service in {"cloudflare-edge", "github-platform", "supabase-db", "vercel-edge", "gitlab-postgres", "aws-s3-storage", "discord-auth"}:
        impact = BusinessImpact(
            revenue_at_risk_per_min=0,
            affected_customers_per_min=0,
            sla_tier="Public Statuspage / Real Postmortem Feed",
            blast_radius=f"{service} (live external engineering incident feed)",
        )
    else:
        impact = BusinessImpact(
            revenue_at_risk_per_min=18400,
            affected_customers_per_min=640,
            sla_tier="Tier-0 Revenue Critical",
            blast_radius="checkout-api, cart-service, mobile-checkout",
        )

    return service, impact, req.alert_id


def _stateless_prompts(service: str, log_text: str, runbook_text: str) -> tuple[str, str]:
    system_prompt = (
        "You are a standard stateless SRE AI assistant with NO access to past incident memory.\n"
        "Analyze the production incident log using ONLY the provided log and static runbook.\n"
        "Respond strictly as a JSON object with keys:\n"
        "- diagnosis (string)\n"
        "- recommended_actions (array of 3-4 concrete CLI/kubectl/config action strings following standard intuition & the static runbook)\n"
        "- risk_level ('critical' | 'high' | 'medium' | 'low')\n"
        "- confidence (float 0.0-1.0)\n"
        "- reasoning (string)"
    )
    user_prompt = (
        f"TARGET SERVICE: {service}\n\n"
        f"INCIDENT LOG:\n{log_text}\n\n"
        f"STATIC COMPANY RUNBOOK:\n{runbook_text}\n\n"
        "Provide your immediate triage and recommended remediation steps in JSON."
    )
    return system_prompt, user_prompt


def _hindsight_prompts(
    service: str,
    log_text: str,
    runbook_text: str,
    citations: list[MemoryCitation],
) -> tuple[str, str]:
    system_prompt = (
        "You are RunbookDrift, a memory-grounded SRE Incident Response Agent powered by Vectorize Hindsight.\n"
        "You have retrieved historical incident memories from `service:{service}` and `postmortem_playbook`.\n"
        "CRITICAL RULES:\n"
        "1. NEVER recommend any action that worsened a past outage in the retrieved Hindsight memories.\n"
        "2. Explicitly list every dangerous textbook or static-runbook action in `blocked_actions`, citing exact `past_incident_id`, `past_date`, and `impact_summary`.\n"
        "3. Recommend ONLY a safe `verified_fix` proven in past incident memories, with concrete `steps`, `commands`, `expected_recovery_minutes` (int >= 1), `past_incident_id`, `past_date`, `confidence` (numeric float 0.0-1.0, e.g. 0.95), and `why_safe`.\n"
        "4. `severity` MUST be one of 'critical', 'high', 'medium', or 'low'.\n"
        "5. Output strictly valid JSON matching keys: diagnosis, blocked_actions (array of {command_or_action, reason, past_incident_id, past_date, impact_summary, severity}), verified_fix ({title, steps, commands, expected_recovery_minutes, past_incident_id, past_date, confidence, why_safe}), warnings (array of strings)."
    )
    mem_lines = []
    for idx, c in enumerate(citations[:8], start=1):
        mem_lines.append(
            f"[{idx}] bank={c.bank_id} | incident={c.incident_id} | date={c.date} | outcome={c.outcome} | summary={c.summary[:280]}"
        )
    memory_block = "\n".join(mem_lines) if mem_lines else "(No prior Hindsight memories retrieved.)"

    user_prompt = (
        f"TARGET SERVICE: {service}\n\n"
        f"INCIDENT LOG:\n{log_text}\n\n"
        f"STATIC RUNBOOK (MAY BE STALE OR DANGEROUS):\n{runbook_text}\n\n"
        f"HINDSIGHT RECALLED MEMORIES:\n{memory_block}\n\n"
        "Return strict JSON blocking any previously harmful actions and surfacing the verified safe fix."
    )
    return system_prompt, user_prompt


def _merge_just_learned_session_citations(
    analysis: HindsightAnalysis,
    citations: list[MemoryCitation],
) -> HindsightAnalysis:
    """Ensure live-retained session outcomes in cached mode appear immediately in triage."""
    just_learned = [c for c in citations if c.just_learned]
    if not just_learned:
        return analysis

    blocked = list(analysis.blocked_actions)
    warnings = list(analysis.warnings)
    for cit in just_learned:
        if cit.bank_id == "postmortem_playbook":
            continue
        if cit.outcome == "worsened":
            blocked.insert(
                0,
                BlockedAction(
                    command_or_action=f"LIVE LEARNED BLOCK ({cit.incident_id})",
                    reason=cit.summary,
                    past_incident_id=cit.incident_id,
                    past_date=cit.date,
                    impact_summary="Marked 'Made It Worse' during live operator triage — blocked immediately.",
                    severity="critical",
                ),
            )
            warnings.insert(0, f"LIVE MEMORY ({cit.date}): {cit.summary}")
        elif cit.outcome == "worked":
            warnings.insert(0, f"VERIFIED LIVE OUTCOME ({cit.date}): {cit.summary}")

    return analysis.model_copy(update={"blocked_actions": blocked, "warnings": warnings})


async def compare_incident(
    req: CompareRequest,
    *,
    persist_cache: bool = False,
) -> CompareResponse:
    """Run Stateless LLM vs Hindsight-Powered Triage in parallel."""
    service, impact, resolved_alert_id = infer_service_and_impact(req)
    runbook = load_runbook_document()
    runbook_text = runbook.content if service == "checkout-api" else "(No static runbook attached for this service.)"
    alias_suffix = resolved_alert_id or service

    stateless_sys, stateless_user = _stateless_prompts(service, req.log_text, runbook_text)

    async def run_stateless() -> StatelessAnalysis:
        res = await llm_client.complete_json(
            task_type="stateless_compare",
            system_prompt=stateless_sys,
            user_prompt=stateless_user,
            response_model=StatelessLLMOutput,
            cache_alias=f"stateless:{alias_suffix}",
            temperature=0.2,
            persist_cache=persist_cache,
        )
        parsed = StatelessLLMOutput.model_validate(res.parsed)
        return StatelessAnalysis(
            **parsed.model_dump(),
            latency_ms=res.latency_ms,
            model_used=res.model_used,
            cache_hit=res.cache_hit,
        )

    async def run_hindsight() -> tuple[HindsightAnalysis, list[MemoryCitation]]:
        citations = await hindsight_memory.recall_for_incident(
            service=service,
            log_text=req.log_text,
            alert_id=resolved_alert_id,
            runbook_text=runbook_text,
        )
        hs_sys, hs_user = _hindsight_prompts(service, req.log_text, runbook_text, citations)
        res = await llm_client.complete_json(
            task_type="hindsight_compare",
            system_prompt=hs_sys,
            user_prompt=hs_user,
            response_model=HindsightLLMOutput,
            cache_alias=f"hindsight:{alias_suffix}",
            temperature=0.1,
            persist_cache=persist_cache,
        )
        parsed = HindsightLLMOutput.model_validate(res.parsed)
        analysis = HindsightAnalysis(
            **parsed.model_dump(),
            latency_ms=res.latency_ms,
            model_used=res.model_used,
            cache_hit=res.cache_hit,
        )
        if get_demo_mode() == "cached":
            analysis = _merge_just_learned_session_citations(analysis, citations)
        return analysis, citations

    stateless_res, (hindsight_res, citations) = await asyncio.gather(
        run_stateless(),
        run_hindsight(),
    )

    run_id = f"run-{uuid.uuid4().hex[:10]}"
    now_iso = datetime.now(timezone.utc).isoformat().replace("+00:00", "Z")
    mode = get_demo_mode()

    record_compare_run(
        run_id=run_id,
        alert_id=resolved_alert_id,
        service=service,
        demo_mode=mode,
        stateless_latency_ms=stateless_res.latency_ms,
        hindsight_latency_ms=hindsight_res.latency_ms,
    )

    return CompareResponse(
        run_id=run_id,
        alert_id=resolved_alert_id,
        service=service,
        mode=mode,
        timestamp=now_iso,
        business_impact=impact,
        stateless=stateless_res,
        hindsight=hindsight_res,
        memory_citations=citations,
    )
