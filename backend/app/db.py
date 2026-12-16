from datetime import datetime, timezone
from typing import Optional

from sqlmodel import Field, Session, SQLModel, create_engine, select

from app.config import settings


def utc_now_iso() -> str:
    return datetime.now(timezone.utc).isoformat().replace("+00:00", "Z")


class IncidentRunLog(SQLModel, table=True):
    """UI operational log only (never used for memory intelligence or ranking)."""

    id: Optional[int] = Field(default=None, primary_key=True)
    run_id: str = Field(index=True, unique=True)
    alert_id: Optional[str] = Field(default=None, index=True)
    service: str = Field(index=True)
    demo_mode: str
    stateless_latency_ms: int
    hindsight_latency_ms: int
    outcome_status: str = Field(default="pending")
    action_taken: Optional[str] = Field(default=None)
    resolution_minutes: Optional[int] = Field(default=None)
    created_at: str = Field(default_factory=utc_now_iso)
    updated_at: str = Field(default_factory=utc_now_iso)


class DemoSystemMeta(SQLModel, table=True):
    """Singleton metadata row tracking UI status timestamps (never intelligence)."""

    id: int = Field(default=1, primary_key=True)
    last_seeded_at: Optional[str] = Field(default=None)
    last_outcome_at: Optional[str] = Field(default=None)
    seeded_count: int = Field(default=0)
    live_retains_count: int = Field(default=0)


class DebugProjectRow(SQLModel, table=True):
    """Explicitly registered local developer or external application for scoped collector monitoring."""

    id: Optional[int] = Field(default=None, primary_key=True)
    project_id: str = Field(index=True, unique=True)
    name: str
    service: str = Field(index=True)
    environment: str = Field(default="dev")
    language: str = Field(default="python")
    mode: str = Field(default="dev")
    allowed_log_relpath: str
    monitoring_enabled: bool = Field(default=True)
    monitoring_status: str = Field(default="registered")
    last_event_at: Optional[str] = Field(default=None)
    last_collected_at: Optional[str] = Field(default=None)
    last_heartbeat_at: Optional[str] = Field(default=None)
    last_error: Optional[str] = Field(default=None)
    events_ingested_count: int = Field(default=0)
    created_at: str = Field(default_factory=utc_now_iso)


class DebugErrorGroupRow(SQLModel, table=True):
    """Grouped recurring application or developer error signature."""

    id: Optional[int] = Field(default=None, primary_key=True)
    group_id: str = Field(index=True, unique=True)
    fingerprint: str = Field(index=True, unique=True)
    mode: str = Field(index=True)
    application: str = Field(index=True)
    service: str = Field(index=True)
    environment: str = Field(index=True)
    error_type: str = Field(index=True)
    title: str
    severity: str = Field(index=True)
    status: str = Field(default="active", index=True)
    occurrence_count: int = Field(default=1)
    first_seen: str
    last_seen: str
    source_file: Optional[str] = Field(default=None)
    line_number: Optional[int] = Field(default=None)
    latest_report_id: Optional[str] = Field(default=None)
    last_investigated_at: Optional[str] = Field(default=None)
    resolved_at: Optional[str] = Field(default=None)
    resolution_minutes: Optional[int] = Field(default=None)
    is_recurring: bool = Field(default=False)
    pattern_changed: bool = Field(default=False)
    change_summary: Optional[str] = Field(default=None)
    environments_json: str = Field(default="[]")
    applications_json: str = Field(default="[]")
    investigation_state: str = Field(default="idle")
    investigation_retries: int = Field(default=0)
    investigation_error: Optional[str] = Field(default=None)
    resolution_stage: str = Field(default="grouped")
    developer_action_status: Optional[str] = Field(default=None)
    action_taken: Optional[str] = Field(default=None)
    verification_notes: Optional[str] = Field(default=None)
    verification_passed: Optional[bool] = Field(default=None)
    acknowledged_at: Optional[str] = Field(default=None)
    cooldown_until: Optional[str] = Field(default=None)


class DebugLogEventRow(SQLModel, table=True):
    """Sanitized and normalized log event captured by Live Debug Intelligence."""

    id: Optional[int] = Field(default=None, primary_key=True)
    event_id: str = Field(index=True, unique=True)
    idempotency_key: Optional[str] = Field(default=None, index=True)
    group_id: str = Field(index=True)
    fingerprint: str = Field(index=True)
    mode: str = Field(index=True)
    application: str = Field(index=True)
    service: str = Field(index=True)
    environment: str = Field(index=True)
    log_level: str
    severity: str = Field(index=True)
    error_type: str
    message: str
    stack_trace: str = Field(default="")
    trace_id: Optional[str] = Field(default=None)
    request_id: Optional[str] = Field(default=None)
    source_file: Optional[str] = Field(default=None)
    line_number: Optional[int] = Field(default=None)
    language: str = Field(default="generic")
    code_context: Optional[str] = Field(default=None)
    redaction_count: int = Field(default=0)
    injection_markers_json: str = Field(default="[]")
    metadata_json: str = Field(default="{}")
    latency_ms: Optional[float] = Field(default=None)
    occurred_at: str = Field(index=True)
    ingested_at: str = Field(default_factory=utc_now_iso, index=True)


class DebugReportRow(SQLModel, table=True):
    """Persisted structured debugging report generated for an error group."""

    id: Optional[int] = Field(default=None, primary_key=True)
    report_id: str = Field(index=True, unique=True)
    group_id: str = Field(index=True)
    service: str = Field(index=True)
    severity: str
    model_used: str
    report_json: str
    generated_at: str = Field(default_factory=utc_now_iso)


