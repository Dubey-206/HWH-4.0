from __future__ import annotations

from typing import Any, Literal, Optional

from pydantic import BaseModel, Field, field_validator

from app.schemas import MemoryCitation, _coerce_confidence

DebugModeType = Literal["app", "dev"]
DebugSeverity = Literal["critical", "high", "medium", "low"]
DebugGroupStatus = Literal["active", "investigating", "resolved"]
DebugLanguage = Literal["python", "nodejs", "generic"]


class DebugIngestEvent(BaseModel):
    timestamp: Optional[str] = None
    mode: DebugModeType = "app"
    project_id: Optional[str] = Field(default=None, max_length=80)
    idempotency_key: Optional[str] = Field(default=None, max_length=128)
    application: str = Field(default="runbookdrift-app", min_length=1, max_length=80)
    service: str = Field(default="checkout-api", min_length=1, max_length=80)
    environment: str = Field(default="dev", min_length=1, max_length=32)
    level: str = Field(default="ERROR", min_length=1, max_length=24)
    message: Optional[str] = Field(default=None, max_length=16000)
    raw_log: Optional[str] = Field(default=None, max_length=32000)
    exception_type: Optional[str] = Field(default=None, max_length=160)
    stack_trace: Optional[str] = Field(default=None, max_length=32000)
    trace_id: Optional[str] = Field(default=None, max_length=128)
    request_id: Optional[str] = Field(default=None, max_length=128)
    correlation_id: Optional[str] = Field(default=None, max_length=128)
    source_file: Optional[str] = Field(default=None, max_length=512)
    line_number: Optional[int] = Field(default=None, ge=1, le=10000000)
    language: Optional[DebugLanguage] = None
    code_context: Optional[str] = Field(default=None, max_length=8000)
    latency_ms: Optional[float] = Field(default=None, ge=0.0, le=600000.0)
    metadata: dict[str, Any] = Field(default_factory=dict)


class DebugIngestBatchRequest(BaseModel):
    events: list[DebugIngestEvent] = Field(min_length=1)


class NormalizedDebugEvent(BaseModel):
    event_id: str
    idempotency_key: Optional[str] = None
    group_id: str
    fingerprint: str
    mode: DebugModeType
    application: str
    service: str
    environment: str
    log_level: str
    severity: DebugSeverity
    error_type: str
    message: str
    stack_trace: str = ""
    trace_id: Optional[str] = None
    request_id: Optional[str] = None
    source_file: Optional[str] = None
    line_number: Optional[int] = None
    language: DebugLanguage = "generic"
    code_context: Optional[str] = None
    redaction_count: int = 0
    injection_markers: list[str] = Field(default_factory=list)
    metadata: dict[str, Any] = Field(default_factory=dict)
    latency_ms: Optional[float] = None
    occurred_at: str
    ingested_at: str


DebugResolutionStage = Literal[
    "detected",
    "grouped",
    "investigating",
    "report_generated",
    "awaiting_developer",
    "fix_applied",
    "verification",
    "resolved",
    "reopened",
]


class DebugErrorGroup(BaseModel):
    group_id: str
    fingerprint: str
    mode: DebugModeType
    application: str
    service: str
    environment: str
    error_type: str
    title: str
    severity: DebugSeverity
    status: DebugGroupStatus
    occurrence_count: int
    first_seen: str
    last_seen: str
    source_file: Optional[str] = None
    line_number: Optional[int] = None
    latest_report_id: Optional[str] = None
    last_investigated_at: Optional[str] = None
    resolved_at: Optional[str] = None
    resolution_minutes: Optional[int] = None
    is_recurring: bool = False
    pattern_changed: bool = False
    change_summary: Optional[str] = None
    environments_seen: list[str] = Field(default_factory=list)
    applications_seen: list[str] = Field(default_factory=list)
    investigation_state: str = "idle"
    investigation_error: Optional[str] = None
    resolution_stage: str = "grouped"
    developer_action_status: Optional[str] = None
    action_taken: Optional[str] = None
    verification_notes: Optional[str] = None
    verification_passed: Optional[bool] = None
    acknowledged_at: Optional[str] = None


class DebugIngestResponse(BaseModel):
    status: str = "ok"
    ingested_count: int
    deduplicated_count: int = 0
    redaction_count: int
    auto_queued_groups: list[str] = Field(default_factory=list)
    events: list[NormalizedDebugEvent]
    groups: list[DebugErrorGroup]


