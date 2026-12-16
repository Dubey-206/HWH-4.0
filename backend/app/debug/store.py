"""SQLite/SQLModel operational persistence and real-data analytics for Live Debug Intelligence."""

from __future__ import annotations

import json
import math
import uuid
from collections import Counter, defaultdict
from datetime import datetime, timedelta, timezone
from pathlib import Path, PurePosixPath
from typing import Literal, Optional

from sqlmodel import Session, select

from dataclasses import dataclass, field as dc_field

from app.config import settings
from app.db import (
    DebugErrorGroupRow,
    DebugLogEventRow,
    DebugProjectRow,
    DebugReportRow,
    DebugTimelineEventRow,
    get_engine,
    init_db,
    utc_now_iso,
)
from app.debug.collector_guard import _assert_no_raw_traversal, _assert_safe_relative_segments
from app.debug.schemas import (
    CategorySlice,
    ChartBucket,
    DebugAnalyticsResponse,
    DebugCollectorHeartbeatRequest,
    DebugErrorGroup,
    DebugGroupDetail,
    DebugKpiSummary,
    DebugProject,
    DebugProjectRegisterRequest,
    DebugProjectUpdateRequest,
    DebugReport,
    DebugTimelineEvent,
    LatencyPercentiles,
    NewVsRecurringBreakdown,
    NormalizedDebugEvent,
    OutcomeBreakdown,
    RecurringPatternItem,
    ServiceSlice,
    SeveritySlice,
    TrendBucket,
)

_SEVERITY_RANK = {"low": 0, "medium": 1, "high": 2, "critical": 3}

_CATEGORY_RULES: tuple[tuple[str, tuple[str, ...]], ...] = (
    (
        "Database errors",
        (
            "postgres",
            "pgbouncer",
            "sqlalchemy",
            "asyncpg",
            "psycopg",
            "queuepool",
            "preparedstatement",
            "prepared statement",
            "redis",
            "sqlite",
            "mysql",
            "mongodb",
            "database",
            "sql",
            "deadlock",
            "db_pool",
        ),
    ),
    (
        "Authentication failures",
        (
            "auth",
            "jwt",
            "oauth",
            "token",
            "unauthorized",
            "forbidden",
            "credential",
            "permission",
            "401",
            "403",
            "signature",
        ),
    ),
    (
        "Network failures",
        (
            "socket",
            "econnrefused",
            "econnreset",
            "dns",
            "network",
            "unreachable",
            "connection refused",
            "connection reset",
            "tls",
            "ssl",
            "502",
            "503",
            "504",
            "gateway timeout",
        ),
    ),
    (
        "Configuration errors",
        (
            "config",
            "environment variable",
            "missing key",
            "dsn",
            "yaml",
            "toml",
            "misconfig",
            "env",
            "setting",
            "validationerror",
        ),
    ),
    (
        "API failures",
        (
            "http",
            "endpoint",
            "webhook",
            "rate limit",
            "429",
            "500",
            "rest",
            "graphql",
            "apierror",
            "status code",
        ),
    ),
)


def classify_error_category(error_type: str, text: str) -> str:
    """Deterministically map an ingested error to a grounded operational category."""
    combined = f"{error_type} {text}".lower()
    for category, keywords in _CATEGORY_RULES:
        if any(kw in combined for kw in keywords):
            return category
    return "Runtime exceptions"


def _normalize_log_level_bucket(level: str, severity: str) -> str:
    up = (level or "").strip().upper()
    if up in {"CRITICAL", "FATAL", "ALERT", "EMERG"} or severity == "critical":
        return "Critical"
    if up in {"WARN", "WARNING"}:
        return "Warning"
    if up in {"INFO", "NOTICE"}:
        return "Info"
    if up in {"DEBUG", "TRACE"}:
        return "Debug"
    return "Error"

_TIME_RANGES: dict[str, Optional[timedelta]] = {
    "15m": timedelta(minutes=15),
    "1h": timedelta(hours=1),
    "6h": timedelta(hours=6),
    "24h": timedelta(hours=24),
    "7d": timedelta(days=7),
    "all": None,
}


def _parse_iso(ts: str) -> datetime:
    dt = datetime.fromisoformat(ts.replace("Z", "+00:00"))
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(timezone.utc)


def _cutoff_iso(time_range: str) -> Optional[str]:
    delta = _TIME_RANGES.get(time_range.lower())
    if delta is None:
        return None
    return (datetime.now(timezone.utc) - delta).isoformat().replace("+00:00", "Z")


def _row_to_event(row: DebugLogEventRow) -> NormalizedDebugEvent:
    return NormalizedDebugEvent(
        event_id=row.event_id,
        idempotency_key=row.idempotency_key,
        group_id=row.group_id,
        fingerprint=row.fingerprint,
        mode=row.mode,  # type: ignore[arg-type]
        application=row.application,
        service=row.service,
        environment=row.environment,
        log_level=row.log_level,
        severity=row.severity,  # type: ignore[arg-type]
        error_type=row.error_type,
        message=row.message,
        stack_trace=row.stack_trace,
        trace_id=row.trace_id,
        request_id=row.request_id,
        source_file=row.source_file,
        line_number=row.line_number,
        language=row.language,  # type: ignore[arg-type]
        code_context=row.code_context,
        redaction_count=row.redaction_count,
        injection_markers=json.loads(row.injection_markers_json or "[]"),
        metadata=json.loads(row.metadata_json or "{}"),
        latency_ms=row.latency_ms,
        occurred_at=row.occurred_at,
        ingested_at=row.ingested_at,
    )


