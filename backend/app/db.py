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


def init_db() -> None:
    """Initialize SQLite tables for UI metadata/timestamps."""
    engine = get_engine()
    SQLModel.metadata.create_all(engine)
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