class DebugTimelineEvent(BaseModel):
    stage: Literal[
        "detected",
        "grouped",
        "investigation_queued",
        "investigation_started",
        "groq_completed",
        "memory_recalled",
        "report_generated",
        "developer_action",
        "fix_applied",
        "verification",
        "outcome_verified",
        "memory_retained",
        "reopened",
        "investigation_failed",
    ]
    detail: str
    created_at: str


class RootCauseHypothesis(BaseModel):
    rank: int = Field(ge=1)
    title: str
    explanation: str
    supporting_evidence: list[str] = Field(default_factory=list)
    missing_evidence: list[str] = Field(default_factory=list)
    confidence: float = Field(ge=0.0, le=1.0)
    confidence_explanation: Optional[str] = None
    evidence_strength: Literal["strong", "moderate", "weak"]
    suggested_verification_steps: list[str] = Field(default_factory=list)

    @field_validator("confidence", mode="before")
    @classmethod
    def validate_confidence(cls, v: Any) -> float:
        return _coerce_confidence(v)


class DebugInvestigationLLMOutput(BaseModel):
    error_summary: str
    error_classification: str
    potential_impact: str = ""
    recommended_solution: str = ""
    suggested_patch: Optional[str] = None
    hindsight_comparison_note: str = ""
    alternative_hypotheses: list[str] = Field(default_factory=list)
    missing_information: list[str] = Field(default_factory=list)
    hypotheses: list[RootCauseHypothesis]
    recommended_debugging_steps: list[str] = Field(default_factory=list)
    potential_code_or_config_changes: list[str] = Field(default_factory=list)
    verification_procedure: list[str] = Field(default_factory=list)


class SourceLocation(BaseModel):
    file: Optional[str] = None
    line: Optional[int] = None


class DebugReport(BaseModel):
    report_id: str
    group_id: str
    # Structured report sections + clear fact vs hypothesis vs history separation
    error_summary: str
    error_classification: str
    severity: DebugSeverity
    affected_service: str
    first_observed: str
    last_observed: str
    hypotheses: list[RootCauseHypothesis]
    supporting_evidence: list[str]
    stack_trace: str
    source_location: SourceLocation
    similar_historical_incidents: list[MemoryCitation]
    previously_successful_fixes: list[str]
    previously_harmful_interventions: list[str]
    recommended_debugging_steps: list[str]
    potential_code_or_config_changes: list[str]
    verification_procedure: list[str]
    citations: list[MemoryCitation]
    # Extended Gate 4 sections (optional/defaulted for full compatibility)
    potential_impact: str = ""
    recommended_solution: str = ""
    suggested_patch: Optional[str] = None
    hindsight_comparison_note: str = ""
    alternative_hypotheses: list[str] = Field(default_factory=list)
    missing_information: list[str] = Field(default_factory=list)
    application_name: str = ""
    environment: str = "dev"
    occurrence_count: int = 1
    resolution_stage: str = "awaiting_developer"
    # Explicit provenance boundaries
    confirmed_facts: list[str]
    ai_status: Literal["completed", "cached_or_unconfigured", "upstream_error"] = "completed"
    ai_note: Optional[str] = None
    model_used: str
    cache_hit: bool = False
    generated_at: str


class DebugInvestigateRequest(BaseModel):
    force: bool = False
    code_context: Optional[str] = Field(default=None, max_length=8000)


class DebugGroupDetail(BaseModel):
    group: DebugErrorGroup
    events: list[NormalizedDebugEvent]
    timeline: list[DebugTimelineEvent]
    latest_report: Optional[DebugReport] = None


class DebugOutcomeRequest(BaseModel):
    action_taken: str = Field(min_length=3, max_length=1000)
    outcome: Literal["worked", "worsened"]
    resolution_minutes: Optional[int] = Field(default=None, ge=1, le=600)
    notes: Optional[str] = Field(default=None, max_length=2000)
    verified: bool = True


class DebugDeveloperActionRequest(BaseModel):
    action_type: Literal[
        "accept_recommendation",
        "reject_recommendation",
        "mark_fix_applied",
        "record_verification",
        "reopen",
    ]
    action_summary: str = Field(default="", max_length=1000)
    notes: Optional[str] = Field(default=None, max_length=2000)
    verification_passed: Optional[bool] = None


class DebugDeveloperActionResponse(BaseModel):
    status: str = "ok"
    group: DebugErrorGroup
    timeline: list[DebugTimelineEvent]
    message: str


class DebugSideComparePanel(BaseModel):
    diagnosis: str
    top_hypothesis: str
    recommended_actions: list[str] = Field(default_factory=list)
    warnings: list[str] = Field(default_factory=list)
    confidence_note: str = ""
    ai_status: Literal["completed", "cached_or_unconfigured", "upstream_error"] = "completed"
    ai_note: Optional[str] = None
    model_used: str = ""
    latency_ms: int = 0


