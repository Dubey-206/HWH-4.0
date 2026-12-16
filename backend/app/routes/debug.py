from __future__ import annotations

import json
import re
from typing import Literal, Optional, Union

from fastapi import APIRouter, Depends, File, Form, HTTPException, Query, Request, Response, UploadFile
from fastapi.responses import PlainTextResponse, StreamingResponse

from app.config import require_configured_debug_token, settings
from app.debug.collector_guard import CollectorSecurityError
from app.debug.investigator import (
    apply_developer_action,
    compare_debug_group,
    format_report_markdown,
    investigate_debug_group,
    record_debug_outcome,
)
from app.debug.normalizer import normalize_ingest_event
from app.debug.queue import debug_investigation_queue
from app.debug.sanitizer import PayloadValidationError, validate_payload_size, validate_upload_file
from app.debug.schemas import (
    DebugAnalyticsResponse,
    DebugCollectorHeartbeatRequest,
    DebugCompareResponse,
    DebugDeveloperActionRequest,
    DebugDeveloperActionResponse,
    DebugErrorGroup,
    DebugGroupDetail,
    DebugIngestBatchRequest,
    DebugIngestEvent,
    DebugIngestResponse,
    DebugInvestigateRequest,
    DebugModeType,
    DebugOutcomeRequest,
    DebugOutcomeResponse,
    DebugProject,
    DebugProjectRegisterRequest,
    DebugProjectUpdateRequest,
    DebugReport,
    NormalizedDebugEvent,
)
from app.debug.security import (
    DEBUG_SESSION_COOKIE_NAME,
    DebugPrincipal,
    clear_debug_session_cookie,
    create_debug_session_cookie_value,
    enforce_debug_rate_limit,
    require_debug_auth,
    require_debug_header_token,
    revoke_debug_session_cookie,
    set_debug_session_cookie,
)
from app.debug.store import (
    compute_analytics,
    delete_project,
    get_debug_report,
    get_group_detail,
    ingest_normalized_events_detailed,
    list_events,
    list_groups,
    list_projects,
    record_collector_heartbeat,
    register_project,
    update_project,
)
from app.debug.stream import debug_broadcaster

router = APIRouter(prefix="/debug", tags=["live-debug-intelligence"])

_NODE_AT_RE = re.compile(r"^\s+at\s+")
_LEVEL_RE = re.compile(r"\b(CRITICAL|FATAL|ERROR|WARN|WARNING|INFO|DEBUG)\b", re.IGNORECASE)


def _rate_limit(scope: str):
    def _dep(request: Request) -> None:
        enforce_debug_rate_limit(request, scope=scope)

    return _dep


def _split_uploaded_log_blocks(text: str) -> list[str]:
    blocks: list[str] = []
    current: list[str] = []
    in_py_trace = False

    def _flush() -> None:
        if current:
            blocks.append("\n".join(current))
            current.clear()

    for raw_line in text.splitlines():
        line = raw_line.rstrip("\r\n")
        if not line.strip():
            _flush()
            in_py_trace = False
            continue
        if "Traceback (most recent call last):" in line:
            _flush()
            in_py_trace = True
            current.append(line)
            continue
        if in_py_trace:
            current.append(line)
            if not line.startswith((" ", "\t")) and ":" in line:
                _flush()
                in_py_trace = False
            continue
        if current and (_NODE_AT_RE.match(line) or line.startswith((" ", "\t"))):
            current.append(line)
            continue
        _flush()
        current.append(line)
    _flush()
    return blocks


@router.post("/auth/session")
async def create_debug_session(
    request: Request,
    response: Response,
    _rl: None = Depends(_rate_limit("debug_auth")),
    principal: DebugPrincipal = Depends(require_debug_header_token),
) -> dict[str, object]:
    """Exchange a valid header debug token for an HttpOnly SameSite=Lax session cookie."""
    cookie_val = create_debug_session_cookie_value(require_configured_debug_token())
    set_debug_session_cookie(response, request, cookie_val)
    return {
        "authenticated": True,
        "auth_method": "cookie",
        "token_fingerprint": principal.token_fingerprint,
        "expires_in_seconds": settings.debug_session_ttl_seconds,
    }


