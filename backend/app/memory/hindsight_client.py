from __future__ import annotations

import asyncio
import json
import logging
import re
import uuid
from contextlib import contextmanager
from contextvars import ContextVar
from datetime import datetime, timezone
from typing import Any, Iterator, Literal, Optional

from hindsight_client import Hindsight

from app.config import SEED_DATA_DIR, get_demo_mode, get_snapshot_recalls_path, settings
from app.debug.sanitizer import sanitize_two_stage
from app.schemas import LiveFeedIncident, MemoryCitation

logger = logging.getLogger(__name__)

PLAYBOOK_BANK = "postmortem_playbook"
INCIDENT_ID_RE = re.compile(r"(?:INC|GITLAB|AWS-S3|GITHUB|CLOUDFLARE|DISCORD)-\d{4}-\d{4}")
_FORCE_SNAPSHOT_READ: ContextVar[bool] = ContextVar("force_snapshot_read", default=False)
_REAL_POSTMORTEM_SOURCES: Optional[dict[str, tuple[str, str]]] = None


def _get_real_postmortem_sources() -> dict[str, tuple[str, str]]:
    global _REAL_POSTMORTEM_SOURCES
    if _REAL_POSTMORTEM_SOURCES is None:
        sources: dict[str, tuple[str, str]] = {}
        path = SEED_DATA_DIR / "real_postmortems.json"
        if path.exists():
            try:
                items = json.loads(path.read_text(encoding="utf-8"))
                for item in items:
                    inc_id = item.get("incident_id")
                    url = item.get("source_url")
                    org = item.get("source_org")
                    if inc_id and url:
                        sources[str(inc_id)] = (str(url), str(org or ""))
            except Exception as exc:
                logger.warning("Failed to parse real_postmortems.json: %s", exc)
        _REAL_POSTMORTEM_SOURCES = sources
    return _REAL_POSTMORTEM_SOURCES


@contextmanager
def use_snapshot_memory() -> Iterator[None]:
    """Read recall/reflect from snapshot_recalls.json even while DEMO_MODE=live (for freeze_demo)."""
    token = _FORCE_SNAPSHOT_READ.set(True)
    try:
        yield
    finally:
        _FORCE_SNAPSHOT_READ.reset(token)


def service_bank_id(service: str) -> str:
    """Return the Hindsight bank ID for a given service."""
    clean = (service or "checkout-api").strip().lower()
    if clean.startswith("service:"):
        return clean
    return f"service:{clean}"


def _normalize_base_url(url: str) -> str:
    clean = url.strip().rstrip("/")
    if clean in {"https://hindsight.vectorize.io", "http://hindsight.vectorize.io"}:
        return "https://api.hindsight.vectorize.io"
    return clean


def _utc_now_iso() -> str:
    return datetime.now(timezone.utc).isoformat().replace("+00:00", "Z")


def _infer_outcome(text: str, metadata: Optional[dict[str, str]], tags: list[str]) -> Literal[
    "worsened", "worked", "mixed", "observation"
]:
    lower = text.lower()
    has_worked = any(
        kw in lower
        for kw in (
            "verified fix",
            "the fix involved",
            "fix worked",
            "stabilized",
            "resolved",
            "recovered",
            "safe pattern",
            "safe fix",
        )
    )
    has_worsened = any(
        kw in lower
        for kw in (
            "worsened",
            "worsening",
            "never ",
            "do not repeat",
            "exhausted",
            "stampede",
            "starving",
            "outage",
            "reconnect storm",
            "blocked / worsened",
            "made the incident worse",
        )
    )
    if has_worked and has_worsened:
        return "mixed"
    if has_worsened:
        return "worsened"
    if has_worked:
        return "worked"

    if metadata and metadata.get("outcome") in {"worsened", "worked", "mixed", "observation"}:
        return metadata["outcome"]  # type: ignore[return-value]
    tag_str = " ".join(tags).lower()
    if "outcome:worsened" in tag_str and "outcome:worked" in tag_str:
        return "mixed"
    if "outcome:worsened" in tag_str:
        return "worsened"
    if "outcome:worked" in tag_str:
        return "worked"
    return "observation"


