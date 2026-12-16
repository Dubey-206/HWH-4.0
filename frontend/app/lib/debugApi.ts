import type { MemoryCitation } from "./api";

export type DebugModeType = "app" | "dev";
export type DebugSeverity = "critical" | "high" | "medium" | "low";
export type DebugGroupStatus = "active" | "investigating" | "resolved";
export type DebugLanguage = "python" | "nodejs" | "generic";

export interface DebugSecurityStatus {
  authenticated: boolean;
  auth_method: string;
  token_fingerprint?: string;
  query_token_rejected: boolean;
  two_stage_redaction_enabled: boolean;
  pattern_redaction_guarantee: string;
  process_wrapping_enabled: boolean;
  read_only_default: boolean;
  csrf_protection_enabled: boolean;
  max_payload_bytes: number;
  max_batch_size: number;
  max_upload_bytes: number;
  rate_limit: {
    requests: number;
    window_seconds: number;
    scope: string;
  };
}

export interface DebugIngestEventInput {
  timestamp?: string;
  mode?: DebugModeType;
  application?: string;
  service?: string;
  environment?: string;
  level?: string;
  message?: string;
  raw_log?: string;
  exception_type?: string;
  stack_trace?: string;
  trace_id?: string;
  request_id?: string;
  source_file?: string;
  line_number?: number;
  language?: DebugLanguage;
  code_context?: string;
  latency_ms?: number;
  metadata?: Record<string, unknown>;
}

export interface NormalizedDebugEvent {
  event_id: string;
  group_id: string;
  fingerprint: string;
  mode: DebugModeType;
  application: string;
  service: string;
  environment: string;
  log_level: string;
  severity: DebugSeverity;
  error_type: string;
  message: string;
  stack_trace: string;
  trace_id?: string | null;
  request_id?: string | null;
  source_file?: string | null;
  line_number?: number | null;
  language: DebugLanguage;
  code_context?: string | null;
  redaction_count: number;
  injection_markers: string[];
  metadata: Record<string, unknown>;
  latency_ms?: number | null;
  occurred_at: string;
  ingested_at: string;
}

export interface DebugErrorGroup {
  group_id: string;
  fingerprint: string;
  mode: DebugModeType;
  application: string;
  service: string;
  environment: string;
  error_type: string;
  title: string;
  severity: DebugSeverity;
  status: DebugGroupStatus;
  occurrence_count: number;
  first_seen: string;
  last_seen: string;
  source_file?: string | null;
  line_number?: number | null;
  latest_report_id?: string | null;
  last_investigated_at?: string | null;
  resolved_at?: string | null;
  resolution_minutes?: number | null;
  is_recurring?: boolean;
  pattern_changed?: boolean;
  change_summary?: string | null;
  environments_seen?: string[];
  applications_seen?: string[];
  investigation_state?: string;
  investigation_error?: string | null;
  resolution_stage?: string;
  developer_action_status?: string | null;
  action_taken?: string | null;
  verification_notes?: string | null;
  verification_passed?: boolean | null;
  acknowledged_at?: string | null;
}

export interface DebugIngestResponse {
  status: string;
  ingested_count: number;
  deduplicated_count?: number;
  redaction_count: number;
  auto_queued_groups?: string[];
  events: NormalizedDebugEvent[];
  groups: DebugErrorGroup[];
}

export interface DebugTimelineEvent {
  stage:
    | "detected"
    | "grouped"
    | "investigation_queued"
    | "investigation_started"
    | "groq_completed"
    | "memory_recalled"
    | "report_generated"
    | "developer_action"
    | "fix_applied"
    | "verification"
    | "outcome_verified"
    | "memory_retained"
    | "reopened"
    | "investigation_failed";
  detail: string;
  created_at: string;
}

export interface RootCauseHypothesis {
  rank: number;
  title: string;
  explanation: string;
  supporting_evidence: string[];
  missing_evidence: string[];
  confidence: number;
  confidence_explanation?: string | null;
  evidence_strength: "strong" | "moderate" | "weak";
  suggested_verification_steps: string[];
}