@router.post("/auth/logout")
async def clear_debug_session(
    request: Request,
    response: Response,
    _rl: None = Depends(_rate_limit("debug_auth")),
    _principal: DebugPrincipal = Depends(require_debug_auth),
) -> dict[str, bool]:
    """Revoke the current session server-side and clear the HttpOnly debug cookie."""
    cookie_val = request.cookies.get(DEBUG_SESSION_COOKIE_NAME, "")
    if cookie_val:
        revoke_debug_session_cookie(cookie_val, require_configured_debug_token())
    clear_debug_session_cookie(response)
    return {"authenticated": False}


@router.get("/security/status")
async def get_debug_security_status(
    _rl: None = Depends(_rate_limit("debug_status")),
    principal: DebugPrincipal = Depends(require_debug_auth),
) -> dict[str, object]:
    """Return non-secret security posture for authenticated debug operators."""
    return {
        "authenticated": True,
        "auth_method": principal.auth_method,
        "token_fingerprint": principal.token_fingerprint,
        "query_token_rejected": True,
        "two_stage_redaction_enabled": True,
        "pattern_redaction_guarantee": "best-effort-pattern-based-cannot-guarantee-all-custom-secrets",
        "process_wrapping_enabled": False,
        "read_only_default": True,
        "csrf_protection_enabled": True,
        "max_payload_bytes": settings.debug_max_payload_bytes,
        "max_batch_size": settings.debug_max_batch_size,
        "max_upload_bytes": settings.debug_max_upload_bytes,
        "rate_limit": {
            "requests": settings.debug_rate_limit_requests,
            "window_seconds": settings.debug_rate_limit_window_seconds,
            "scope": "single-process-in-memory",
        },
    }


@router.post("/ingest", response_model=DebugIngestResponse)
async def post_debug_ingest(
    request: Request,
    payload: Union[DebugIngestBatchRequest, DebugIngestEvent],
    _rl: None = Depends(_rate_limit("debug_ingest")),
    _principal: DebugPrincipal = Depends(require_debug_auth),
) -> DebugIngestResponse:
    """Ingest, sanitize, normalize, classify, and group single or batched log events."""
    raw_body = await request.body()
    raw_items = payload.events if isinstance(payload, DebugIngestBatchRequest) else [payload]

    if len(raw_items) > settings.debug_max_batch_size:
        raise HTTPException(
            status_code=413,
            detail=f"Batch size ({len(raw_items)}) exceeds max allowed ({settings.debug_max_batch_size}).",
        )

    max_batch_bytes = settings.debug_max_payload_bytes * min(len(raw_items), settings.debug_max_batch_size)
    try:
        validate_payload_size(raw_body, max_bytes=max_batch_bytes)
        normalized: list[NormalizedDebugEvent] = []
        for item in raw_items:
            validate_payload_size(item.model_dump(), max_bytes=settings.debug_max_payload_bytes)
            normalized.append(normalize_ingest_event(item))
    except PayloadValidationError as exc:
        status_code = 413 if "exceeds" in str(exc).lower() else 400
        raise HTTPException(status_code=status_code, detail=str(exc)) from exc

    persist_res = ingest_normalized_events_detailed(normalized)
    for ev in persist_res.events:
        await debug_broadcaster.publish("event_ingested", ev.model_dump())
    for grp in persist_res.groups:
        await debug_broadcaster.publish("group_updated", grp.model_dump())

    auto_queued: list[str] = []
    if settings.debug_auto_investigate_enabled:
        for gid in persist_res.auto_investigate_group_ids:
            queued, _why = await debug_investigation_queue.enqueue(gid, reason="auto_ingest")
            if queued:
                auto_queued.append(gid)

    return DebugIngestResponse(
        ingested_count=len(persist_res.events),
        deduplicated_count=persist_res.deduplicated_count,
        redaction_count=sum(e.redaction_count for e in persist_res.events),
        auto_queued_groups=auto_queued,
        events=persist_res.events,
        groups=persist_res.groups,
    )