def _row_to_group(row: DebugErrorGroupRow) -> DebugErrorGroup:
    envs = json.loads(row.environments_json or "[]") or [row.environment]
    apps = json.loads(row.applications_json or "[]") or [row.application]
    return DebugErrorGroup(
        group_id=row.group_id,
        fingerprint=row.fingerprint,
        mode=row.mode,  # type: ignore[arg-type]
        application=row.application,
        service=row.service,
        environment=row.environment,
        error_type=row.error_type,
        title=row.title,
        severity=row.severity,  # type: ignore[arg-type]
        status=row.status,  # type: ignore[arg-type]
        occurrence_count=row.occurrence_count,
        first_seen=row.first_seen,
        last_seen=row.last_seen,
        source_file=row.source_file,
        line_number=row.line_number,
        latest_report_id=row.latest_report_id,
        last_investigated_at=row.last_investigated_at,
        resolved_at=row.resolved_at,
        resolution_minutes=row.resolution_minutes,
        is_recurring=bool(row.is_recurring),
        pattern_changed=bool(row.pattern_changed),
        change_summary=row.change_summary,
        environments_seen=envs,
        applications_seen=apps,
        investigation_state=row.investigation_state or "idle",
        investigation_error=row.investigation_error,
        resolution_stage=row.resolution_stage or "grouped",
        developer_action_status=row.developer_action_status,
        action_taken=row.action_taken,
        verification_notes=row.verification_notes,
        verification_passed=row.verification_passed,
        acknowledged_at=row.acknowledged_at,
    )


@dataclass
class DetailedIngestResult:
    events: list[NormalizedDebugEvent] = dc_field(default_factory=list)
    groups: list[DebugErrorGroup] = dc_field(default_factory=list)
    deduplicated_count: int = 0
    auto_investigate_group_ids: list[str] = dc_field(default_factory=list)


def ingest_normalized_events_detailed(
    events: list[NormalizedDebugEvent],
) -> DetailedIngestResult:
    """Persist sanitized debug events with idempotency, pattern change detection, and project linking."""
    init_db()
    engine = get_engine()
    persisted_events: list[NormalizedDebugEvent] = []
    touched_groups: dict[str, DebugErrorGroup] = {}
    auto_candidates: list[str] = []
    dedup_count = 0
    now = utc_now_iso()

    with Session(engine) as session:
        for ev in events:
            if ev.idempotency_key:
                existing_ev = session.exec(
                    select(DebugLogEventRow).where(DebugLogEventRow.idempotency_key == ev.idempotency_key)
                ).first()
                if existing_ev is not None:
                    dedup_count += 1
                    continue

            session.add(
                DebugLogEventRow(
                    event_id=ev.event_id,
                    idempotency_key=ev.idempotency_key,
                    group_id=ev.group_id,
                    fingerprint=ev.fingerprint,
                    mode=ev.mode,
                    application=ev.application,
                    service=ev.service,
                    environment=ev.environment,
                    log_level=ev.log_level,
                    severity=ev.severity,
                    error_type=ev.error_type,
                    message=ev.message,
                    stack_trace=ev.stack_trace,
                    trace_id=ev.trace_id,
                    request_id=ev.request_id,
                    source_file=ev.source_file,
                    line_number=ev.line_number,
                    language=ev.language,
                    code_context=ev.code_context,
                    redaction_count=ev.redaction_count,
                    injection_markers_json=json.dumps(ev.injection_markers),
                    metadata_json=json.dumps(ev.metadata),
                    latency_ms=ev.latency_ms,
                    occurred_at=ev.occurred_at,
                    ingested_at=ev.ingested_at,
                )
            )
            persisted_events.append(ev)

            # Update linked registered project telemetry if matched by project_id or (service, environment)
            proj_id = ev.metadata.get("project_id") if isinstance(ev.metadata, dict) else None
            proj_row = None
            if proj_id:
                proj_row = session.exec(
                    select(DebugProjectRow).where(DebugProjectRow.project_id == str(proj_id))
                ).first()
            if proj_row is None:
                proj_row = session.exec(
                    select(DebugProjectRow)
                    .where(DebugProjectRow.service == ev.service)
                    .where(DebugProjectRow.environment == ev.environment)
                ).first()
            if proj_row is not None:
                proj_row.last_event_at = ev.occurred_at
                proj_row.last_collected_at = now
                proj_row.events_ingested_count = (proj_row.events_ingested_count or 0) + 1
                if proj_row.monitoring_enabled:
                    proj_row.monitoring_status = "online"
                    proj_row.last_heartbeat_at = now
                session.add(proj_row)

            group = session.exec(
                select(DebugErrorGroupRow).where(DebugErrorGroupRow.fingerprint == ev.fingerprint)
            ).first()
            first_line = ev.message.splitlines()[0][:140]
            if group is None:
                group = DebugErrorGroupRow(
                    group_id=ev.group_id,
                    fingerprint=ev.fingerprint,
                    mode=ev.mode,
                    application=ev.application,
                    service=ev.service,
                    environment=ev.environment,
                    error_type=ev.error_type,
                    title=f"{ev.error_type}: {first_line}",
                    severity=ev.severity,
                    status="active",
                    occurrence_count=1,
                    first_seen=ev.occurred_at,
                    last_seen=ev.occurred_at,
                    source_file=ev.source_file,
                    line_number=ev.line_number,
                    is_recurring=False,
                    pattern_changed=False,
                    environments_json=json.dumps([ev.environment]),
                    applications_json=json.dumps([ev.application]),
                    investigation_state="idle",
                    resolution_stage="grouped",
                )
                session.add(group)
                session.add(
                    DebugTimelineEventRow(
                        group_id=ev.group_id,
                        stage="detected",
                        detail=f"Detected {ev.error_type} on {ev.service} ({ev.environment}).",
                        created_at=ev.ingested_at,
                    )
                )
                session.add(
                    DebugTimelineEventRow(
                        group_id=ev.group_id,
                        stage="grouped",
                        detail=f"Created error group {ev.group_id} (fingerprint {ev.fingerprint[:10]}).",
                        created_at=ev.ingested_at,
                    )
                )
                if ev.group_id not in auto_candidates:
                    auto_candidates.append(ev.group_id)
            else:
                group.occurrence_count += 1
                group.is_recurring = group.occurrence_count > 1
                if ev.occurred_at > group.last_seen:
                    group.last_seen = ev.occurred_at

                envs = json.loads(group.environments_json or "[]") or [group.environment]
                apps = json.loads(group.applications_json or "[]") or [group.application]
                changes: list[str] = []
                if ev.environment not in envs:
                    envs.append(ev.environment)
                    changes.append(f"spread to env '{ev.environment}'")
                if ev.application not in apps:
                    apps.append(ev.application)
                    changes.append(f"appeared in app '{ev.application}'")
                if _SEVERITY_RANK.get(ev.severity, 0) > _SEVERITY_RANK.get(group.severity, 0):
                    changes.append(f"severity escalated {group.severity} -> {ev.severity}")
                    group.severity = ev.severity
                if group.status == "resolved":
                    group.status = "active"
                    group.resolution_stage = "reopened"
                    group.resolved_at = None
                    changes.append(f"reopened after resolution (occurrence #{group.occurrence_count})")
                    session.add(
                        DebugTimelineEventRow(
                            group_id=group.group_id,
                            stage="reopened",
                            detail=f"Recurring occurrence #{group.occurrence_count} reopened resolved group.",
                            created_at=ev.ingested_at,
                        )
                    )
                if changes:
                    group.pattern_changed = True
                    group.change_summary = "; ".join(changes)
                    if group.group_id not in auto_candidates:
                        auto_candidates.append(group.group_id)
                group.environments_json = json.dumps(envs)
                group.applications_json = json.dumps(apps)
                session.add(group)

            session.flush()
            touched_groups[group.group_id] = _row_to_group(group)

        session.commit()

    return DetailedIngestResult(
        events=persisted_events,
        groups=list(touched_groups.values()),
        deduplicated_count=dedup_count,
        auto_investigate_group_ids=auto_candidates,
    )