export interface DebugReport {
  report_id: string;
  group_id: string;
  error_summary: string;
  error_classification: string;
  severity: DebugSeverity;
  affected_service: string;
  first_observed: string;
  last_observed: string;
  hypotheses: RootCauseHypothesis[];
  supporting_evidence: string[];
  stack_trace: string;
  source_location: {
    file?: string | null;
    line?: number | null;
  };
  similar_historical_incidents: MemoryCitation[];
  previously_successful_fixes: string[];
  previously_harmful_interventions: string[];
  recommended_debugging_steps: string[];
  potential_code_or_config_changes: string[];
  verification_procedure: string[];
  citations: MemoryCitation[];
  potential_impact?: string;
  recommended_solution?: string;
  suggested_patch?: string | null;
  hindsight_comparison_note?: string;
  alternative_hypotheses?: string[];
  missing_information?: string[];
  application_name?: string;
  environment?: string;
  occurrence_count?: number;
  resolution_stage?: string;
  confirmed_facts: string[];
  ai_status: "completed" | "cached_or_unconfigured" | "upstream_error";
  ai_note?: string | null;
  model_used: string;
  cache_hit: boolean;
  generated_at: string;
}

export interface DebugGroupDetail {
  group: DebugErrorGroup;
  events: NormalizedDebugEvent[];
  timeline: DebugTimelineEvent[];
  latest_report?: DebugReport | null;
}

export interface DebugOutcomeResponse {
  status: string;
  group: DebugErrorGroup;
  mode: "live" | "cached";
  retained_live: boolean;
  banks_updated: string[];
  recorded_at: string;
  message: string;
  new_citations: MemoryCitation[];
  timeline: DebugTimelineEvent[];
}

export interface DebugSideComparePanel {
  diagnosis: string;
  top_hypothesis: string;
  recommended_actions: string[];
  warnings: string[];
  confidence_note: string;
  ai_status: "completed" | "cached_or_unconfigured" | "upstream_error";
  ai_note?: string | null;
  model_used: string;
  latency_ms: number;
}

export interface DebugCompareResponse {
  group_id: string;
  service: string;
  error_type: string;
  stateless: DebugSideComparePanel;
  hindsight: DebugSideComparePanel;
  citations: MemoryCitation[];
  compared_at: string;
}

export interface DebugDeveloperActionResponse {
  status: string;
  group: DebugErrorGroup;
  timeline: DebugTimelineEvent[];
  message: string;
}

export interface DebugKpiSummary {
  total_errors: number;
  active_errors: number;
  critical_errors: number;
  resolved_errors: number;
  affected_services: number;
  error_rate_per_hour: number;
  warning_events?: number;
  monitored_apps?: number;
  online_apps?: number;
  investigations_in_progress?: number;
  unresolved_groups?: number;
  collector_health?: "healthy" | "degraded" | "idle" | "offline";
}

export interface DebugTrendBucket {
  label: string;
  total: number;
  critical: number;
  warning: number;
}

export interface DebugCategorySlice {
  category: string;
  count: number;
}

export interface DebugAnalyticsResponse {
  kpis: DebugKpiSummary;
  volume_timeline: { label: string; count: number }[];
  severity_breakdown: { severity: DebugSeverity; count: number }[];
  service_breakdown: { service: string; count: number }[];
  recurring_patterns: {
    group_id: string;
    title: string;
    service: string;
    severity: DebugSeverity;
    status: DebugGroupStatus;
    occurrence_count: number;
  }[];
  resolution_history: { label: string; count: number }[];
  investigation_activity: { label: string; count: number }[];
  latency_percentiles: {
    sample_count: number;
    p50_ms?: number | null;
    p95_ms?: number | null;
    p99_ms?: number | null;
  };
  new_vs_recurring?: { new_count: number; recurring_count: number };
  outcome_breakdown?: { worked_count: number; worsened_count: number; pending_count: number };
  trend_timeline?: DebugTrendBucket[];
  level_breakdown?: { label: string; count: number }[];
  category_breakdown?: DebugCategorySlice[];
  mtta_minutes?: number | null;
  mttr_minutes?: number | null;
}

export interface DebugProject {
  project_id: string;
  name: string;
  service: string;
  environment: string;
  language: DebugLanguage;
  mode?: DebugModeType;
  allowed_log_relpath: string;
  monitoring_enabled?: boolean;
  monitoring_status?: string;
  last_event_at?: string | null;
  last_collected_at?: string | null;
  last_heartbeat_at?: string | null;
  last_error?: string | null;
  events_ingested_count?: number;
  created_at: string;
}