class DebugTimelineEventRow(SQLModel, table=True):
    """Audit timeline of detection, grouping, investigation, memory recall, and outcome."""

    id: Optional[int] = Field(default=None, primary_key=True)
    group_id: str = Field(index=True)
    stage: str = Field(index=True)
    detail: str
    created_at: str = Field(default_factory=utc_now_iso)


_engine = None


def get_engine():
    global _engine
    if _engine is None:
        settings.sqlite_path.parent.mkdir(parents=True, exist_ok=True)
        _engine = create_engine(
            f"sqlite:///{settings.sqlite_path}",
            connect_args={"check_same_thread": False},
        )
    return _engine


def _ensure_sqlite_migrations(engine) -> None:
    """Safely add new Live Debug columns to existing SQLite tables without breaking data."""
    migrations: dict[str, dict[str, str]] = {
        "debugprojectrow": {
            "mode": "TEXT DEFAULT 'dev'",
            "monitoring_enabled": "INTEGER DEFAULT 1",
            "monitoring_status": "TEXT DEFAULT 'registered'",
            "last_event_at": "TEXT",
            "last_collected_at": "TEXT",
            "last_heartbeat_at": "TEXT",
            "last_error": "TEXT",
            "events_ingested_count": "INTEGER DEFAULT 0",
        },
        "debugerrorgrouprow": {
            "is_recurring": "INTEGER DEFAULT 0",
            "pattern_changed": "INTEGER DEFAULT 0",
            "change_summary": "TEXT",
            "environments_json": "TEXT DEFAULT '[]'",
            "applications_json": "TEXT DEFAULT '[]'",
            "investigation_state": "TEXT DEFAULT 'idle'",
            "investigation_retries": "INTEGER DEFAULT 0",
            "investigation_error": "TEXT",
            "resolution_stage": "TEXT DEFAULT 'grouped'",
            "developer_action_status": "TEXT",
            "action_taken": "TEXT",
            "verification_notes": "TEXT",
            "verification_passed": "INTEGER",
            "acknowledged_at": "TEXT",
            "cooldown_until": "TEXT",
        },
        "debuglogeventrow": {
            "idempotency_key": "TEXT",
        },
    }
    with engine.begin() as conn:
        for table_name, cols in migrations.items():
            rows = conn.exec_driver_sql(f"PRAGMA table_info({table_name})").fetchall()
            existing = {r[1] for r in rows}
            for col_name, col_def in cols.items():
                if col_name not in existing:
                    conn.exec_driver_sql(
                        f"ALTER TABLE {table_name} ADD COLUMN {col_name} {col_def}"
                    )


def init_db() -> None:
    """Initialize SQLite tables for UI metadata/timestamps and apply safe additive migrations."""
    engine = get_engine()
    SQLModel.metadata.create_all(engine)
    _ensure_sqlite_migrations(engine)
    with Session(engine) as session:
        meta = session.get(DemoSystemMeta, 1)
        if meta is None:
            session.add(DemoSystemMeta(id=1))
            session.commit()


def reset_engine_for_tests(db_path) -> None:
    """Point SQLite engine at a test path and recreate tables."""
    global _engine
    settings.sqlite_path = db_path
    _engine = None
    init_db()


def record_compare_run(
    *,
    run_id: str,
    alert_id: Optional[str],
    service: str,
    demo_mode: str,
    stateless_latency_ms: int,
    hindsight_latency_ms: int,
) -> None:
    """Persist UI timing/audit metadata for a compare execution."""
    engine = get_engine()
    with Session(engine) as session:
        now = utc_now_iso()
        session.add(
            IncidentRunLog(
                run_id=run_id,
                alert_id=alert_id,
                service=service,
                demo_mode=demo_mode,
                stateless_latency_ms=stateless_latency_ms,
                hindsight_latency_ms=hindsight_latency_ms,
                created_at=now,
                updated_at=now,
            )
        )
        session.commit()


def record_outcome_metadata(
    *,
    run_id: Optional[str],
    outcome_status: str,
    action_taken: str,
    resolution_minutes: Optional[int],
) -> str:
    """Update UI outcome metadata and return the recorded timestamp."""
    engine = get_engine()
    now = utc_now_iso()
    with Session(engine) as session:
        if run_id:
            row = session.exec(
                select(IncidentRunLog).where(IncidentRunLog.run_id == run_id)
            ).first()
            if row:
                row.outcome_status = outcome_status
                row.action_taken = action_taken
                row.resolution_minutes = resolution_minutes
                row.updated_at = now
                session.add(row)

        meta = session.get(DemoSystemMeta, 1)
        if meta is None:
            meta = DemoSystemMeta(id=1)
        meta.last_outcome_at = now
        meta.live_retains_count = (meta.live_retains_count or 0) + 1
        session.add(meta)
        session.commit()
    return now


def record_seed_metadata(seeded_count: int) -> str:
    """Update UI seed timestamp after Hindsight seeding completes."""
    init_db()
    engine = get_engine()
    now = utc_now_iso()
    with Session(engine) as session:
        meta = session.get(DemoSystemMeta, 1) or DemoSystemMeta(id=1)
        meta.last_seeded_at = now
        meta.seeded_count = seeded_count
        session.add(meta)
        session.commit()
    return now


def get_ui_metadata_snapshot() -> dict:
    """Return UI timestamps and counts (never intelligence)."""
    engine = get_engine()
    with Session(engine) as session:
        meta = session.get(DemoSystemMeta, 1) or DemoSystemMeta(id=1)
        runs = session.exec(select(IncidentRunLog)).all()
        return {
            "last_seeded_at": meta.last_seeded_at,
            "last_outcome_at": meta.last_outcome_at,
            "seeded_count": meta.seeded_count,
            "live_retains_count": meta.live_retains_count,
            "total_runs": len(runs),
        }