def ingest_normalized_events(
    events: list[NormalizedDebugEvent],
) -> tuple[list[NormalizedDebugEvent], list[DebugErrorGroup]]:
    """Backward-compatible wrapper returning (persisted_events, touched_groups)."""
    res = ingest_normalized_events_detailed(events)
    return res.events, res.groups


def list_events(
    *,
    mode: Optional[str] = None,
    service: Optional[str] = None,
    environment: Optional[str] = None,
    severity: Optional[str] = None,
    log_level: Optional[str] = None,
    category: Optional[str] = None,
    group_id: Optional[str] = None,
    time_range: str = "24h",
    since: Optional[str] = None,
    until: Optional[str] = None,
    q: str = "",
    sort_by: Literal["occurred_at", "severity"] = "occurred_at",
    sort_dir: Literal["asc", "desc"] = "desc",
    offset: int = 0,
    limit: int = 100,
) -> list[NormalizedDebugEvent]:
    init_db()
    engine = get_engine()
    cutoff = _cutoff_iso(time_range)
    with Session(engine) as session:
        stmt = select(DebugLogEventRow)
        if mode and mode != "all":
            stmt = stmt.where(DebugLogEventRow.mode == mode)
        if service and service != "all":
            stmt = stmt.where(DebugLogEventRow.service == service)
        if environment and environment != "all":
            stmt = stmt.where(DebugLogEventRow.environment == environment)
        if severity and severity != "all":
            stmt = stmt.where(DebugLogEventRow.severity == severity)
        if group_id:
            stmt = stmt.where(DebugLogEventRow.group_id == group_id)
        if cutoff:
            stmt = stmt.where(DebugLogEventRow.occurred_at >= cutoff)
        if since:
            stmt = stmt.where(DebugLogEventRow.occurred_at >= since.strip())
        if until:
            stmt = stmt.where(DebugLogEventRow.occurred_at <= until.strip())
        stmt = stmt.order_by(DebugLogEventRow.id.desc())  # type: ignore[union-attr]
        rows = session.exec(stmt).all()

    events = [_row_to_event(r) for r in rows]
    if log_level and log_level != "all":
        want_lvl = log_level.strip().lower()
        events = [
            e for e in events if _normalize_log_level_bucket(e.log_level, e.severity).lower() == want_lvl
        ]
    if category and category != "all":
        want_cat = category.strip().lower()
        events = [
            e
            for e in events
            if classify_error_category(e.error_type, f"{e.message} {e.stack_trace}").lower() == want_cat
        ]
    query = q.strip().lower()
    if query:
        events = [
            e
            for e in events
            if query
            in f"{e.application} {e.service} {e.error_type} {e.message} {e.stack_trace} {e.trace_id or ''} {e.fingerprint} {classify_error_category(e.error_type, e.message)}".lower()
        ]
    reverse = sort_dir != "asc"
    if sort_by == "severity":
        events.sort(key=lambda e: (_SEVERITY_RANK.get(e.severity, 0), e.occurred_at), reverse=reverse)
    else:
        events.sort(key=lambda e: e.occurred_at, reverse=reverse)
    safe_offset = max(0, offset)
    return events[safe_offset : safe_offset + limit]