export interface DebugProjectRegisterInput {
  name: string;
  service: string;
  environment: string;
  language: DebugLanguage;
  mode?: DebugModeType;
  allowed_log_relpath: string;
}

export class DebugApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

const API_BASE = process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000";

async function debugRequest<T>(path: string, init?: RequestInit): Promise<T> {
  const isFormData = typeof FormData !== "undefined" && init?.body instanceof FormData;
  const res = await fetch(`${API_BASE}${path}`, {
    ...init,
    credentials: "include",
    headers: {
      "X-Requested-With": "RunbookDrift",
      ...(isFormData ? {} : { "Content-Type": "application/json" }),
      ...(init?.headers ?? {}),
    },
    cache: "no-store",
  });

  if (!res.ok) {
    let message = `Request failed (${res.status})`;
    try {
      const body = (await res.json()) as { detail?: string };
      if (body?.detail) message = body.detail;
    } catch {
      // Ignore non-JSON errors
    }
    throw new DebugApiError(message, res.status);
  }

  return (await res.json()) as T;
}

export const debugApi = {
  createSession: (token: string) =>
    debugRequest<{ authenticated: boolean; auth_method: string; expires_in_seconds: number }>(
      "/debug/auth/session",
      {
        method: "POST",
        headers: { "X-Debug-Token": token.trim() },
      }
    ),

  logoutSession: () =>
    debugRequest<{ authenticated: boolean }>("/debug/auth/logout", {
      method: "POST",
    }),

  getSecurityStatus: () => debugRequest<DebugSecurityStatus>("/debug/security/status"),

  ingestEvents: (events: DebugIngestEventInput[]) =>
    debugRequest<DebugIngestResponse>("/debug/ingest", {
      method: "POST",
      body: JSON.stringify({ events }),
    }),

  uploadLogFile: (payload: {
    file: File;
    mode: DebugModeType;
    application: string;
    service: string;
    environment: string;
  }) => {
    const form = new FormData();
    form.append("file", payload.file);
    form.append("mode", payload.mode);
    form.append("application", payload.application);
    form.append("service", payload.service);
    form.append("environment", payload.environment);
    return debugRequest<DebugIngestResponse>("/debug/upload", {
      method: "POST",
      body: form,
    });
  },

  getEvents: (params: {
    mode?: string;
    service?: string;
    environment?: string;
    severity?: string;
    log_level?: string;
    category?: string;
    group_id?: string;
    time_range?: string;
    since?: string;
    until?: string;
    q?: string;
    sort_by?: "occurred_at" | "severity";
    sort_dir?: "asc" | "desc";
    offset?: number;
    limit?: number;
  }) => {
    const qs = new URLSearchParams();
    Object.entries(params).forEach(([k, v]) => {
      if (v !== undefined && v !== "") qs.set(k, String(v));
    });
    return debugRequest<NormalizedDebugEvent[]>(`/debug/events?${qs.toString()}`);
  },

  getGroups: (params: {
    mode?: string;
    service?: string;
    environment?: string;
    severity?: string;
    category?: string;
    status?: string;
    time_range?: string;
    q?: string;
    sort_by?: "last_seen" | "occurrence_count" | "severity";
    sort_dir?: "asc" | "desc";
    offset?: number;
    limit?: number;
  }) => {
    const qs = new URLSearchParams();
    Object.entries(params).forEach(([k, v]) => {
      if (v !== undefined && v !== "") qs.set(k, String(v));
    });
    return debugRequest<DebugErrorGroup[]>(`/debug/groups?${qs.toString()}`);
  },

  getGroupDetail: (groupId: string) =>
    debugRequest<DebugGroupDetail>(`/debug/groups/${encodeURIComponent(groupId)}`),

  investigateGroup: (groupId: string, opts?: { force?: boolean; code_context?: string }) =>
    debugRequest<DebugReport>(`/debug/groups/${encodeURIComponent(groupId)}/investigate`, {
      method: "POST",
      body: JSON.stringify({
        force: opts?.force ?? false,
        code_context: opts?.code_context ?? null,
      }),
    }),

  recordOutcome: (
    groupId: string,
    payload: {
      action_taken: string;
      outcome: "worked" | "worsened";
      resolution_minutes?: number | null;
      notes?: string | null;
      verified?: boolean;
    }
  ) =>
    debugRequest<DebugOutcomeResponse>(
      `/debug/groups/${encodeURIComponent(groupId)}/outcome`,
      {
        method: "POST",
        body: JSON.stringify(payload),
      }
    ),

  applyAction: (
    groupId: string,
    payload: {
      action_type:
        | "accept_recommendation"
        | "reject_recommendation"
        | "mark_fix_applied"
        | "record_verification"
        | "reopen";
      action_summary?: string;
      notes?: string | null;
      verification_passed?: boolean | null;
    }
  ) =>
    debugRequest<DebugDeveloperActionResponse>(
      `/debug/groups/${encodeURIComponent(groupId)}/action`,
      {
        method: "POST",
        body: JSON.stringify(payload),
      }
    ),

  compareGroup: (groupId: string) =>
    debugRequest<DebugCompareResponse>(
      `/debug/groups/${encodeURIComponent(groupId)}/compare`,
      { method: "POST" }
    ),

  exportReport: async (reportId: string, format: "md" | "json") => {
    const res = await fetch(
      `${API_BASE}/debug/reports/${encodeURIComponent(reportId)}/export?format=${format}`,
      {
        credentials: "include",
        headers: { "X-Requested-With": "RunbookDrift" },
        cache: "no-store",
      }
    );
    if (!res.ok) {
      throw new DebugApiError(`Failed to export report (${res.status})`, res.status);
    }
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${reportId}.${format}`;
    a.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  },

  getAnalytics: (params: {
    mode?: string;
    service?: string;
    environment?: string;
    time_range?: string;
  }) => {
    const qs = new URLSearchParams();
    Object.entries(params).forEach(([k, v]) => {
      if (v !== undefined && v !== "") qs.set(k, String(v));
    });
    return debugRequest<DebugAnalyticsResponse>(`/debug/analytics?${qs.toString()}`);
  },

  getProjects: () => debugRequest<DebugProject[]>("/debug/projects"),

  registerProject: (payload: DebugProjectRegisterInput) =>
    debugRequest<DebugProject>("/debug/projects", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  updateProject: (
    projectId: string,
    payload: { monitoring_enabled?: boolean; environment?: string }
  ) =>
    debugRequest<DebugProject>(`/debug/projects/${encodeURIComponent(projectId)}`, {
      method: "PATCH",
      body: JSON.stringify(payload),
    }),

  deleteProject: (projectId: string) =>
    debugRequest<{ deleted: boolean; project_id: string }>(
      `/debug/projects/${encodeURIComponent(projectId)}`,
      { method: "DELETE" }
    ),
};

/**
 * Authenticated SSE stream over fetch ReadableStream (HttpOnly cookie + custom header,
 * zero tokens in URL query parameters).
 */
export async function subscribeDebugStream(opts: {
  signal: AbortSignal;
  onStatus: (status: "connecting" | "connected" | "disconnected") => void;
  onEvent: (eventType: string, payload: unknown) => void;
}): Promise<void> {
  opts.onStatus("connecting");
  const res = await fetch(`${API_BASE}/debug/stream`, {
    method: "GET",
    credentials: "include",
    headers: {
      Accept: "text/event-stream",
      "X-Requested-With": "RunbookDrift",
    },
    signal: opts.signal,
    cache: "no-store",
  });

  if (!res.ok || !res.body) {
    opts.onStatus("disconnected");
    throw new DebugApiError(`SSE stream failed (${res.status})`, res.status);
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder("utf-8");
  let buffer = "";

  opts.onStatus("connected");
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });

      const chunks = buffer.split("\n\n");
      buffer = chunks.pop() ?? "";
      for (const chunk of chunks) {
        if (!chunk.trim() || chunk.startsWith(":")) continue;
        let eventName = "message";
        const dataLines: string[] = [];
        for (const line of chunk.split("\n")) {
          if (line.startsWith("event:")) {
            eventName = line.slice(6).trim();
          } else if (line.startsWith("data:")) {
            dataLines.push(line.slice(5).trim());
          }
        }
        if (dataLines.length > 0) {
          try {
            opts.onEvent(eventName, JSON.parse(dataLines.join("\n")));
          } catch {
            // Ignore malformed frame
          }
        }
      }
    }
  } finally {
    opts.onStatus("disconnected");
  }
}
