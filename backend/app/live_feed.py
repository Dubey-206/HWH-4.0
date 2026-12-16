from __future__ import annotations

import asyncio
import json
import logging
from datetime import datetime, timezone
from typing import Any

import httpx

from app.config import get_demo_mode, get_live_feed_snapshot_path
from app.schemas import LiveFeedIncident, LiveFeedResponse

logger = logging.getLogger(__name__)

STATUSPAGE_PROVIDERS: list[dict[str, str]] = [
    {
        "provider": "GitHub",
        "service": "github-platform",
        "url": "https://www.githubstatus.com/api/v2/incidents.json",
    },
    {
        "provider": "Cloudflare",
        "service": "cloudflare-edge",
        "url": "https://www.cloudflarestatus.com/api/v2/incidents.json",
    },
    {
        "provider": "Supabase",
        "service": "supabase-db",
        "url": "https://status.supabase.com/api/v2/incidents.json",
    },
    {
        "provider": "Vercel",
        "service": "vercel-edge",
        "url": "https://www.vercel-status.com/api/v2/incidents.json",
    },
]


def _utc_now_iso() -> str:
    return datetime.now(timezone.utc).isoformat().replace("+00:00", "Z")


def _format_incident(raw: dict[str, Any], provider: str, service: str) -> LiveFeedIncident:
    inc_id = str(raw.get("id", "unknown"))
    title = str(raw.get("name", "Untitled Incident")).strip()
    impact = str(raw.get("impact", "minor")).lower()
    status = str(raw.get("status", "investigating")).lower()
    created_at = str(raw.get("created_at") or _utc_now_iso())
    updated_at = str(raw.get("updated_at") or created_at)
    shortlink = str(raw.get("shortlink") or "")

    updates = list(raw.get("incident_updates") or [])
    update_lines: list[str] = []
    for up in updates[:5]:
        u_ts = str(up.get("created_at") or updated_at)
        u_status = str(up.get("status") or status).upper()
        u_body = " ".join(str(up.get("body") or "").split())
        if u_body:
            update_lines.append(f"{u_ts} [{u_status}] {u_body}")

    timeline_summary = (
        " ".join(str(updates[0].get("body") or "").split())[:260]
        if updates
        else title
    )
    if not timeline_summary:
        timeline_summary = title

    log_header = (
        f"{created_at} ALERT [{provider}-Statuspage] service={service} "
        f"incident_id={provider.upper()}-{inc_id} impact={impact.upper()} status={status.upper()}\n"
        f"Incident: {title}\n"
        f"Source: {shortlink or 'public-statuspage-feed'}"
    )
    log_body = "\n".join(update_lines) if update_lines else f"{updated_at} [{status.upper()}] {title}"
    log_text = f"{log_header}\n{log_body}"

    return LiveFeedIncident(
        id=f"{provider.lower()}:{inc_id}",
        provider=provider,
        service=service,
        title=title,
        impact=impact,
        status=status,
        created_at=created_at,
        updated_at=updated_at,
        shortlink=shortlink,
        timeline_summary=timeline_summary,
        log_text=log_text,
    )


async def fetch_live_public_incidents(
    *,
    provider_filter: str = "all",
    limit: int = 16,
    force_live: bool = False,
) -> LiveFeedResponse:
    """Fetch real-time public engineering incidents from Statuspage APIs or cached snapshot."""
    if get_demo_mode() == "cached" and not force_live:
        snap_path = get_live_feed_snapshot_path()
        if not snap_path.exists():
            return LiveFeedResponse(
                mode="cached",
                source="cached_snapshot",
                fetched_at=_utc_now_iso(),
                providers=[p["provider"] for p in STATUSPAGE_PROVIDERS],
                incidents=[],
            )
        raw = json.loads(snap_path.read_text(encoding="utf-8"))
        resp = LiveFeedResponse.model_validate(raw)
        items = resp.incidents
        if provider_filter.lower() != "all":
            items = [i for i in items if i.provider.lower() == provider_filter.lower()]
        return resp.model_copy(update={"mode": "cached", "incidents": items[:limit]})

    targets = STATUSPAGE_PROVIDERS
    if provider_filter.lower() != "all":
        targets = [p for p in STATUSPAGE_PROVIDERS if p["provider"].lower() == provider_filter.lower()]

    async def _fetch_one(client: httpx.AsyncClient, cfg: dict[str, str]) -> list[LiveFeedIncident]:
        try:
            r = await client.get(cfg["url"])
            r.raise_for_status()
            payload = r.json()
            raw_list = list(payload.get("incidents") or [])[:6]
            return [_format_incident(item, cfg["provider"], cfg["service"]) for item in raw_list]
        except Exception as exc:
            logger.warning("Failed to fetch Statuspage feed for %s: %s", cfg["provider"], exc)
            return []

    async with httpx.AsyncClient(
        timeout=12.0,
        headers={"User-Agent": "RunbookDrift/1.0 (SRE-Memory-Agent)"},
        follow_redirects=True,
    ) as client:
        batches = await asyncio.gather(*[_fetch_one(client, cfg) for cfg in targets])

    combined = [item for batch in batches for item in batch]
    combined.sort(key=lambda x: x.created_at, reverse=True)

    return LiveFeedResponse(
        mode=get_demo_mode(),
        source="live_api",
        fetched_at=_utc_now_iso(),
        providers=[cfg["provider"] for cfg in targets],
        incidents=combined[:limit],
    )