def list_groups(
    *,
    mode: Optional[str] = None,
    service: Optional[str] = None,
    environment: Optional[str] = None,
    severity: Optional[str] = None,
    category: Optional[str] = None,
    status: Optional[str] = None,
    time_range: str = "24h",
    q: str = "",
    sort_by: Literal["last_seen", "occurrence_count", "severity"] = "last_seen",
    sort_dir: Literal["asc", "desc"] = "desc",
    offset: int = 0,
    limit: int = 50,
) -> list[DebugErrorGroup]:
    init_db()
    engine = get_engine()
    cutoff = _cutoff_iso(time_range)
    with Session(engine) as session:
        stmt = select(DebugErrorGroupRow)
        if mode and mode != "all":
            stmt = stmt.where(DebugErrorGroupRow.mode == mode)
        if service and service != "all":
            stmt = stmt.where(DebugErrorGroupRow.service == service)
        if environment and environment != "all":
            stmt = stmt.where(DebugErrorGroupRow.environment == environment)
        if severity and severity != "all":
            stmt = stmt.where(DebugErrorGroupRow.severity == severity)
        if status and status != "all":
            stmt = stmt.where(DebugErrorGroupRow.status == status)
        if cutoff:
            stmt = stmt.where(DebugErrorGroupRow.last_seen >= cutoff)
        stmt = stmt.order_by(DebugErrorGroupRow.last_seen.desc())  # type: ignore[union-attr]
        rows = session.exec(stmt).all()

    groups = [_row_to_group(r) for r in rows]
    if category and category != "all":
        want_cat = category.strip().lower()
        groups = [
            g for g in groups if classify_error_category(g.error_type, g.title).lower() == want_cat
        ]
    query = q.strip().lower()
    if query:
        groups = [
            g
            for g in groups
            if query
            in f"{g.group_id} {g.application} {g.service} {g.error_type} {g.title} {g.source_file or ''} {g.fingerprint} {classify_error_category(g.error_type, g.title)}".lower()
        ]
    reverse = sort_dir != "asc"
    if sort_by == "occurrence_count":
        groups.sort(key=lambda g: (g.occurrence_count, g.last_seen), reverse=reverse)
    elif sort_by == "severity":
        groups.sort(key=lambda g: (_SEVERITY_RANK.get(g.severity, 0), g.last_seen), reverse=reverse)
    else:
        groups.sort(key=lambda g: g.last_seen, reverse=reverse)
    safe_offset = max(0, offset)
    return groups[safe_offset : safe_offset + limit]


def get_group_detail(group_id: str) -> Optional[DebugGroupDetail]:
    init_db()
    engine = get_engine()
    with Session(engine) as session:
        grp_row = session.exec(
            select(DebugErrorGroupRow).where(DebugErrorGroupRow.group_id == group_id)
        ).first()
        if grp_row is None:
            return None

        ev_rows = session.exec(
            select(DebugLogEventRow)
            .where(DebugLogEventRow.group_id == group_id)
            .order_by(DebugLogEventRow.id.desc())  # type: ignore[union-attr]
        ).all()
        tl_rows = session.exec(
            select(DebugTimelineEventRow)
            .where(DebugTimelineEventRow.group_id == group_id)
            .order_by(DebugTimelineEventRow.id.asc())  # type: ignore[union-attr]
        ).all()

        latest_report: Optional[DebugReport] = None
        if grp_row.latest_report_id:
            rep_row = session.exec(
                select(DebugReportRow).where(DebugReportRow.report_id == grp_row.latest_report_id)
            ).first()
            if rep_row:
                latest_report = DebugReport.model_validate_json(rep_row.report_json)

    return DebugGroupDetail(
        group=_row_to_group(grp_row),
        events=[_row_to_event(r) for r in ev_rows[:25]],
        timeline=[
            DebugTimelineEvent(
                stage=r.stage,  # type: ignore[arg-type]
                detail=r.detail,
                created_at=r.created_at,
            )
            for r in tl_rows
        ],
        latest_report=latest_report,
    )


def record_timeline_event(group_id: str, stage: str, detail: str) -> DebugTimelineEvent:
    init_db()
    engine = get_engine()
    now = utc_now_iso()
    with Session(engine) as session:
        session.add(
            DebugTimelineEventRow(
                group_id=group_id,
                stage=stage,
                detail=detail,
                created_at=now,
            )
        )
        session.commit()
    return DebugTimelineEvent(stage=stage, detail=detail, created_at=now)  # type: ignore[arg-type]


def set_group_status(group_id: str, status: Literal["active", "investigating", "resolved"]) -> Optional[DebugErrorGroup]:
    init_db()
    engine = get_engine()
    with Session(engine) as session:
        grp = session.exec(
            select(DebugErrorGroupRow).where(DebugErrorGroupRow.group_id == group_id)
        ).first()
        if grp is None:
            return None
        grp.status = status
        session.add(grp)
        session.commit()
        session.refresh(grp)
        return _row_to_group(grp)


