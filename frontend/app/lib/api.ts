export type DemoMode = "live" | "cached";

export interface BusinessImpact {
  revenue_at_risk_per_min: number;
  affected_customers_per_min: number;
  sla_tier: string;
  blast_radius: string;
}

export interface DemoAlert {
  id: string;
  title: string;
  service: string;
  severity: string;
  runbook_id: string;
  summary: string;
  business_impact: BusinessImpact;
  log_text: string;
}

export interface RunbookDocument {
  runbook_id: string;
  title: string;
  service: string;
  last_updated: string;
  owner: string;
  content: string;
}

export interface MemoryCitation {
  memory_id: string;
  bank_id: string;
  fact_type: string;
  date: string;
  outcome: "worsened" | "worked" | "mixed" | "observation";
  incident_id: string;
  summary: string;
  score?: number | null;
  tags: string[];
  just_learned: boolean;
  source_url?: string | null;
  source_org?: string | null;
}

export interface StatelessAnalysis {
  diagnosis: string;
  recommended_actions: string[];
  risk_level: "critical" | "high" | "medium" | "low";
  confidence: number;
  reasoning: string;
  latency_ms: number;
  model_used: string;
  cache_hit: boolean;
}

export interface BlockedAction {
  command_or_action: string;
  reason: string;
  past_incident_id: string;
  past_date: string;
  impact_summary: string;
  severity: "critical" | "high" | "medium" | "low";
}

export interface VerifiedFix {
  title: string;
  steps: string[];
  commands: string[];
  expected_recovery_minutes: number;
  past_incident_id: string;
  past_date: string;
  confidence: number;
  why_safe: string;
}

export interface HindsightAnalysis {
  diagnosis: string;
  blocked_actions: BlockedAction[];
  verified_fix: VerifiedFix;
  warnings: string[];
  latency_ms: number;
  model_used: string;
  cache_hit: boolean;
}

export interface CompareRequest {
  service?: string;
  alert_id?: string;
  runbook_id?: string;
  log_text: string;
}

export interface CompareResponse {
  run_id: string;
  alert_id?: string | null;
  service: string;
  mode: DemoMode;
  timestamp: string;
  business_impact: BusinessImpact;
  stateless: StatelessAnalysis;
  hindsight: HindsightAnalysis;
  memory_citations: MemoryCitation[];
}

export interface OutcomeRequest {
  run_id?: string | null;
  alert_id?: string | null;
  service: string;
  action_taken: string;
  outcome: "worked" | "worsened";
  resolution_minutes?: number | null;
  notes?: string | null;
}

export interface OutcomeResponse {
  status: string;
  mode: DemoMode;
  retained_live: boolean;
  banks_updated: string[];
  recorded_at: string;
  message: string;
  new_citations: MemoryCitation[];
  memory_citations: MemoryCitation[];
}

export interface StaleSection {
  section_title: string;
  old_guidance: string;
  why_dangerous: string;
  contradicting_incidents: string[];
  new_guidance: string;
}

export interface DiffRow {
  left_line_no?: number | null;
  left_text: string;
  left_type: "context" | "removed" | "empty";
  right_line_no?: number | null;
  right_text: string;
  right_type: "context" | "added" | "empty";
}

export interface RunbookDriftResponse {
  runbook_id: string;
  service: string;
  mode: DemoMode;
  drift_score: number;
  drift_severity: "critical" | "high" | "moderate" | "aligned";
  summary: string;
  stale_sections: StaleSection[];
  original_markdown: string;
  patched_markdown: string;
  diff_rows: DiffRow[];
  reflect_summary: string;
  citations: MemoryCitation[];
  model_used: string;
  cache_hit: boolean;
  generated_at: string;
}

export interface DemoStatusResponse {
  mode: DemoMode;
  hindsight_configured: boolean;
  groq_configured: boolean;
  groq_model: string;
  groq_fallback_model: string;
  banks: string[];
  cache_ready: boolean;
  last_seeded_at?: string | null;
  last_outcome_at?: string | null;
  seeded_count: number;
  live_retains_count: number;
  total_runs: number;
}

export interface LiveFeedIncident {
  id: string;
  provider: string;
  service: string;
  title: string;
  impact: string;
  status: string;
  created_at: string;
  updated_at: string;
  shortlink: string;
  timeline_summary: string;
  log_text: string;
}

export interface LiveFeedResponse {
  mode: DemoMode;
  source: "live_api" | "cached_snapshot";
  fetched_at: string;
  providers: string[];
  incidents: LiveFeedIncident[];
}

export interface LiveFeedIngestResponse {
  status: string;
  mode: DemoMode;
  ingested_count: number;
  retained_live: boolean;
  banks_updated: string[];
  new_citations: MemoryCitation[];
  message: string;
}

const API_BASE = process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000";

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${API_BASE}${path}`, {
    ...init,
    headers: {
      "Content-Type": "application/json",
      ...(init?.headers ?? {}),
    },
    cache: "no-store",
  });

  if (!res.ok) {
    let message = `Request failed (${res.status})`;
    try {
      const errBody = (await res.json()) as { detail?: string };
      if (errBody?.detail) {
        message = errBody.detail;
      }
    } catch {
      // Ignore non-JSON error body
    }
    throw new Error(message);
  }

  return (await res.json()) as T;
}

export const api = {
  getAlerts: () => request<DemoAlert[]>("/demo/alerts"),
  getRunbook: () => request<RunbookDocument>("/demo/runbook"),
  getStatus: () => request<DemoStatusResponse>("/demo/status"),
  setMode: (mode: DemoMode) =>
    request<DemoStatusResponse>("/demo/mode", {
      method: "POST",
      body: JSON.stringify({ mode }),
    }),
  compareIncident: (payload: CompareRequest) =>
    request<CompareResponse>("/incidents/compare", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  recordOutcome: (payload: OutcomeRequest) =>
    request<OutcomeResponse>("/incidents/outcome", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  detectDrift: (service = "checkout-api", runbook_id = "RUNBOOK-CHK-04") =>
    request<RunbookDriftResponse>("/runbook/drift", {
      method: "POST",
      body: JSON.stringify({ service, runbook_id }),
    }),
  getLiveFeed: (provider = "all", limit = 12) =>
    request<LiveFeedResponse>(
      `/live-feed/incidents?provider=${encodeURIComponent(provider)}&limit=${limit}`
    ),
  ingestLiveFeed: (incidents: LiveFeedIncident[]) =>
    request<LiveFeedIngestResponse>("/live-feed/ingest", {
      method: "POST",
      body: JSON.stringify({ incidents }),
    }),
};
