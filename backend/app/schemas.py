from typing import Any, Literal, Optional

from pydantic import BaseModel, Field, field_validator


def _coerce_confidence(value: Any) -> float:
    if isinstance(value, (int, float)):
        return max(0.0, min(1.0, float(value)))
    if isinstance(value, str):
        mapping = {"very high": 0.95, "high": 0.9, "medium": 0.7, "moderate": 0.7, "low": 0.4}
        lower = value.strip().lower().rstrip("%")
        if lower in mapping:
            return mapping[lower]
        num = float(lower)
        return max(0.0, min(1.0, num / 100.0 if num > 1.0 else num))
    return 0.8


class BusinessImpact(BaseModel):
    revenue_at_risk_per_min: int = Field(ge=0)
    affected_customers_per_min: int = Field(ge=0)
    sla_tier: str
    blast_radius: str


class DemoAlert(BaseModel):
    id: str
    title: str
    service: str
    severity: str
    runbook_id: str
    summary: str
    business_impact: BusinessImpact
    log_text: str


class RunbookDocument(BaseModel):
    runbook_id: str
    title: str
    service: str
    last_updated: str
    owner: str
    content: str


class MemoryCitation(BaseModel):
    memory_id: str
    bank_id: str
    fact_type: str = "experience"
    date: str
    outcome: Literal["worsened", "worked", "mixed", "observation"] = "observation"
    incident_id: str = "LIVE-LEARNED"
    summary: str
    score: Optional[float] = None
    tags: list[str] = Field(default_factory=list)
    just_learned: bool = False
    source_url: Optional[str] = None
    source_org: Optional[str] = None


class StatelessLLMOutput(BaseModel):
    diagnosis: str
    recommended_actions: list[str]
    risk_level: Literal["critical", "high", "medium", "low"]
    confidence: float = Field(ge=0.0, le=1.0)
    reasoning: str

    @field_validator("confidence", mode="before")
    @classmethod
    def validate_confidence(cls, v: Any) -> float:
        return _coerce_confidence(v)


class StatelessAnalysis(StatelessLLMOutput):
    latency_ms: int
    model_used: str
    cache_hit: bool = False


class BlockedAction(BaseModel):
    command_or_action: str
    reason: str
    past_incident_id: str
    past_date: str
    impact_summary: str
    severity: Literal["critical", "high", "medium", "low"] = "critical"


class VerifiedFix(BaseModel):
    title: str
    steps: list[str]
    commands: list[str]
    expected_recovery_minutes: int = Field(ge=1)
    past_incident_id: str
    past_date: str
    confidence: float = Field(ge=0.0, le=1.0)
    why_safe: str

    @field_validator("confidence", mode="before")
    @classmethod
    def validate_confidence(cls, v: Any) -> float:
        return _coerce_confidence(v)


class HindsightLLMOutput(BaseModel):
    diagnosis: str
    blocked_actions: list[BlockedAction]
    verified_fix: VerifiedFix
    warnings: list[str] = Field(default_factory=list)


class HindsightAnalysis(HindsightLLMOutput):
    latency_ms: int
    model_used: str
    cache_hit: bool = False


class CompareRequest(BaseModel):
    service: Optional[str] = None
    alert_id: Optional[str] = None
    runbook_id: Optional[str] = "RUNBOOK-CHK-04"
    log_text: str = Field(min_length=10)


class CompareResponse(BaseModel):
    run_id: str
    alert_id: Optional[str] = None
    service: str
    mode: Literal["live", "cached"]
    timestamp: str
    business_impact: BusinessImpact
    stateless: StatelessAnalysis
    hindsight: HindsightAnalysis
    memory_citations: list[MemoryCitation]


class OutcomeRequest(BaseModel):
    run_id: Optional[str] = None
    alert_id: Optional[str] = None
    service: str
    action_taken: str = Field(min_length=3)
    outcome: Literal["worked", "worsened"]
    resolution_minutes: Optional[int] = Field(default=None, ge=1, le=600)
    notes: Optional[str] = None


class OutcomeResponse(BaseModel):
    status: str
    mode: Literal["live", "cached"]
    retained_live: bool
    banks_updated: list[str]
    recorded_at: str
    message: str
    new_citations: list[MemoryCitation]
    memory_citations: list[MemoryCitation]


class DriftRequest(BaseModel):
    service: str = "checkout-api"
    runbook_id: str = "RUNBOOK-CHK-04"


class StaleSection(BaseModel):
    section_title: str
    old_guidance: str
    why_dangerous: str
    contradicting_incidents: list[str]
    new_guidance: str


class DriftLLMOutput(BaseModel):
    drift_score: int = Field(ge=0, le=100)
    drift_severity: Literal["critical", "high", "moderate", "aligned"]
    summary: str
    stale_sections: list[StaleSection]
    patched_markdown: str


class DiffRow(BaseModel):
    left_line_no: Optional[int] = None
    left_text: str = ""
    left_type: Literal["context", "removed", "empty"] = "context"
    right_line_no: Optional[int] = None
    right_text: str = ""
    right_type: Literal["context", "added", "empty"] = "context"


class RunbookDriftResponse(BaseModel):
    runbook_id: str
    service: str
    mode: Literal["live", "cached"]
    drift_score: int
    drift_severity: Literal["critical", "high", "moderate", "aligned"]
    summary: str
    stale_sections: list[StaleSection]
    original_markdown: str
    patched_markdown: str
    diff_rows: list[DiffRow]
    reflect_summary: str
    citations: list[MemoryCitation]
    model_used: str
    cache_hit: bool = False
    generated_at: str


class DemoModeRequest(BaseModel):
    mode: Literal["live", "cached"]


class DemoStatusResponse(BaseModel):
    mode: Literal["live", "cached"]
    hindsight_configured: bool
    groq_configured: bool
    groq_model: str
    groq_fallback_model: str
    banks: list[str]
    cache_ready: bool
    last_seeded_at: Optional[str] = None
    last_outcome_at: Optional[str] = None
    seeded_count: int = 0
    live_retains_count: int = 0
    total_runs: int = 0


class LiveFeedIncident(BaseModel):
    id: str
    provider: str
    service: str
    title: str
    impact: str
    status: str
    created_at: str
    updated_at: str
    shortlink: str
    timeline_summary: str
    log_text: str


class LiveFeedResponse(BaseModel):
    mode: Literal["live", "cached"]
    source: Literal["live_api", "cached_snapshot"]
    fetched_at: str
    providers: list[str]
    incidents: list[LiveFeedIncident]


class LiveFeedIngestRequest(BaseModel):
    incidents: list[LiveFeedIncident]


class LiveFeedIngestResponse(BaseModel):
    status: str
    mode: Literal["live", "cached"]
    ingested_count: int
    retained_live: bool
    banks_updated: list[str]
    new_citations: list[MemoryCitation]
    message: str