def save_debug_report(group_id: str, report: DebugReport) -> None:
    init_db()
    engine = get_engine()
    with Session(engine) as session:
        session.add(
            DebugReportRow(
                report_id=report.report_id,
                group_id=group_id,
                service=report.affected_service,
                severity=report.severity,
                model_used=report.model_used,
                report_json=report.model_dump_json(),
                generated_at=report.generated_at,
            )
        )
        grp = session.exec(
            select(DebugErrorGroupRow).where(DebugErrorGroupRow.group_id == group_id)
        ).first()
        if grp:
            grp.latest_report_id = report.report_id
            grp.last_investigated_at = report.generated_at
            grp.investigation_state = "completed"
            grp.investigation_error = None
            grp.pattern_changed = False
            cooldown_dt = datetime.now(timezone.utc) + timedelta(
                seconds=settings.debug_auto_investigate_cooldown_seconds
            )
            grp.cooldown_until = cooldown_dt.isoformat().replace("+00:00", "Z")
            if grp.status == "active":
                grp.status = "investigating"
            if grp.resolution_stage in {"detected", "grouped", "investigating", "reopened"}:
                grp.resolution_stage = "awaiting_developer"
            session.add(grp)
        session.commit()


def set_group_investigation_state(
    group_id: str,
    *,
    state: Literal["idle", "queued", "running", "completed", "failed"],
    retries: Optional[int] = None,
    error: Optional[str] = None,
    resolution_stage: Optional[str] = None,
) -> Optional[DebugErrorGroup]:
    init_db()
    engine = get_engine()
    with Session(engine) as session:
        grp = session.exec(
            select(DebugErrorGroupRow).where(DebugErrorGroupRow.group_id == group_id)
        ).first()
        if grp is None:
            return None
        grp.investigation_state = state
        if retries is not None:
            grp.investigation_retries = retries
        grp.investigation_error = error
        if resolution_stage:
            grp.resolution_stage = resolution_stage
        session.add(grp)
        session.commit()
        session.refresh(grp)
        return _row_to_group(grp)


def is_group_eligible_for_auto_investigate(group_id: str) -> tuple[bool, str]:
    init_db()
    engine = get_engine()
    now_iso = utc_now_iso()
    with Session(engine) as session:
        grp = session.exec(
            select(DebugErrorGroupRow).where(DebugErrorGroupRow.group_id == group_id)
        ).first()
        if grp is None:
            return False, "not_found"
        if grp.investigation_state in {"queued", "running"}:
            return False, f"already_{grp.investigation_state}"
        if grp.status == "resolved":
            return False, "resolved"
        if grp.cooldown_until and now_iso < grp.cooldown_until and not grp.pattern_changed:
            return False, "cooldown_active"
        if grp.latest_report_id and not grp.pattern_changed:
            return False, "already_investigated"
        return True, "eligible"


def get_recent_service_events(
    service: str,
    *,
    exclude_group_id: Optional[str] = None,
    limit: int = 8,
) -> list[NormalizedDebugEvent]:
    init_db()
    engine = get_engine()
    with Session(engine) as session:
        stmt = (
            select(DebugLogEventRow)
            .where(DebugLogEventRow.service == service)
            .order_by(DebugLogEventRow.id.desc())  # type: ignore[union-attr]
        )
        rows = session.exec(stmt).all()
    out: list[NormalizedDebugEvent] = []
    for r in rows:
        if exclude_group_id and r.group_id == exclude_group_id:
            continue
        out.append(_row_to_event(r))
        if len(out) >= limit:
            break
    return out


def update_group_developer_action(
    *,
    group_id: str,
    action_type: Literal[
        "accept_recommendation",
        "reject_recommendation",
        "mark_fix_applied",
        "record_verification",
        "reopen",
    ],
    action_summary: str,
    notes: Optional[str],
    verification_passed: Optional[bool],
) -> Optional[DebugErrorGroup]:
    init_db()
    engine = get_engine()
    now = utc_now_iso()
    with Session(engine) as session:
        grp = session.exec(
            select(DebugErrorGroupRow).where(DebugErrorGroupRow.group_id == group_id)
        ).first()
        if grp is None:
            return None

        if action_type == "accept_recommendation":
            grp.developer_action_status = "accepted"
            grp.acknowledged_at = grp.acknowledged_at or now
            if action_summary:
                grp.action_taken = action_summary
            if grp.resolution_stage in {"detected", "grouped", "investigating", "report_generated"}:
                grp.resolution_stage = "awaiting_developer"
        elif action_type == "reject_recommendation":
            grp.developer_action_status = "rejected"
            grp.acknowledged_at = grp.acknowledged_at or now
            if notes:
                grp.verification_notes = notes
        elif action_type == "mark_fix_applied":
            grp.developer_action_status = "fix_applied"
            grp.resolution_stage = "fix_applied"
            grp.acknowledged_at = grp.acknowledged_at or now
            if action_summary:
                grp.action_taken = action_summary
            if notes:
                grp.verification_notes = notes
        elif action_type == "record_verification":
            grp.developer_action_status = "verified" if verification_passed else "rejected"
            grp.verification_passed = verification_passed
            grp.verification_notes = notes or action_summary or None
            grp.resolution_stage = "verification"
        elif action_type == "reopen":
            grp.status = "active"
            grp.resolution_stage = "reopened"
            grp.developer_action_status = "reopened"
            grp.resolved_at = None
            grp.verification_passed = False
            if notes:
                grp.verification_notes = notes

        session.add(grp)
        session.commit()
        session.refresh(grp)
        return _row_to_group(grp)