def _infer_incident_id(text: str, metadata: Optional[dict[str, str]], document_id: Optional[str]) -> str:
    if metadata and metadata.get("incident_id"):
        return metadata["incident_id"]
    match = INCIDENT_ID_RE.search(text)
    if match:
        return match.group(0)
    if document_id:
        return document_id.split(":")[0]
    return "MEM-LIVE"


def _infer_date(occurred_start: Optional[str], mentioned_at: Optional[str], metadata: Optional[dict[str, str]]) -> str:
    if metadata and metadata.get("date"):
        return metadata["date"]
    raw = occurred_start or mentioned_at or ""
    if len(raw) >= 10:
        return raw[:10]
    return _utc_now_iso()[:10]


def _citation_from_item(item: Any, bank_id: str) -> MemoryCitation:
    metadata = getattr(item, "metadata", None) or {}
    tags = list(getattr(item, "tags", None) or [])
    text = getattr(item, "text", "") or ""
    doc_id = getattr(item, "document_id", None)
    scores = getattr(item, "scores", None)
    score_val: Optional[float] = None
    if scores is not None and getattr(scores, "final", None) is not None:
        score_val = float(scores.final)

    inc_id = _infer_incident_id(text, metadata, doc_id)
    source_url = metadata.get("source_url") or None
    source_org = metadata.get("source_org") or None
    if not source_url and inc_id in _get_real_postmortem_sources():
        source_url, source_org = _get_real_postmortem_sources()[inc_id]

    return MemoryCitation(
        memory_id=str(getattr(item, "id", None) or uuid.uuid4().hex[:12]),
        bank_id=bank_id,
        fact_type=str(getattr(item, "type", None) or "experience"),
        date=_infer_date(getattr(item, "occurred_start", None), getattr(item, "mentioned_at", None), metadata),
        outcome=_infer_outcome(text, metadata, tags),
        incident_id=inc_id,
        summary=text.strip(),
        score=score_val,
        tags=tags,
        just_learned=False,
        source_url=source_url,
        source_org=source_org,
    )