@router.post("/upload", response_model=DebugIngestResponse)
async def post_debug_upload(
    file: UploadFile = File(...),
    mode: DebugModeType = Form(default="dev"),
    application: str = Form(default="local-project"),
    service: str = Form(default="checkout-api"),
    environment: str = Form(default="dev"),
    _rl: None = Depends(_rate_limit("debug_upload")),
    _principal: DebugPrincipal = Depends(require_debug_auth),
) -> DebugIngestResponse:
    """Validate and ingest an explicitly uploaded UTF-8 log file."""
    raw_bytes = await file.read(settings.debug_max_upload_bytes + 1)
    try:
        text = validate_upload_file(file.filename or "", raw_bytes)
    except PayloadValidationError as exc:
        status_code = 413 if "exceeds" in str(exc).lower() else 400
        raise HTTPException(status_code=status_code, detail=str(exc)) from exc

    raw_items: list[DebugIngestEvent] = []
    if (file.filename or "").lower().endswith(".json"):
        try:
            loaded = json.loads(text)
            if isinstance(loaded, list):
                raw_items = [
                    DebugIngestEvent.model_validate(
                        {"mode": mode, "application": application, "service": service, "environment": environment, **x}
                    )
                    if isinstance(x, dict)
                    else DebugIngestEvent(mode=mode, application=application, service=service, environment=environment, raw_log=str(x))
                    for x in loaded[: settings.debug_max_batch_size]
                ]
            elif isinstance(loaded, dict):
                raw_items = [
                    DebugIngestEvent.model_validate(
                        {"mode": mode, "application": application, "service": service, "environment": environment, **loaded}
                    )
                ]
        except Exception:
            raw_items = []

    if not raw_items:
        blocks = _split_uploaded_log_blocks(text)[: settings.debug_max_batch_size]
        if not blocks:
            raise HTTPException(status_code=400, detail="Uploaded file contained no log events.")
        for block in blocks:
            lvl_match = _LEVEL_RE.search(block.splitlines()[0])
            level = lvl_match.group(1).upper() if lvl_match else "ERROR"
            if level == "WARNING":
                level = "WARN"
            raw_items.append(
                DebugIngestEvent(
                    mode=mode,
                    application=application,
                    service=service,
                    environment=environment,
                    level=level,
                    raw_log=block,
                )
            )

    try:
        normalized = [normalize_ingest_event(item) for item in raw_items]
    except PayloadValidationError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

    persist_res = ingest_normalized_events_detailed(normalized)
    for ev in persist_res.events:
        await debug_broadcaster.publish("event_ingested", ev.model_dump())
    for grp in persist_res.groups:
        await debug_broadcaster.publish("group_updated", grp.model_dump())

    auto_queued: list[str] = []
    if settings.debug_auto_investigate_enabled:
        for gid in persist_res.auto_investigate_group_ids:
            queued, _why = await debug_investigation_queue.enqueue(gid, reason="auto_upload")
            if queued:
                auto_queued.append(gid)

    return DebugIngestResponse(
        ingested_count=len(persist_res.events),
        deduplicated_count=persist_res.deduplicated_count,
        redaction_count=sum(e.redaction_count for e in persist_res.events),
        auto_queued_groups=auto_queued,
        events=persist_res.events,
        groups=persist_res.groups,
    )


@router.get("/stream")
async def get_debug_stream(
    _rl: None = Depends(_rate_limit("debug_stream")),
    _principal: DebugPrincipal = Depends(require_debug_auth),
) -> StreamingResponse:
    """Authenticated Server-Sent Events stream (header token or HttpOnly cookie only)."""
    return StreamingResponse(
        debug_broadcaster.stream(),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-store",
            "X-Accel-Buffering": "no",
        },
    )