def get_debug_report(report_id: str) -> Optional[DebugReport]:
    init_db()
    engine = get_engine()
    with Session(engine) as session:
        row = session.exec(
            select(DebugReportRow).where(DebugReportRow.report_id == report_id)
        ).first()
        if row is None:
            return None
        return DebugReport.model_validate_json(row.report_json)


def update_group_outcome(
    *,
    group_id: str,
    outcome: Literal["worked", "worsened"],
    resolution_minutes: Optional[int],
    action_taken: Optional[str] = None,
    notes: Optional[str] = None,
) -> Optional[DebugErrorGroup]:
    init_db()
    engine = get_engine()
    now = utc_now_iso()
    with Session(engine) as session:
        grp = session.exec(
            select(DebugErrorGroupRow).where(DebugErrorGroupRow.group_id == group_id)
        ).first()
        if grp is None:
            return None
        grp.acknowledged_at = grp.acknowledged_at or now
        if action_taken:
            grp.action_taken = action_taken
        if notes:
            grp.verification_notes = notes
        if outcome == "worked":
            grp.status = "resolved"
            grp.resolution_stage = "resolved"
            grp.developer_action_status = "verified"
            grp.verification_passed = True
            grp.resolved_at = now
            grp.resolution_minutes = resolution_minutes or 3
        else:
            grp.status = "active"
            grp.resolution_stage = "reopened"
            grp.developer_action_status = "rejected"
            grp.verification_passed = False
            grp.resolved_at = None
        session.add(grp)
        session.commit()
        session.refresh(grp)
        return _row_to_group(grp)


def _percentile(sorted_vals: list[float], pct: float) -> Optional[float]:
    if not sorted_vals:
        return None
    k = (len(sorted_vals) - 1) * pct
    f = math.floor(k)
    c = math.ceil(k)
    if f == c:
        return round(sorted_vals[int(k)], 2)
    return round(sorted_vals[f] * (c - k) + sorted_vals[c] * (k - f), 2)