class DebugCompareResponse(BaseModel):
    group_id: str
    service: str
    error_type: str
    stateless: DebugSideComparePanel
    hindsight: DebugSideComparePanel
    citations: list[MemoryCitation] = Field(default_factory=list)
    compared_at: str


class DebugOutcomeResponse(BaseModel):
    status: str = "ok"
    group: DebugErrorGroup
    mode: Literal["live", "cached"]
    retained_live: bool
    banks_updated: list[str]
    recorded_at: str
    message: str
    new_citations: list[MemoryCitation]
    timeline: list[DebugTimelineEvent]


class DebugKpiSummary(BaseModel):
    total_errors: int
    active_errors: int
    critical_errors: int
    resolved_errors: int
    affected_services: int
    error_rate_per_hour: float
    warning_events: int = 0
    monitored_apps: int = 0
    online_apps: int = 0
    investigations_in_progress: int = 0
    unresolved_groups: int = 0
    collector_health: Literal["healthy", "degraded", "idle", "offline"] = "idle"


class NewVsRecurringBreakdown(BaseModel):
    new_count: int = 0
    recurring_count: int = 0


class OutcomeBreakdown(BaseModel):
    worked_count: int = 0
    worsened_count: int = 0
    pending_count: int = 0


class ChartBucket(BaseModel):
    label: str
    count: int


class TrendBucket(BaseModel):
    label: str
    total: int = 0
    critical: int = 0
    warning: int = 0


class CategorySlice(BaseModel):
    category: str
    count: int


class SeveritySlice(BaseModel):
    severity: DebugSeverity
    count: int


class ServiceSlice(BaseModel):
    service: str
    count: int


class RecurringPatternItem(BaseModel):
    group_id: str
    title: str
    service: str
    severity: DebugSeverity
    status: DebugGroupStatus
    occurrence_count: int


class LatencyPercentiles(BaseModel):
    sample_count: int
    p50_ms: Optional[float] = None
    p95_ms: Optional[float] = None
    p99_ms: Optional[float] = None


class DebugAnalyticsResponse(BaseModel):
    kpis: DebugKpiSummary
    volume_timeline: list[ChartBucket]
    severity_breakdown: list[SeveritySlice]
    service_breakdown: list[ServiceSlice]
    recurring_patterns: list[RecurringPatternItem]
    resolution_history: list[ChartBucket]
    investigation_activity: list[ChartBucket]
    latency_percentiles: LatencyPercentiles
    new_vs_recurring: NewVsRecurringBreakdown = Field(default_factory=NewVsRecurringBreakdown)
    outcome_breakdown: OutcomeBreakdown = Field(default_factory=OutcomeBreakdown)
    trend_timeline: list[TrendBucket] = Field(default_factory=list)
    level_breakdown: list[ChartBucket] = Field(default_factory=list)
    category_breakdown: list[CategorySlice] = Field(default_factory=list)
    mtta_minutes: Optional[float] = None
    mttr_minutes: Optional[float] = None


class DebugProjectRegisterRequest(BaseModel):
    name: str = Field(min_length=1, max_length=80)
    service: str = Field(min_length=1, max_length=80)
    environment: str = Field(default="dev", min_length=1, max_length=32)
    language: DebugLanguage = "python"
    mode: DebugModeType = "dev"
    allowed_log_relpath: str = Field(min_length=1, max_length=260)


class DebugProjectUpdateRequest(BaseModel):
    monitoring_enabled: Optional[bool] = None
    environment: Optional[str] = Field(default=None, min_length=1, max_length=32)


class DebugCollectorHeartbeatRequest(BaseModel):
    project_id: Optional[str] = Field(default=None, max_length=80)
    service: Optional[str] = Field(default=None, max_length=80)
    environment: Optional[str] = Field(default=None, max_length=32)
    status: Literal["online", "degraded", "offline"] = "online"
    last_collected_at: Optional[str] = None
    last_error: Optional[str] = Field(default=None, max_length=500)


class DebugProject(BaseModel):
    project_id: str
    name: str
    service: str
    environment: str
    language: DebugLanguage
    mode: DebugModeType = "dev"
    allowed_log_relpath: str
    monitoring_enabled: bool = True
    monitoring_status: str = "registered"
    last_event_at: Optional[str] = None
    last_collected_at: Optional[str] = None
    last_heartbeat_at: Optional[str] = None
    last_error: Optional[str] = None
    events_ingested_count: int = 0
    created_at: str