@router.get("/events", response_model=list[NormalizedDebugEvent])
async def get_debug_events(
    mode: str = Query(default="all"),
    service: str = Query(default="all"),
    environment: str = Query(default="all"),
    severity: str = Query(default="all"),
    log_level: str = Query(default="all"),
    category: str = Query(default="all"),
    group_id: Optional[str] = Query(default=None),
    time_range: str = Query(default="24h"),
    since: Optional[str] = Query(default=None),
    until: Optional[str] = Query(default=None),
    q: str = Query(default=""),
    sort_by: Literal["occurred_at", "severity"] = Query(default="occurred_at"),
    sort_dir: Literal["asc", "desc"] = Query(default="desc"),
    offset: int = Query(default=0, ge=0),
    limit: int = Query(default=100, ge=1, le=500),
    _rl: None = Depends(_rate_limit("debug_read")),
    _principal: DebugPrincipal = Depends(require_debug_auth),
) -> list[NormalizedDebugEvent]:
    return list_events(
        mode=mode,
        service=service,
        environment=environment,
        severity=severity,
        log_level=log_level,
        category=category,
        group_id=group_id,
        time_range=time_range,
        since=since,
        until=until,
        q=q,
        sort_by=sort_by,
        sort_dir=sort_dir,
        offset=offset,
        limit=limit,
    )


@router.get("/groups", response_model=list[DebugErrorGroup])
async def get_debug_groups(
    mode: str = Query(default="all"),
    service: str = Query(default="all"),
    environment: str = Query(default="all"),
    severity: str = Query(default="all"),
    category: str = Query(default="all"),
    status: str = Query(default="all"),
    time_range: str = Query(default="24h"),
    q: str = Query(default=""),
    sort_by: Literal["last_seen", "occurrence_count", "severity"] = Query(default="last_seen"),
    sort_dir: Literal["asc", "desc"] = Query(default="desc"),
    offset: int = Query(default=0, ge=0),
    limit: int = Query(default=50, ge=1, le=200),
    _rl: None = Depends(_rate_limit("debug_read")),
    _principal: DebugPrincipal = Depends(require_debug_auth),
) -> list[DebugErrorGroup]:
    return list_groups(
        mode=mode,
        service=service,
        environment=environment,
        severity=severity,
        category=category,
        status=status,
        time_range=time_range,
        q=q,
        sort_by=sort_by,
        sort_dir=sort_dir,
        offset=offset,
        limit=limit,
    )


@router.get("/groups/{group_id}", response_model=DebugGroupDetail)
async def get_debug_group_detail(
    group_id: str,
    _rl: None = Depends(_rate_limit("debug_read")),
    _principal: DebugPrincipal = Depends(require_debug_auth),
) -> DebugGroupDetail:
    detail = get_group_detail(group_id)
    if detail is None:
        raise HTTPException(status_code=404, detail=f"Debug group '{group_id}' not found.")
    return detail


@router.post("/groups/{group_id}/investigate", response_model=DebugReport)
async def post_investigate_debug_group(
    group_id: str,
    req: DebugInvestigateRequest | None = None,
    _rl: None = Depends(_rate_limit("debug_investigate")),
    _principal: DebugPrincipal = Depends(require_debug_auth),
) -> DebugReport:
    payload = req or DebugInvestigateRequest()
    try:
        return await investigate_debug_group(
            group_id,
            force=payload.force,
            code_context=payload.code_context,
        )
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc


@router.post("/groups/{group_id}/outcome", response_model=DebugOutcomeResponse)
async def post_debug_group_outcome(
    group_id: str,
    req: DebugOutcomeRequest,
    _rl: None = Depends(_rate_limit("debug_outcome")),
    _principal: DebugPrincipal = Depends(require_debug_auth),
) -> DebugOutcomeResponse:
    try:
        return await record_debug_outcome(group_id, req)
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc


@router.post("/groups/{group_id}/action", response_model=DebugDeveloperActionResponse)
async def post_debug_developer_action(
    group_id: str,
    req: DebugDeveloperActionRequest,
    _rl: None = Depends(_rate_limit("debug_outcome")),
    _principal: DebugPrincipal = Depends(require_debug_auth),
) -> DebugDeveloperActionResponse:
    try:
        return await apply_developer_action(group_id, req)
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc


@router.post("/groups/{group_id}/compare", response_model=DebugCompareResponse)
async def post_debug_group_compare(
    group_id: str,
    _rl: None = Depends(_rate_limit("debug_investigate")),
    _principal: DebugPrincipal = Depends(require_debug_auth),
) -> DebugCompareResponse:
    try:
        return await compare_debug_group(group_id)
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc


@router.get("/reports/{report_id}/export")
async def export_debug_report(
    report_id: str,
    format: Literal["md", "json"] = Query(default="md"),
    _rl: None = Depends(_rate_limit("debug_read")),
    _principal: DebugPrincipal = Depends(require_debug_auth),
) -> Response:
    report = get_debug_report(report_id)
    if report is None:
        raise HTTPException(status_code=404, detail=f"Debug report '{report_id}' not found.")
    safe_id = re.sub(r"[^A-Za-z0-9_-]", "", report_id) or "debug-report"
    if format == "json":
        return Response(
            content=report.model_dump_json(indent=2),
            media_type="application/json",
            headers={"Content-Disposition": f'attachment; filename="{safe_id}.json"'},
        )
    return PlainTextResponse(
        content=format_report_markdown(report),
        media_type="text/markdown",
        headers={"Content-Disposition": f'attachment; filename="{safe_id}.md"'},
    )


@router.get("/analytics", response_model=DebugAnalyticsResponse)
async def get_debug_analytics(
    mode: str = Query(default="all"),
    service: str = Query(default="all"),
    environment: str = Query(default="all"),
    time_range: str = Query(default="24h"),
    _rl: None = Depends(_rate_limit("debug_read")),
    _principal: DebugPrincipal = Depends(require_debug_auth),
) -> DebugAnalyticsResponse:
    return compute_analytics(
        mode=mode,
        service=service,
        environment=environment,
        time_range=time_range,
    )


@router.get("/projects", response_model=list[DebugProject])
async def get_debug_projects(
    _rl: None = Depends(_rate_limit("debug_read")),
    _principal: DebugPrincipal = Depends(require_debug_auth),
) -> list[DebugProject]:
    return list_projects()


@router.post("/projects", response_model=DebugProject)
async def post_debug_project(
    req: DebugProjectRegisterRequest,
    _rl: None = Depends(_rate_limit("debug_projects")),
    _principal: DebugPrincipal = Depends(require_debug_auth),
) -> DebugProject:
    try:
        return register_project(req)
    except (CollectorSecurityError, ValueError) as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@router.patch("/projects/{project_id}", response_model=DebugProject)
async def patch_debug_project(
    project_id: str,
    req: DebugProjectUpdateRequest,
    _rl: None = Depends(_rate_limit("debug_projects")),
    _principal: DebugPrincipal = Depends(require_debug_auth),
) -> DebugProject:
    updated = update_project(project_id, req)
    if updated is None:
        raise HTTPException(status_code=404, detail=f"Project '{project_id}' not found.")
    await debug_broadcaster.publish("project_updated", updated.model_dump())
    return updated


@router.delete("/projects/{project_id}")
async def remove_debug_project(
    project_id: str,
    _rl: None = Depends(_rate_limit("debug_projects")),
    _principal: DebugPrincipal = Depends(require_debug_auth),
) -> dict[str, object]:
    deleted = delete_project(project_id)
    if not deleted:
        raise HTTPException(status_code=404, detail=f"Project '{project_id}' not found.")
    await debug_broadcaster.publish("project_removed", {"project_id": project_id})
    return {"deleted": True, "project_id": project_id}


@router.post("/collector/heartbeat")
async def post_collector_heartbeat(
    req: DebugCollectorHeartbeatRequest,
    _rl: None = Depends(_rate_limit("debug_ingest")),
    _principal: DebugPrincipal = Depends(require_debug_auth),
) -> dict[str, object]:
    proj = record_collector_heartbeat(req)
    if proj is not None:
        await debug_broadcaster.publish("collector_heartbeat", proj.model_dump())
    return {
        "acknowledged": True,
        "matched_project": proj.model_dump() if proj is not None else None,
        "queue_depth": debug_investigation_queue.queue_depth(),
    }