class HindsightMemoryAdapter:
    """Single isolated wrapper for all Vectorize Hindsight SDK operations."""

    def __init__(self) -> None:
        self._client: Optional[Hindsight] = None
        self._cached_session_citations: dict[str, list[MemoryCitation]] = {}
        self._cached_session_notes: dict[str, list[str]] = {}
        self._retained_debug_keys: set[tuple[str, str, str]] = set()

    def _require_client(self) -> Hindsight:
        if not settings.hindsight_configured:
            raise RuntimeError(
                "HINDSIGHT_API_KEY is not configured. Set it in .env or switch to DEMO_MODE=cached."
            )
        if self._client is None:
            self._client = Hindsight(
                base_url=_normalize_base_url(settings.hindsight_base_url),
                api_key=settings.hindsight_api_key.strip(),
                timeout=90.0,
            )
        return self._client

    async def close(self) -> None:
        if self._client is not None:
            await self._client.aclose()
            self._client = None

    def clear_cached_session(self) -> None:
        self._cached_session_citations.clear()
        self._cached_session_notes.clear()
        self._retained_debug_keys.clear()

    def _load_snapshots(self) -> dict[str, Any]:
        path = get_snapshot_recalls_path()
        if not path.exists():
            return {}
        try:
            return json.loads(path.read_text(encoding="utf-8"))
        except Exception as exc:
            logger.warning("Failed to parse snapshot_recalls.json: %s", exc)
            return {}

    async def ensure_bank(self, bank_id: str, *, is_playbook: bool = False) -> None:
        client = self._require_client()
        retain_mission = (
            "Extract cross-service SRE lessons, anti-patterns that worsened outages, and verified safe mitigations."
            if is_playbook
            else "Extract exact incident symptoms, attempted actions that worsened outages (NEVER repeat), and verified fixes with recovery time."
        )
        reflect_mission = (
            "Synthesize cross-service postmortem patterns and detect contradictions with static runbooks."
            if is_playbook
            else "Compare historical incident outcomes against static runbook guidance and flag dangerous or stale instructions."
        )
        await client.acreate_bank(
            bank_id=bank_id,
            name=bank_id,
            retain_mission=retain_mission,
            reflect_mission=reflect_mission,
            enable_observations=True,
        )

    async def seed_incidents(self, incidents: list[dict[str, Any]]) -> dict[str, Any]:
        """Seed historical incidents into service:{service} and postmortem_playbook."""
        client = self._require_client()
        services = sorted({inc["service"] for inc in incidents})
        await self.ensure_bank(PLAYBOOK_BANK, is_playbook=True)
        for svc in services:
            await self.ensure_bank(service_bank_id(svc), is_playbook=False)

        retained_items = 0
        for inc in incidents:
            svc = inc["service"]
            svc_bank = service_bank_id(svc)
            inc_id = inc["incident_id"]
            ts = inc["timestamp"]
            date_str = ts[:10]
            tags = list(inc.get("tags", []))

            episode_text = (
                f"[{inc_id} | {svc} | {date_str} | {inc['severity']}] {inc['title']}. "
                f"Symptom: {inc['symptom']} "
                f"FAILED / WORSENED ACTION (DO NOT REPEAT): {inc['attempted_action']} -> {inc['attempted_impact']} "
                f"VERIFIED FIX (WORKED in {inc['recovery_minutes']} min): {inc['verified_fix']}"
            )
            playbook_text = (
                f"[Cross-Service Playbook from {inc_id} ({svc}, {date_str})]: "
                f"{inc['cross_service_lesson']} "
                f"Blocked command/action: {inc['attempted_action']}. "
                f"Safe pattern: {inc['verified_fix']}"
            )

            meta_ep = {
                "incident_id": str(inc_id),
                "service": str(svc),
                "date": str(date_str),
                "outcome": "mixed",
                "recovery_minutes": str(inc["recovery_minutes"]),
            }
            meta_pb = {
                "incident_id": str(inc_id),
                "service": str(svc),
                "date": str(date_str),
                "outcome": "worsened",
            }
            if inc.get("source_url"):
                meta_ep["source_url"] = str(inc["source_url"])
                meta_pb["source_url"] = str(inc["source_url"])
            if inc.get("source_org"):
                meta_ep["source_org"] = str(inc["source_org"])
                meta_pb["source_org"] = str(inc["source_org"])

            await client.aretain(
                bank_id=svc_bank,
                content=episode_text,
                timestamp=ts,
                context="incident_postmortem",
                document_id=f"{inc_id}:episode",
                metadata=meta_ep,
                tags=tags + [f"incident:{inc_id}", "outcome:worsened", "outcome:worked"],
            )
            retained_items += 1

            await client.aretain(
                bank_id=PLAYBOOK_BANK,
                content=playbook_text,
                timestamp=ts,
                context="cross_service_playbook",
                document_id=f"{inc_id}:playbook",
                metadata=meta_pb,
                tags=tags + ["playbook", f"incident:{inc_id}"],
            )
            retained_items += 1

        return {
            "incidents_seeded": len(incidents),
            "banks": [service_bank_id(s) for s in services] + [PLAYBOOK_BANK],
            "retained_items": retained_items,
        }

    async def recall_for_incident(
        self,
        *,
        service: str,
        log_text: str,
        alert_id: Optional[str] = None,
        runbook_text: str = "",
    ) -> list[MemoryCitation]:
        """Recall relevant memories from service:{service} and postmortem_playbook."""
        svc_bank = service_bank_id(service)

        if get_demo_mode() == "cached" or _FORCE_SNAPSHOT_READ.get() or not settings.hindsight_configured:
            if get_demo_mode() == "live" and not settings.hindsight_configured and not _FORCE_SNAPSHOT_READ.get():
                logger.info("HINDSIGHT_API_KEY unconfigured in live mode; serving recall from verified snapshot_recalls.json + session memory.")
            return self._recall_cached(service=service, alert_id=alert_id, log_text=log_text)

        client = self._require_client()
        query = (
            f"Service: {service}. Incident log:\n{log_text[:1800]}\n"
            f"Check failed actions that worsened past outages, blocked runbook commands, and verified safe fixes."
        )
        if runbook_text:
            query += f"\nStatic runbook excerpt:\n{runbook_text[:600]}"

        async def _safe_recall(bank: str) -> list[MemoryCitation]:
            try:
                resp = await client.arecall(
                    bank_id=bank,
                    query=query,
                    budget="mid",
                    max_tokens=3000,
                    types=["world", "experience", "observation"],
                )
                return [_citation_from_item(item, bank) for item in (resp.results or [])]
            except Exception as exc:
                logger.warning("Hindsight arecall failed for bank %s: %s", bank, exc)
                return []

        svc_citations, playbook_citations = await asyncio.gather(
            _safe_recall(svc_bank),
            _safe_recall(PLAYBOOK_BANK),
        )
        # Preserve balanced representation from both service episodic memory and cross-service playbook
        svc_top = self._dedupe_citations(svc_citations)[:7]
        pb_top = self._dedupe_citations(playbook_citations)[:5]
        return self._dedupe_citations(svc_top + pb_top)[:12]

    def _recall_cached(
        self,
        *,
        service: str,
        alert_id: Optional[str],
        log_text: str,
    ) -> list[MemoryCitation]:
        snapshots = self._load_snapshots()
        svc_bank = service_bank_id(service)

        session_items = list(self._cached_session_citations.get(svc_bank, [])) + list(
            self._cached_session_citations.get(PLAYBOOK_BANK, [])
        )

        raw_citations: list[dict[str, Any]] = []
        alerts_map = snapshots.get("alerts", {})
        if alert_id and alert_id in alerts_map:
            raw_citations = list(alerts_map[alert_id])
        else:
            services_map = snapshots.get("services", {})
            if service in services_map:
                raw_citations = list(services_map[service].get("recall_citations", []))
            else:
                # Try keyword match over snapshot alert entries, then fall back to checkout-api + playbook
                lower = log_text.lower()
                if "queuepool" in lower or "remaining connection slots" in lower or "db_pool_max" in lower:
                    raw_citations = list(alerts_map.get("ALERT-LIVE-002", []))
                elif "redis" in lower or "flushdb" in lower or "rollout restart" in lower:
                    raw_citations = list(alerts_map.get("ALERT-LIVE-001", []))
                if not raw_citations:
                    raw_citations = list(services_map.get("checkout-api", {}).get("recall_citations", []))
            raw_citations.extend(snapshots.get("playbook", {}).get("recall_citations", []))

        loaded = [MemoryCitation(**item) for item in raw_citations]
        return self._dedupe_citations(session_items + loaded)[:12]

    def _dedupe_citations(self, citations: list[MemoryCitation]) -> list[MemoryCitation]:
        seen: set[tuple[str, str]] = set()
        out: list[MemoryCitation] = []
        for c in citations:
            key = (c.bank_id, c.summary[:120].lower())
            if key in seen:
                continue
            seen.add(key)
            out.append(c)
        return out

    async def retain_incident_outcome(
        self,
        *,
        service: str,
        action_taken: str,
        outcome: Literal["worked", "worsened"],
        resolution_minutes: Optional[int],
        alert_id: Optional[str],
        notes: Optional[str],
    ) -> tuple[bool, list[MemoryCitation]]:
        """Retain live incident outcome to both service:{service} and postmortem_playbook."""
        svc_bank = service_bank_id(service)
        now_iso = _utc_now_iso()
        today = now_iso[:10]
        outcome_tag = f"outcome:{outcome}"
        inc_label = alert_id or f"LIVE-{uuid.uuid4().hex[:6].upper()}"

        if outcome == "worked":
            mins = resolution_minutes or 3
            svc_text = (
                f"[{inc_label} | {service} | {today}] VERIFIED FIX WORKED in {mins} min: "
                f"Action '{action_taken}' resolved the outage cleanly."
                + (f" Operator notes: {notes}." if notes else "")
            )
            pb_text = (
                f"[Cross-Service Playbook | {service} | {today}] Verified mitigation pattern: "
                f"'{action_taken}' stabilized incident {inc_label} in {mins} min."
            )
        else:
            svc_text = (
                f"[{inc_label} | {service} | {today}] BLOCKED / WORSENED OUTAGE (DO NOT REPEAT): "
                f"Action '{action_taken}' made the incident worse."
                + (f" Operator notes: {notes}." if notes else "")
            )
            pb_text = (
                f"[Cross-Service Playbook | {service} | {today}] Anti-pattern alert: "
                f"NEVER execute '{action_taken}' during similar failures (worsened {inc_label})."
            )

        svc_citation = MemoryCitation(
            memory_id=f"live-{uuid.uuid4().hex[:10]}",
            bank_id=svc_bank,
            fact_type="experience",
            date=today,
            outcome=outcome,
            incident_id=inc_label,
            summary=svc_text,
            score=1.0,
            tags=[svc_bank, outcome_tag, "live-retained"],
            just_learned=True,
        )
        pb_citation = MemoryCitation(
            memory_id=f"live-{uuid.uuid4().hex[:10]}",
            bank_id=PLAYBOOK_BANK,
            fact_type="observation",
            date=today,
            outcome=outcome,
            incident_id=inc_label,
            summary=pb_text,
            score=0.98,
            tags=["playbook", svc_bank, outcome_tag, "live-retained"],
            just_learned=True,
        )

        if get_demo_mode() == "cached" or not settings.hindsight_configured:
            self._cached_session_citations.setdefault(svc_bank, []).insert(0, svc_citation)
            self._cached_session_citations.setdefault(PLAYBOOK_BANK, []).insert(0, pb_citation)
            self._cached_session_notes.setdefault(svc_bank, []).insert(0, svc_text)
            self._cached_session_notes.setdefault(PLAYBOOK_BANK, []).insert(0, pb_text)
            return False, [svc_citation, pb_citation]

        client = self._require_client()
        meta = {
            "incident_id": inc_label,
            "service": service,
            "date": today,
            "outcome": outcome,
        }
        if resolution_minutes is not None:
            meta["resolution_minutes"] = str(resolution_minutes)

        await asyncio.gather(
            client.aretain(
                bank_id=svc_bank,
                content=svc_text,
                timestamp=now_iso,
                context="live_operator_outcome",
                document_id=f"{inc_label}:outcome:{uuid.uuid4().hex[:6]}",
                metadata=meta,
                tags=[svc_bank, outcome_tag, "live-retained"],
            ),
            client.aretain(
                bank_id=PLAYBOOK_BANK,
                content=pb_text,
                timestamp=now_iso,
                context="live_cross_service_lesson",
                document_id=f"{inc_label}:playbook:{uuid.uuid4().hex[:6]}",
                metadata=meta,
                tags=["playbook", svc_bank, outcome_tag, "live-retained"],
            ),
        )
        return True, [svc_citation, pb_citation]

    async def recall_for_debug_group(
        self,
        *,
        service: str,
        error_type: str,
        error_summary: str,
        stack_trace: str = "",
    ) -> list[MemoryCitation]:
        """Recall Hindsight memories for a sanitized Live Debug error group."""
        clean_summary = sanitize_two_stage(error_summary).text[:1200]
        clean_stack = sanitize_two_stage(stack_trace).text[:800]
        combined_query = f"ErrorType: {error_type}\nSummary: {clean_summary}\nStack:\n{clean_stack}".strip()
        return await self.recall_for_incident(
            service=service,
            log_text=combined_query,
            alert_id=None,
            runbook_text="",
        )

    async def retain_debug_outcome(
        self,
        *,
        group_id: str,
        service: str,
        error_type: str,
        action_taken: str,
        outcome: Literal["worked", "worsened"],
        resolution_minutes: Optional[int],
        notes: Optional[str],
    ) -> tuple[bool, bool, list[MemoryCitation]]:
        """Retain a deduplicated, sanitized operator-verified debug outcome to Hindsight.

        Returns (retained_live, deduplicated_skip, citations).
        """
        clean_action = sanitize_two_stage(action_taken).text.strip()
        clean_notes = sanitize_two_stage(notes or "").text.strip() or None
        dedupe_key = (group_id, outcome, " ".join(clean_action.lower().split())[:160])
        if dedupe_key in self._retained_debug_keys:
            return False, True, []
        self._retained_debug_keys.add(dedupe_key)

        note_prefix = f"ErrorType={error_type}"
        merged_notes = f"{note_prefix}; {clean_notes}" if clean_notes else note_prefix
        retained_live, cits = await self.retain_incident_outcome(
            service=service,
            action_taken=clean_action,
            outcome=outcome,
            resolution_minutes=resolution_minutes,
            alert_id=group_id.upper(),
            notes=merged_notes,
        )
        return retained_live, False, cits

    async def retain_live_feed_incidents(
        self,
        incidents: list[LiveFeedIncident],
    ) -> tuple[bool, list[MemoryCitation], list[str]]:
        """Retain real-time Statuspage incidents into service:{service} and postmortem_playbook."""
        new_citations: list[MemoryCitation] = []
        banks_touched: set[str] = {PLAYBOOK_BANK}
        is_cached = get_demo_mode() == "cached" or not settings.hindsight_configured

        if not is_cached:
            client = self._require_client()
            await self.ensure_bank(PLAYBOOK_BANK, is_playbook=True)
            for svc in sorted({inc.service for inc in incidents}):
                await self.ensure_bank(service_bank_id(svc), is_playbook=False)

        for inc in incidents:
            svc_bank = service_bank_id(inc.service)
            banks_touched.add(svc_bank)
            date_str = inc.created_at[:10]
            outcome_val: Literal["worsened", "worked", "mixed", "observation"] = (
                "worked" if inc.status == "resolved" else "observation"
            )
            inc_label = f"{inc.provider.upper()}-{inc.id.split(':')[-1][:8].upper()}"

            svc_text = (
                f"[{inc_label} | {inc.provider} | {date_str} | {inc.status.upper()}] {inc.title}. "
                f"Live timeline: {inc.timeline_summary}"
            )
            pb_text = (
                f"[Live {inc.provider} Incident | {date_str}]: {inc.title} — "
                f"{inc.timeline_summary}"
            )
            svc_cit = MemoryCitation(
                memory_id=f"feed-{uuid.uuid4().hex[:10]}",
                bank_id=svc_bank,
                fact_type="world",
                date=date_str,
                outcome=outcome_val,
                incident_id=inc_label,
                summary=svc_text,
                score=0.99,
                tags=["live-statuspage", inc.provider.lower(), f"status:{inc.status}"],
                just_learned=True,
                source_url=inc.shortlink or None,
                source_org=inc.provider,
            )
            pb_cit = MemoryCitation(
                memory_id=f"feed-{uuid.uuid4().hex[:10]}",
                bank_id=PLAYBOOK_BANK,
                fact_type="observation",
                date=date_str,
                outcome=outcome_val,
                incident_id=inc_label,
                summary=pb_text,
                score=0.95,
                tags=["playbook", "live-statuspage", inc.provider.lower()],
                just_learned=True,
                source_url=inc.shortlink or None,
                source_org=inc.provider,
            )
            new_citations.extend([svc_cit, pb_cit])

            if is_cached:
                self._cached_session_citations.setdefault(svc_bank, []).insert(0, svc_cit)
                self._cached_session_citations.setdefault(PLAYBOOK_BANK, []).insert(0, pb_cit)
                self._cached_session_notes.setdefault(svc_bank, []).insert(0, svc_text)
                self._cached_session_notes.setdefault(PLAYBOOK_BANK, []).insert(0, pb_text)
            else:
                meta = {
                    "incident_id": inc_label,
                    "service": inc.service,
                    "date": date_str,
                    "outcome": outcome_val,
                    "source_org": inc.provider,
                }
                if inc.shortlink:
                    meta["source_url"] = inc.shortlink

                await asyncio.gather(
                    client.aretain(
                        bank_id=svc_bank,
                        content=svc_text,
                        timestamp=inc.created_at,
                        context="live_statuspage_incident",
                        document_id=f"{inc_label}:statuspage",
                        metadata=meta,
                        tags=["live-statuspage", inc.provider.lower(), f"status:{inc.status}"],
                    ),
                    client.aretain(
                        bank_id=PLAYBOOK_BANK,
                        content=pb_text,
                        timestamp=inc.created_at,
                        context="live_statuspage_playbook",
                        document_id=f"{inc_label}:statuspage:playbook",
                        metadata=meta,
                        tags=["playbook", "live-statuspage", inc.provider.lower()],
                    ),
                )

        return (not is_cached), new_citations, sorted(banks_touched)

    async def reflect_runbook_drift(
        self,
        *,
        service: str,
        runbook_markdown: str,
    ) -> tuple[str, list[MemoryCitation]]:
        """Run Hindsight reflect() to compare static runbook guidance vs live operational memory."""
        svc_bank = service_bank_id(service)

        if get_demo_mode() == "cached" or _FORCE_SNAPSHOT_READ.get() or not settings.hindsight_configured:
            snapshots = self._load_snapshots()
            svc_reflect = snapshots.get("services", {}).get(service, {}).get("reflect", {})
            pb_reflect = snapshots.get("playbook", {}).get("reflect", {})

            parts = []
            if svc_reflect.get("summary"):
                parts.append(svc_reflect["summary"])
            if pb_reflect.get("summary"):
                parts.append(pb_reflect["summary"])
            extra_notes = self._cached_session_notes.get(svc_bank, []) + self._cached_session_notes.get(
                PLAYBOOK_BANK, []
            )
            if extra_notes:
                parts.append("Live session updates retained during current incident:\n- " + "\n- ".join(extra_notes))

            raw_facts = list(svc_reflect.get("facts", [])) + list(pb_reflect.get("facts", []))
            session_cits = list(self._cached_session_citations.get(svc_bank, [])) + list(
                self._cached_session_citations.get(PLAYBOOK_BANK, [])
            )
            citations = self._dedupe_citations(session_cits + [MemoryCitation(**f) for f in raw_facts])[:12]
            return "\n\n".join(parts), citations

        client = self._require_client()
        reflect_query = (
            f"Audit this static runbook for service '{service}' against all remembered incidents and outcomes. "
            f"List every step or command in the runbook that worsened past outages or contradicts verified fixes, "
            f"cite incident IDs and dates, and specify exact replacement commands.\n\n"
            f"STATIC RUNBOOK:\n{runbook_markdown}"
        )

        async def _safe_reflect(bank: str) -> tuple[str, list[MemoryCitation]]:
            try:
                resp = await client.areflect(
                    bank_id=bank,
                    query=reflect_query,
                    budget="mid",
                    include_facts=True,
                )
                cits: list[MemoryCitation] = []
                if resp.based_on and resp.based_on.memories:
                    for fact in resp.based_on.memories:
                        cits.append(_citation_from_item(fact, bank))
                return (resp.text or "").strip(), cits
            except Exception as exc:
                logger.warning("Hindsight areflect failed for bank %s: %s", bank, exc)
                return "", []

        (svc_text, svc_cits), (pb_text, pb_cits) = await asyncio.gather(
            _safe_reflect(svc_bank),
            _safe_reflect(PLAYBOOK_BANK),
        )
        combined_text = "\n\n".join(p for p in [svc_text, pb_text] if p)
        if not combined_text:
            raise RuntimeError(
                f"Hindsight reflect returned empty output for {svc_bank} and {PLAYBOOK_BANK}. "
                "Verify HINDSIGHT_API_KEY and run `make seed` first."
            )
        return combined_text, self._dedupe_citations(svc_cits[:7] + pb_cits[:5])[:12]

    async def capture_snapshots_for_freeze(
        self,
        *,
        alerts: list[dict[str, Any]],
        runbook_markdown: str,
        services: list[str],
    ) -> dict[str, Any]:
        """Capture live recall and reflect outputs from Hindsight Cloud for offline frozen mode."""
        client = self._require_client()
        snapshot: dict[str, Any] = {"alerts": {}, "services": {}, "playbook": {}}

        for alert in alerts:
            svc = alert["service"]
            svc_bank = service_bank_id(svc)
            query = (
                f"Service: {svc}. Incident log:\n{alert['log_text'][:1800]}\n"
                f"Check failed actions that worsened past outages, blocked runbook commands, and verified safe fixes."
            )
            svc_resp, pb_resp = await asyncio.gather(
                client.arecall(
                    bank_id=svc_bank,
                    query=query,
                    budget="mid",
                    max_tokens=3000,
                    types=["world", "experience", "observation"],
                ),
                client.arecall(
                    bank_id=PLAYBOOK_BANK,
                    query=query,
                    budget="mid",
                    max_tokens=3000,
                    types=["world", "experience", "observation"],
                ),
            )
            svc_cits = self._dedupe_citations(
                [_citation_from_item(i, svc_bank) for i in (svc_resp.results or [])]
            )[:7]
            pb_cits = self._dedupe_citations(
                [_citation_from_item(i, PLAYBOOK_BANK) for i in (pb_resp.results or [])]
            )[:5]
            cits = self._dedupe_citations(svc_cits + pb_cits)[:12]
            snapshot["alerts"][alert["id"]] = [c.model_dump() for c in cits]

        for svc in services:
            svc_bank = service_bank_id(svc)
            recall_citations: list[dict[str, Any]] = []
            try:
                svc_recall = await client.arecall(
                    bank_id=svc_bank,
                    query=f"All historical incidents, failed actions, and verified fixes for {svc}",
                    budget="mid",
                    max_tokens=3000,
                    types=["world", "experience", "observation"],
                )
                recall_citations = [
                    _citation_from_item(i, svc_bank).model_dump()
                    for i in (svc_recall.results or [])
                ][:7]
            except Exception as exc:
                logger.info("Skipping unseeded recall bank %s during freeze: %s", svc_bank, exc)

            reflect_summary = ""
            reflect_facts: list[dict[str, Any]] = []
            if svc == "checkout-api":
                svc_reflect = await client.areflect(
                    bank_id=svc_bank,
                    query=(
                        f"Audit this static runbook for '{svc}' against all remembered incidents and outcomes. "
                        f"Identify dangerous instructions and verified replacements.\n\n{runbook_markdown}"
                    ),
                    budget="mid",
                    include_facts=True,
                )
                reflect_summary = (svc_reflect.text or "").strip()
                reflect_facts = [
                    _citation_from_item(f, svc_bank).model_dump()
                    for f in ((svc_reflect.based_on.memories if svc_reflect.based_on else None) or [])
                ][:7]

            snapshot["services"][svc] = {
                "recall_citations": recall_citations,
                "reflect": {
                    "summary": reflect_summary,
                    "facts": reflect_facts,
                },
            }

        pb_recall = await client.arecall(
            bank_id=PLAYBOOK_BANK,
            query="Cross-service anti-patterns, blocked actions, and verified production fixes",
            budget="mid",
            max_tokens=3000,
        )
        pb_reflect = await client.areflect(
            bank_id=PLAYBOOK_BANK,
            query=(
                f"Synthesize cross-service postmortem lessons that contradict this static runbook:\n\n{runbook_markdown}"
            ),
            budget="mid",
            include_facts=True,
        )
        pb_facts = [
            _citation_from_item(f, PLAYBOOK_BANK).model_dump()
            for f in ((pb_reflect.based_on.memories if pb_reflect.based_on else None) or [])
        ][:5]
        snapshot["playbook"] = {
            "recall_citations": [_citation_from_item(i, PLAYBOOK_BANK).model_dump() for i in (pb_recall.results or [])],
            "reflect": {
                "summary": (pb_reflect.text or "").strip(),
                "facts": pb_facts,
            },
        }
        return snapshot


hindsight_memory = HindsightMemoryAdapter()