def compute_analytics(
    *,
    mode: Optional[str] = None,
    service: Optional[str] = None,
    environment: Optional[str] = None,
    time_range: str = "24h",
) -> DebugAnalyticsResponse:
    """Compute real SQLite-backed analytics without fabricating any metrics."""
    events = list_events(
        mode=mode,
        service=service,
        environment=environment,
        time_range=time_range,
        limit=2000,
    )
    groups = list_groups(
        mode=mode,
        service=service,
        environment=environment,
        time_range=time_range,
        limit=500,
    )

    total_errors = len(events)
    active_errors = sum(1 for g in groups if g.status in {"active", "investigating"})
    critical_errors = sum(1 for g in groups if g.severity == "critical" and g.status != "resolved")
    resolved_errors = sum(1 for g in groups if g.status == "resolved")
    affected_services = len({e.service for e in events})
    warning_events = sum(
        1 for e in events if _normalize_log_level_bucket(e.log_level, e.severity) == "Warning"
    )

    # Real error rate per hour over the window or observed span
    if total_errors == 0:
        error_rate = 0.0
    else:
        delta = _TIME_RANGES.get(time_range.lower())
        hours = (delta.total_seconds() / 3600.0) if delta else max(
            1.0,
            (_parse_iso(events[0].occurred_at) - _parse_iso(events[-1].occurred_at)).total_seconds() / 3600.0,
        )
        error_rate = round(total_errors / max(0.25, hours), 2)

    # 1. Error volume timeline (grouped by hour or day depending on range)
    bucket_counts: dict[str, int] = defaultdict(int)
    use_day_bucket = time_range in {"7d", "all"}
    for ev in reversed(events):
        dt = _parse_iso(ev.occurred_at)
        key = dt.strftime("%m-%d") if use_day_bucket else dt.strftime("%H:00")
        bucket_counts[key] += 1
    volume_timeline = [ChartBucket(label=k, count=v) for k, v in bucket_counts.items()]

    # 1b. Multi-series trend timeline (Total / Critical / Warning) with adaptive granularity
    trend_map: dict[str, dict[str, int]] = {}
    if events:
        span_seconds = max(
            0.0,
            (_parse_iso(events[0].occurred_at) - _parse_iso(events[-1].occurred_at)).total_seconds(),
        )
        for ev in reversed(events):
            dt = _parse_iso(ev.occurred_at)
            if time_range in {"7d", "all"} and span_seconds >= 86400 * 2:
                tkey = dt.strftime("%m-%d")
            elif time_range in {"15m", "1h"} or span_seconds <= 7200:
                minute_bucket = (dt.minute // 5) * 5
                tkey = dt.replace(minute=minute_bucket, second=0, microsecond=0).strftime("%H:%M")
            else:
                tkey = dt.strftime("%H:00")
            entry = trend_map.setdefault(tkey, {"total": 0, "critical": 0, "warning": 0})
            entry["total"] += 1
            lvl_bucket = _normalize_log_level_bucket(ev.log_level, ev.severity)
            if ev.severity == "critical" or lvl_bucket == "Critical":
                entry["critical"] += 1
            elif lvl_bucket == "Warning" or ev.severity == "medium":
                entry["warning"] += 1
    trend_timeline = [
        TrendBucket(
            label=k,
            total=v["total"],
            critical=v["critical"],
            warning=v["warning"],
        )
        for k, v in trend_map.items()
    ]

    # 2. Severity breakdown & raw log-level breakdown
    sev_counts = Counter(e.severity for e in events)
    severity_breakdown = [
        SeveritySlice(severity=sev, count=sev_counts[sev])  # type: ignore[arg-type]
        for sev in ("critical", "high", "medium", "low")
        if sev_counts[sev] > 0
    ]

    lvl_counts = Counter(_normalize_log_level_bucket(e.log_level, e.severity) for e in events)
    level_breakdown = [
        ChartBucket(label=lvl, count=lvl_counts[lvl])
        for lvl in ("Critical", "Error", "Warning", "Info", "Debug")
        if lvl_counts[lvl] > 0
    ]

    # 2b. Error category breakdown derived deterministically from real event payloads
    cat_counts = Counter(
        classify_error_category(e.error_type, f"{e.message} {e.stack_trace}") for e in events
    )
    category_breakdown = [
        CategorySlice(category=cat, count=cnt)
        for cat, cnt in cat_counts.most_common(8)
    ]

    # 3. Service breakdown
    svc_counts = Counter(e.service for e in events)
    service_breakdown = [
        ServiceSlice(service=svc, count=cnt)
        for svc, cnt in svc_counts.most_common(8)
    ]

    # 4. Recurring error patterns
    sorted_groups = sorted(groups, key=lambda g: g.occurrence_count, reverse=True)[:8]
    recurring_patterns = [
        RecurringPatternItem(
            group_id=g.group_id,
            title=g.title,
            service=g.service,
            severity=g.severity,
            status=g.status,
            occurrence_count=g.occurrence_count,
        )
        for g in sorted_groups
    ]

    # 5. Error resolution history
    res_buckets: dict[str, int] = defaultdict(int)
    for g in groups:
        if g.status == "resolved" and g.resolved_at:
            day_key = g.resolved_at[:10]
            res_buckets[day_key] += 1
    resolution_history = [ChartBucket(label=k, count=v) for k, v in sorted(res_buckets.items())]

    # 6. Investigation activity timeline
    group_ids = {g.group_id for g in groups}
    init_db()
    engine = get_engine()
    inv_counts: dict[str, int] = defaultdict(int)
    with Session(engine) as session:
        tl_rows = session.exec(select(DebugTimelineEventRow)).all()
    for row in tl_rows:
        if group_ids and row.group_id not in group_ids:
            continue
        inv_counts[row.stage] += 1
    investigation_activity = [
        ChartBucket(label=stage, count=inv_counts[stage])
        for stage in (
            "detected",
            "grouped",
            "investigation_started",
            "memory_recalled",
            "report_generated",
            "outcome_verified",
            "memory_retained",
        )
        if inv_counts[stage] > 0
    ]

    latencies = sorted(float(e.latency_ms) for e in events if e.latency_ms is not None)
    latency_percentiles = LatencyPercentiles(
        sample_count=len(latencies),
        p50_ms=_percentile(latencies, 0.50),
        p95_ms=_percentile(latencies, 0.95),
        p99_ms=_percentile(latencies, 0.99),
    )

    projects = list_projects()
    monitored_apps = len(projects)
    online_apps = sum(1 for p in projects if p.monitoring_enabled and p.monitoring_status == "online")
    investigations_in_progress = sum(
        1 for g in groups if g.investigation_state in {"queued", "running"}
    )
    unresolved_groups = sum(1 for g in groups if g.status != "resolved")

    if monitored_apps == 0:
        collector_health: Literal["healthy", "degraded", "idle", "offline"] = "idle"
    elif any(p.monitoring_enabled and p.last_error for p in projects):
        collector_health = "degraded"
    elif online_apps > 0:
        collector_health = "healthy"
    else:
        collector_health = "offline"

    new_count = sum(1 for g in groups if g.occurrence_count <= 1)
    recurring_count = sum(1 for g in groups if g.occurrence_count > 1)

    worked_count = sum(1 for g in groups if g.status == "resolved")
    worsened_count = sum(1 for g in groups if g.developer_action_status == "rejected" or g.verification_passed is False)
    pending_count = max(0, len(groups) - worked_count - worsened_count)

    ack_durations: list[float] = []
    res_durations: list[float] = []
    for g in groups:
        if g.acknowledged_at:
            diff_ack = (_parse_iso(g.acknowledged_at) - _parse_iso(g.first_seen)).total_seconds() / 60.0
            if diff_ack >= 0:
                ack_durations.append(diff_ack)
        if g.status == "resolved":
            if g.resolved_at:
                diff_res = (_parse_iso(g.resolved_at) - _parse_iso(g.first_seen)).total_seconds() / 60.0
                if diff_res >= 0:
                    res_durations.append(diff_res)
            elif g.resolution_minutes is not None:
                res_durations.append(float(g.resolution_minutes))

    mtta_minutes = round(sum(ack_durations) / len(ack_durations), 2) if ack_durations else None
    mttr_minutes = round(sum(res_durations) / len(res_durations), 2) if res_durations else None

    return DebugAnalyticsResponse(
        kpis=DebugKpiSummary(
            total_errors=total_errors,
            active_errors=active_errors,
            critical_errors=critical_errors,
            resolved_errors=resolved_errors,
            affected_services=affected_services,
            error_rate_per_hour=error_rate,
            warning_events=warning_events,
            monitored_apps=monitored_apps,
            online_apps=online_apps,
            investigations_in_progress=investigations_in_progress,
            unresolved_groups=unresolved_groups,
            collector_health=collector_health,
        ),
        volume_timeline=volume_timeline,
        severity_breakdown=severity_breakdown,
        service_breakdown=service_breakdown,
        recurring_patterns=recurring_patterns,
        resolution_history=resolution_history,
        investigation_activity=investigation_activity,
        latency_percentiles=latency_percentiles,
        new_vs_recurring=NewVsRecurringBreakdown(new_count=new_count, recurring_count=recurring_count),
        outcome_breakdown=OutcomeBreakdown(
            worked_count=worked_count,
            worsened_count=worsened_count,
            pending_count=pending_count,
        ),
        trend_timeline=trend_timeline,
        level_breakdown=level_breakdown,
        category_breakdown=category_breakdown,
        mtta_minutes=mtta_minutes,
        mttr_minutes=mttr_minutes,
    )


def _row_to_project(r: DebugProjectRow) -> DebugProject:
    status = r.monitoring_status or "registered"
    if not r.monitoring_enabled:
        status = "paused"
    elif status == "online" and r.last_heartbeat_at:
        age = (datetime.now(timezone.utc) - _parse_iso(r.last_heartbeat_at)).total_seconds()
        if age > settings.debug_collector_stale_seconds:
            status = "offline"
    return DebugProject(
        project_id=r.project_id,
        name=r.name,
        service=r.service,
        environment=r.environment,
        language=r.language,  # type: ignore[arg-type]
        mode=(r.mode or "dev"),  # type: ignore[arg-type]
        allowed_log_relpath=r.allowed_log_relpath,
        monitoring_enabled=bool(r.monitoring_enabled),
        monitoring_status=status,
        last_event_at=r.last_event_at,
        last_collected_at=r.last_collected_at,
        last_heartbeat_at=r.last_heartbeat_at,
        last_error=r.last_error,
        events_ingested_count=r.events_ingested_count or 0,
        created_at=r.created_at,
    )


def register_project(req: DebugProjectRegisterRequest) -> DebugProject:
    """Explicitly register a developer project or external app with strict relative log path validation."""
    _assert_no_raw_traversal(req.allowed_log_relpath, "allowed_log_relpath")
    raw = req.allowed_log_relpath.strip().replace("\\", "/")
    if raw.startswith("/") or (len(raw) >= 2 and raw[1] == ":"):
        raise ValueError("allowed_log_relpath must be a relative path inside the project root.")
    rel = Path(PurePosixPath(raw))
    _assert_safe_relative_segments(rel)

    init_db()
    engine = get_engine()
    project_id = f"proj-{uuid.uuid4().hex[:10]}"
    now = utc_now_iso()
    row = DebugProjectRow(
        project_id=project_id,
        name=req.name.strip(),
        service=req.service.strip(),
        environment=req.environment.strip(),
        language=req.language,
        mode=req.mode,
        allowed_log_relpath=raw,
        monitoring_enabled=True,
        monitoring_status="registered",
        created_at=now,
    )
    with Session(engine) as session:
        session.add(row)
        session.commit()
        session.refresh(row)
    return _row_to_project(row)


def list_projects() -> list[DebugProject]:
    init_db()
    engine = get_engine()
    with Session(engine) as session:
        rows = session.exec(
            select(DebugProjectRow).order_by(DebugProjectRow.id.desc())  # type: ignore[union-attr]
        ).all()
    return [_row_to_project(r) for r in rows]


def update_project(project_id: str, req: DebugProjectUpdateRequest) -> Optional[DebugProject]:
    init_db()
    engine = get_engine()
    with Session(engine) as session:
        row = session.exec(
            select(DebugProjectRow).where(DebugProjectRow.project_id == project_id)
        ).first()
        if row is None:
            return None
        if req.monitoring_enabled is not None:
            row.monitoring_enabled = req.monitoring_enabled
            if not req.monitoring_enabled:
                row.monitoring_status = "paused"
            elif row.monitoring_status == "paused":
                row.monitoring_status = "registered"
        if req.environment is not None:
            row.environment = req.environment.strip()
        session.add(row)
        session.commit()
        session.refresh(row)
        return _row_to_project(row)


def delete_project(project_id: str) -> bool:
    init_db()
    engine = get_engine()
    with Session(engine) as session:
        row = session.exec(
            select(DebugProjectRow).where(DebugProjectRow.project_id == project_id)
        ).first()
        if row is None:
            return False
        session.delete(row)
        session.commit()
        return True


def record_collector_heartbeat(req: DebugCollectorHeartbeatRequest) -> Optional[DebugProject]:
    init_db()
    engine = get_engine()
    now = utc_now_iso()
    with Session(engine) as session:
        row = None
        if req.project_id:
            row = session.exec(
                select(DebugProjectRow).where(DebugProjectRow.project_id == req.project_id)
            ).first()
        if row is None and req.service:
            stmt = select(DebugProjectRow).where(DebugProjectRow.service == req.service)
            if req.environment:
                stmt = stmt.where(DebugProjectRow.environment == req.environment)
            row = session.exec(stmt).first()
        if row is None:
            return None
        row.last_heartbeat_at = now
        if req.last_collected_at:
            row.last_collected_at = req.last_collected_at
        if row.monitoring_enabled:
            row.monitoring_status = "error" if req.last_error else req.status
        row.last_error = req.last_error
        session.add(row)
        session.commit()
        session.refresh(row)
        return _row_to_project(row)
