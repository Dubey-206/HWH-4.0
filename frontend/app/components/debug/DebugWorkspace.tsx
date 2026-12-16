"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import {
  Activity,
  AlertTriangle,
  Brain,
  Database,
  FileText,
  KeyRound,
  Lock,
  LogOut,
  PauseCircle,
  PlayCircle,
  RefreshCw,
  Server,
  ShieldAlert,
  ShieldCheck,
  Terminal,
  Trash2,
  TrendingUp,
  Upload,
  Wifi,
  WifiOff,
} from "lucide-react";
import {
  DebugApiError,
  debugApi,
  subscribeDebugStream,
  type DebugAnalyticsResponse,
  type DebugCompareResponse,
  type DebugErrorGroup,
  type DebugGroupDetail,
  type DebugProject,
  type DebugSecurityStatus,
  type NormalizedDebugEvent,
} from "../../lib/debugApi";
import { DebugCharts } from "./DebugCharts";
import { DebugMemoryView } from "./DebugMemoryView";
import { DebugReportSheet } from "./DebugReportSheet";
import { DebugSessionActivity } from "./DebugSessionActivity";
import { InvestigationPanel } from "./InvestigationPanel";
import { LocalCollectorModal } from "./LocalCollectorModal";
import { LogExplorer } from "./LogExplorer";
import {
  TestCaseRunner,
  type ProcessedTestCaseResult,
  type TestCaseSubmitPayload,
} from "./TestCaseRunner";
import {
  KpiTile,
  MiniBars,
  MiniRing,
  Segmented,
} from "@/components/ui/corbel-sales-dashboard";

interface DebugWorkspaceProps {
  onToast: (message: string) => void;
}

type DebugSubView = "overview" | "investigation" | "logs" | "memory" | "collector";

export function DebugWorkspace({ onToast }: DebugWorkspaceProps) {
  const [authState, setAuthState] = useState<
    "checking" | "authenticated" | "unauthenticated" | "unconfigured"
  >("checking");
  const [authError, setAuthError] = useState<string | null>(null);
  const [tokenInput, setTokenInput] = useState("");
  const [isConnecting, setIsConnecting] = useState(false);
  const [securityStatus, setSecurityStatus] = useState<DebugSecurityStatus | null>(null);

  const [subView, setSubView] = useState<DebugSubView>("overview");
  const [modeFilter, setModeFilter] = useState<"all" | "app" | "dev">("all");
  const [serviceFilter, setServiceFilter] = useState("all");
  const [envFilter, setEnvFilter] = useState("all");
  const [timeRange, setTimeRange] = useState("24h");
  const [severityFilter, setSeverityFilter] = useState("all");
  const [levelFilter, setLevelFilter] = useState("all");
  const [categoryFilter, setCategoryFilter] = useState("all");
  const [sinceFilter, setSinceFilter] = useState("");
  const [untilFilter, setUntilFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [sortBy, setSortBy] = useState<"last_seen" | "occurrence_count" | "severity">("last_seen");
  const [searchQuery, setSearchQuery] = useState("");
  const [page, setPage] = useState(0);
  const pageSize = 50;

  const [streamStatus, setStreamStatus] = useState<"connecting" | "connected" | "disconnected">(
    "disconnected"
  );
  const [streamPaused, setStreamPaused] = useState(false);

  const [analytics, setAnalytics] = useState<DebugAnalyticsResponse | null>(null);
  const [groups, setGroups] = useState<DebugErrorGroup[]>([]);
  const [events, setEvents] = useState<NormalizedDebugEvent[]>([]);
  const [projects, setProjects] = useState<DebugProject[]>([]);
  const [selectedGroupId, setSelectedGroupId] = useState<string | null>(null);
  const [groupDetail, setGroupDetail] = useState<DebugGroupDetail | null>(null);
  const [compareData, setCompareData] = useState<DebugCompareResponse | null>(null);

  const [isLoadingData, setIsLoadingData] = useState(false);
  const [isLoadingDetail, setIsLoadingDetail] = useState(false);
  const [isInvestigatingId, setIsInvestigatingId] = useState<string | null>(null);
  const [isComparing, setIsComparing] = useState(false);
  const [isSubmittingOutcome, setIsSubmittingOutcome] = useState(false);
  const [outcomeMessage, setOutcomeMessage] = useState<string | null>(null);
  const [workspaceError, setWorkspaceError] = useState<string | null>(null);

  const [isProcessingTest, setIsProcessingTest] = useState(false);
  const [testProcessError, setTestProcessError] = useState<string | null>(null);
  const [lastProcessedTest, setLastProcessedTest] = useState<ProcessedTestCaseResult | null>(null);

  const [isReportOpen, setIsReportOpen] = useState(false);
  const [isCollectorOpen, setIsCollectorOpen] = useState(false);

  const streamPausedRef = useRef(streamPaused);
  streamPausedRef.current = streamPaused;
  const selectedGroupIdRef = useRef(selectedGroupId);
  selectedGroupIdRef.current = selectedGroupId;

  const loadWorkspaceData = useCallback(async () => {
    setIsLoadingData(true);
    setWorkspaceError(null);
    try {
      const [an, grps, evs, projs] = await Promise.all([
        debugApi.getAnalytics({
          mode: modeFilter,
          service: serviceFilter,
          environment: envFilter,
          time_range: timeRange,
        }),
        debugApi.getGroups({
          mode: modeFilter,
          service: serviceFilter,
          environment: envFilter,
          severity: severityFilter,
          category: categoryFilter,
          status: statusFilter,
          sort_by: sortBy,
          time_range: timeRange,
          q: searchQuery,
          offset: page * pageSize,
          limit: pageSize,
        }),
        debugApi.getEvents({
          mode: modeFilter,
          service: serviceFilter,
          environment: envFilter,
          severity: severityFilter,
          log_level: levelFilter,
          category: categoryFilter,
          since: sinceFilter.trim() || undefined,
          until: untilFilter.trim() || undefined,
          time_range: timeRange,
          q: searchQuery,
          offset: page * pageSize,
          limit: pageSize,
        }),
        debugApi.getProjects(),
      ]);
      setAnalytics(an);
      setGroups(grps);
      setEvents(evs);
      setProjects(projs);
      if (
        grps.length > 0 &&
        (!selectedGroupIdRef.current || !grps.some((g) => g.group_id === selectedGroupIdRef.current))
      ) {
        setSelectedGroupId(grps[0].group_id);
      }
    } catch (err) {
      if (err instanceof DebugApiError && err.status === 401) {
        setAuthState("unauthenticated");
        return;
      }
      setWorkspaceError(err instanceof Error ? err.message : "Failed to load debug telemetry.");
    } finally {
      setIsLoadingData(false);
    }
  }, [
    categoryFilter,
    envFilter,
    levelFilter,
    modeFilter,
    page,
    searchQuery,
    serviceFilter,
    severityFilter,
    sinceFilter,
    sortBy,
    statusFilter,
    timeRange,
    untilFilter,
  ]);

  const loadGroupDetail = useCallback(async (groupId: string) => {
    setIsLoadingDetail(true);
    try {
      const detail = await debugApi.getGroupDetail(groupId);
      setGroupDetail(detail);
    } catch (err) {
      if (err instanceof DebugApiError && err.status === 401) {
        setAuthState("unauthenticated");
      }
    } finally {
      setIsLoadingDetail(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    async function checkSession() {
      try {
        const status = await debugApi.getSecurityStatus();
        if (!active) return;
        setSecurityStatus(status);
        setAuthState("authenticated");
      } catch (err) {
        if (!active) return;
        if (err instanceof DebugApiError && err.status === 503) {
          setAuthState("unconfigured");
          setAuthError(err.message);
        } else {
          setAuthState("unauthenticated");
        }
      }
    }
    checkSession();
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (authState === "authenticated") {
      void loadWorkspaceData();
    }
  }, [authState, loadWorkspaceData]);

  useEffect(() => {
    setCompareData(null);
    if (authState === "authenticated" && selectedGroupId) {
      void loadGroupDetail(selectedGroupId);
    } else if (!selectedGroupId) {
      setGroupDetail(null);
    }
  }, [authState, selectedGroupId, loadGroupDetail]);

  useEffect(() => {
    if (authState !== "authenticated") return;
    let disposed = false;
    let activeCtrl: AbortController | null = null;
    let retryTimer: number | null = null;
    let attempt = 0;

    const connect = () => {
      if (disposed) return;
      activeCtrl = new AbortController();
      subscribeDebugStream({
        signal: activeCtrl.signal,
        onStatus: (st) => {
          setStreamStatus(st);
          if (st === "connected") attempt = 0;
        },
        onEvent: (eventType) => {
          if (streamPausedRef.current) return;
          if (
            eventType === "event_ingested" ||
            eventType === "group_updated" ||
            eventType === "investigation_queued" ||
            eventType === "investigation_completed" ||
            eventType === "investigation_failed" ||
            eventType === "outcome_retained" ||
            eventType === "collector_heartbeat" ||
            eventType === "project_updated" ||
            eventType === "project_removed"
          ) {
            void loadWorkspaceData();
            if (selectedGroupIdRef.current) {
              void loadGroupDetail(selectedGroupIdRef.current);
            }
          }
        },
      }).catch(() => {
        if (disposed || activeCtrl?.signal.aborted) return;
        setStreamStatus("disconnected");
        const delayMs = Math.min(10000, 1000 * Math.pow(2, attempt++));
        retryTimer = window.setTimeout(connect, delayMs);
      });
    };

    connect();
    return () => {
      disposed = true;
      if (retryTimer !== null) window.clearTimeout(retryTimer);
      activeCtrl?.abort();
    };
  }, [authState, loadGroupDetail, loadWorkspaceData]);

  const handleConnectSession = async (e: FormEvent) => {
    e.preventDefault();
    if (!tokenInput.trim()) return;
    setIsConnecting(true);
    setAuthError(null);
    try {
      await debugApi.createSession(tokenInput);
      setTokenInput("");
      const status = await debugApi.getSecurityStatus();
      setSecurityStatus(status);
      setAuthState("authenticated");
      onToast("Debug session authenticated via HttpOnly cookie");
    } catch (err) {
      if (err instanceof DebugApiError && err.status === 503) {
        setAuthState("unconfigured");
      }
      setAuthError(err instanceof Error ? err.message : "Authentication failed.");
    } finally {
      setIsConnecting(false);
    }
  };

  const handleLogout = async () => {
    try {
      await debugApi.logoutSession();
    } catch {
      // ignore
    }
    setAuthState("unauthenticated");
    setStreamStatus("disconnected");
    setGroupDetail(null);
    setLastProcessedTest(null);
    onToast("Debug session revoked");
  };

  const handleSelectAndInspect = (groupId: string) => {
    setSelectedGroupId(groupId);
    setSubView("investigation");
  };

  const handleInvestigate = async (groupId: string, force = false) => {
    setIsInvestigatingId(groupId);
    setSelectedGroupId(groupId);
    setOutcomeMessage(null);
    try {
      const report = await debugApi.investigateGroup(groupId, { force });
      await loadGroupDetail(groupId);
      await loadWorkspaceData();
      onToast(
        report.ai_status === "completed"
          ? `Report ${report.report_id} generated (${report.hypotheses.length} hypotheses)`
          : `Report ${report.report_id} ready (${report.ai_status})`
      );
    } catch (err) {
      setWorkspaceError(err instanceof Error ? err.message : "Investigation failed.");
    } finally {
      setIsInvestigatingId(null);
    }
  };

  const handleProcessTestCase = async (payload: TestCaseSubmitPayload) => {
    setIsProcessingTest(true);
    setTestProcessError(null);
    try {
      const ingestRes = await debugApi.ingestEvents([payload]);
      const primaryGroup = ingestRes.groups[0];
      if (!primaryGroup) {
        throw new Error("Ingestion succeeded but no error group was returned.");
      }
      setSelectedGroupId(primaryGroup.group_id);
      const report = await debugApi.investigateGroup(primaryGroup.group_id, { force: true });
      await Promise.all([loadWorkspaceData(), loadGroupDetail(primaryGroup.group_id)]);
      setLastProcessedTest({
        event: ingestRes.events[0] ?? null,
        group: primaryGroup,
        report,
        redactionCount: ingestRes.redaction_count,
        deduplicatedCount: ingestRes.deduplicated_count ?? 0,
      });
      onToast(`Processed ${primaryGroup.group_id} (${report.hypotheses.length} hypotheses)`);
    } catch (err) {
      if (err instanceof DebugApiError && err.status === 401) {
        setAuthState("unauthenticated");
        return;
      }
      const msg = err instanceof Error ? err.message : "Failed to process test case.";
      setTestProcessError(msg);
    } finally {
      setIsProcessingTest(false);
    }
  };

  const handleDeveloperAction = async (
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
  ) => {
    try {
      const res = await debugApi.applyAction(groupId, payload);
      setOutcomeMessage(res.message);
      await loadGroupDetail(groupId);
      await loadWorkspaceData();
      onToast(res.message);
    } catch (err) {
      setWorkspaceError(err instanceof Error ? err.message : "Developer action failed.");
    }
  };

  const handleRecordOutcome = async (
    groupId: string,
    outcome: "worked" | "worsened",
    actionTaken: string,
    notes: string,
    verified: boolean
  ) => {
    setIsSubmittingOutcome(true);
    setOutcomeMessage(null);
    try {
      const res = await debugApi.recordOutcome(groupId, {
        action_taken: actionTaken,
        outcome,
        resolution_minutes: outcome === "worked" ? 4 : null,
        notes: notes.trim() || null,
        verified,
      });
      setOutcomeMessage(res.message);
      await loadGroupDetail(groupId);
      await loadWorkspaceData();
      onToast(res.message);
    } catch (err) {
      setWorkspaceError(err instanceof Error ? err.message : "Failed to record outcome.");
    } finally {
      setIsSubmittingOutcome(false);
    }
  };

  const handleRunCompare = async (groupId: string) => {
    setIsComparing(true);
    try {
      const res = await debugApi.compareGroup(groupId);
      setCompareData(res);
      onToast("Stateless vs Hindsight debug comparison complete");
    } catch (err) {
      setWorkspaceError(err instanceof Error ? err.message : "Comparison failed.");
    } finally {
      setIsComparing(false);
    }
  };

  const handleIngestSample = async () => {
    await handleProcessTestCase({
      mode: modeFilter === "dev" ? "dev" : "app",
      application: "checkout-service",
      service: "checkout-api",
      environment: envFilter === "all" ? "prod" : envFilter,
      level: "ERROR",
      trace_id: "tr-demo-8841",
      raw_log:
        'Traceback (most recent call last):\n  File "app/cart_cache.py", line 142, in get_recommendations\n    return await redis_client.get(key)\nRedisTimeoutException: Connection pool exhausted on redis-checkout-cluster (active=64/64, waiting=312)',
    });
  };

  const availableServices = useMemo(() => {
    const s = new Set<string>(["checkout-api", "payments-worker", "inventory-sync", "auth-gateway"]);
    projects.forEach((p) => s.add(p.service));
    groups.forEach((g) => s.add(g.service));
    events.forEach((e) => s.add(e.service));
    return Array.from(s);
  }, [events, groups, projects]);

  const availableEnvs = useMemo(() => {
    const s = new Set<string>(["prod", "staging", "dev"]);
    projects.forEach((p) => s.add(p.environment));
    groups.forEach((g) => s.add(g.environment));
    return Array.from(s);
  }, [groups, projects]);

  const clearChartFilters = () => {
    setPage(0);
    setSeverityFilter("all");
    setLevelFilter("all");
    setCategoryFilter("all");
    setSinceFilter("");
    setUntilFilter("");
  };

  if (authState === "checking") {
    return (
      <div className="cb-pane flex min-h-[360px] items-center justify-center p-8 text-sm">
        Checking authenticated Live Debug session...
      </div>
    );
  }

  if (authState === "unconfigured" || authState === "unauthenticated") {
    return (
      <section aria-label="Debug Authentication" className="cb-pane mx-auto flex max-w-xl flex-col gap-4 p-6">
        <div className="flex items-center gap-3">
          <span className="cb-well grid h-11 w-11 place-items-center rounded-full text-[var(--cb-primary)]">
            <Lock className="h-5 w-5" />
          </span>
          <div>
            <h2 className="text-base font-bold">
              {authState === "unconfigured"
                ? "Configure DEBUG_INGEST_TOKEN on Backend"
                : "Authenticate Live Debug Session"}
            </h2>
            <p className="cb-muted text-xs">
              Every <code>/debug/*</code> endpoint requires authentication via HttpOnly cookie or header token (never URL query params).
            </p>
          </div>
        </div>

        {authState === "unconfigured" ? (
          <div className="rounded-[16px] bg-[var(--cb-warn-soft)] p-4 text-xs text-[var(--cb-warn)]">
            <p className="font-semibold">{authError}</p>
            <p className="mt-2">Provision a strong token in <code>.env</code> and restart the backend.</p>
          </div>
        ) : (
          <form onSubmit={handleConnectSession} className="flex flex-col gap-3">
            <label className="grid gap-1.5">
              <span className="cb-muted text-xs font-semibold">
                Operator Debug Token — value of <code>DEBUG_INGEST_TOKEN</code> in <code>.env</code>
              </span>
              <input
                type="password"
                value={tokenInput}
                onChange={(e) => setTokenInput(e.target.value)}
                placeholder="Paste DEBUG_INGEST_TOKEN (not GROQ_API_KEY)..."
                autoComplete="off"
                className="cb-input font-mono text-xs"
                required
              />
            </label>
            <p className="cb-faint text-[11px]">
              Tip: Copy the active <code>DEBUG_INGEST_TOKEN</code> line from your root <code>.env</code> file (must match the running backend process; exchanged securely for an HttpOnly cookie).
            </p>
            {authError && (
              <div className="rounded-[12px] bg-[var(--cb-down-soft)] px-3 py-2 text-xs text-[var(--cb-down)]">
                {authError} Verify you pasted <code>DEBUG_INGEST_TOKEN</code> (not <code>GROQ_API_KEY</code>) without extra spaces.
              </div>
            )}
            <button type="submit" disabled={isConnecting} className="cb-btn cb-btn-ink">
              <ShieldCheck className="h-4 w-4" />
              {isConnecting ? "Authenticating..." : "Open Secure Debug Session"}
            </button>
          </form>
        )}
      </section>
    );
  }

  const kpis = analytics?.kpis;
  const activeReport = groupDetail?.latest_report ?? lastProcessedTest?.report ?? null;
  const activeDebugSessions =
    (securityStatus?.authenticated ? 1 : 0) + (kpis?.online_apps ?? 0);

  return (
    <div className="flex flex-col gap-4">
      <div className="cb-pane flex flex-wrap items-center justify-between gap-2.5 p-3.5">
        <div className="flex flex-wrap items-center gap-2">
          <Segmented<DebugSubView>
            small
            label="Debug workspace view"
            value={subView}
            onChange={setSubView}
            items={[
              { id: "overview", label: "Overview" },
              { id: "investigation", label: "Investigation" },
              { id: "logs", label: "Log Explorer" },
              { id: "memory", label: "Memory Intel" },
              { id: "collector", label: "Collector Health" },
            ]}
            counts={{
              overview: kpis?.unresolved_groups ?? groups.length,
              logs: events.length,
              collector: projects.length,
            }}
          />

          <Segmented<"all" | "app" | "dev">
            small
            label="Monitoring mode"
            value={modeFilter}
            onChange={setModeFilter}
            items={[
              { id: "all", label: "All" },
              { id: "app", label: "Apps" },
              { id: "dev", label: "Local Dev" },
            ]}
          />

          <select
            aria-label="Application or service filter"
            value={serviceFilter}
            onChange={(e) => setServiceFilter(e.target.value)}
            className="cb-input !h-8 !w-auto !rounded-full !px-3 font-mono text-xs"
          >
            <option value="all">All services</option>
            {availableServices.map((svc) => (
              <option key={svc} value={svc}>
                {svc}
              </option>
            ))}
          </select>

          <select
            aria-label="Environment filter"
            value={envFilter}
            onChange={(e) => setEnvFilter(e.target.value)}
            className="cb-input !h-8 !w-auto !rounded-full !px-3 font-mono text-xs"
          >
            <option value="all">All envs</option>
            {availableEnvs.map((env) => (
              <option key={env} value={env}>
                {env}
              </option>
            ))}
          </select>

          <select
            aria-label="Time range"
            value={timeRange}
            onChange={(e) => setTimeRange(e.target.value)}
            className="cb-input !h-8 !w-auto !rounded-full !px-3 font-mono text-xs"
          >
            <option value="15m">Last 15m</option>
            <option value="1h">Last 1h</option>
            <option value="6h">Last 6h</option>
            <option value="24h">Last 24h</option>
            <option value="7d">Last 7d</option>
            <option value="all">All time</option>
          </select>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span
            className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 font-mono text-[10.5px] font-bold ${
              streamStatus === "connected"
                ? "bg-[var(--cb-up-soft)] text-[var(--cb-up)]"
                : streamStatus === "connecting"
                  ? "bg-[var(--cb-warn-soft)] text-[var(--cb-warn)]"
                  : "bg-[var(--cb-down-soft)] text-[var(--cb-down)]"
            }`}
          >
            {streamStatus === "connected" ? <Wifi className="h-3 w-3" /> : <WifiOff className="h-3 w-3" />}
            SSE {streamPaused ? "PAUSED" : streamStatus.toUpperCase()}
          </span>

          <button type="button" onClick={loadWorkspaceData} className="cb-btn cb-btn-sm !h-8">
            <RefreshCw className={`h-3.5 w-3.5 ${isLoadingData ? "animate-spin" : ""}`} />
            Refresh
          </button>

          <button type="button" onClick={() => setIsCollectorOpen(true)} className="cb-btn cb-btn-sm !h-8">
            <Upload className="h-3.5 w-3.5" />
            Register / Upload
          </button>

          <button type="button" onClick={handleLogout} className="cb-btn cb-btn-sm !h-8" title="Revoke debug session">
            <LogOut className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {workspaceError && (
        <div role="alert" className="rounded-[14px] bg-[var(--cb-down-soft)] px-4 py-2.5 text-xs text-[var(--cb-down)]">
          {workspaceError}
        </div>
      )}

      {/* A. Executive Overview KPI Cards (6 Cards backed strictly by real backend metrics) */}
      <section
        aria-label="Executive Live Debug KPIs"
        className="grid grid-cols-2 gap-3.5 sm:grid-cols-3 xl:grid-cols-6"
      >
        <KpiTile
          i={0}
          tone="sky"
          label="Total logs ingested"
          tip="Total sanitized error events stored across the active time window."
          value={kpis?.total_errors ?? 0}
          format={(n) => `${Math.round(n)}`}
          deltaLabel={`${kpis?.affected_services ?? 0} service(s)`}
          more="Inspect stream"
          onMore={() => setSubView("logs")}
        >
          <Terminal className="h-5 w-5 opacity-70" />
        </KpiTile>

        <KpiTile
          i={1}
          tone="coral"
          label="Critical errors"
          tip="Unresolved SEV-1 critical incident groups requiring operator triage."
          value={kpis?.critical_errors ?? 0}
          format={(n) => `${Math.round(n)}`}
          deltaLabel={`${kpis?.active_errors ?? 0} active groups`}
          more="Filter critical"
          onMore={() => {
            setSeverityFilter((prev) => (prev === "critical" ? "all" : "critical"));
            setSubView("logs");
          }}
        >
          <ShieldAlert className="h-5 w-5 opacity-70" />
        </KpiTile>

        <KpiTile
          i={2}
          tone="lemon"
          label="Warning events"
          tip="Ingested log events normalized with WARN/WARNING log level."
          value={kpis?.warning_events ?? 0}
          format={(n) => `${Math.round(n)}`}
          deltaLabel="WARN level"
          more="Filter warnings"
          onMore={() => {
            setLevelFilter((prev) => (prev === "Warning" ? "all" : "Warning"));
            setSubView("logs");
          }}
        >
          <AlertTriangle className="h-5 w-5 opacity-70" />
        </KpiTile>

        <KpiTile
          i={3}
          tone="mint"
          label="Active debug sessions"
          tip="Authenticated operator session plus online monitored collector heartbeats."
          value={activeDebugSessions}
          format={(n) => `${Math.round(n)}`}
          deltaLabel={`${projects.length} registered app(s)`}
          more={(kpis?.collector_health ?? "idle").toUpperCase()}
          onMore={() => setSubView("collector")}
        >
          <KeyRound className="h-5 w-5 opacity-70" />
        </KpiTile>

        <KpiTile
          i={4}
          tone="sky"
          label="Error rate"
          tip="Observed events per hour across the selected window."
          value={kpis?.error_rate_per_hour ?? 0}
          format={(n) => `${n.toFixed(1)}/hr`}
          deltaLabel={`window: ${timeRange}`}
          more="View trends"
          onMore={() => setSubView("overview")}
        >
          <TrendingUp className="h-5 w-5 opacity-70" />
        </KpiTile>

        <KpiTile
          i={5}
          tone="mint"
          label="Investigation status"
          tip="Queued or running Groq + Hindsight investigations and resolved groups."
          value={kpis?.investigations_in_progress ?? 0}
          format={(n) => `${Math.round(n)} active`}
          deltaLabel={`${kpis?.resolved_errors ?? 0} resolved`}
          more="Open workspace"
          onMore={() => setSubView("investigation")}
        >
          <MiniRing
            share={
              (kpis?.resolved_errors ?? 0) /
              Math.max(1, (kpis?.unresolved_groups ?? 0) + (kpis?.resolved_errors ?? 0))
            }
            delay={0.15}
          />
        </KpiTile>
      </section>

      {subView === "overview" && (
        <div className="flex flex-col gap-4">
          {/* Interactive Test Case Processor */}
          <TestCaseRunner
            isProcessing={isProcessingTest}
            lastResult={lastProcessedTest}
            processError={testProcessError}
            onProcessTestCase={handleProcessTestCase}
            onOpenInvestigation={(gid) => handleSelectAndInspect(gid)}
            onOpenReport={(gid) => {
              setSelectedGroupId(gid);
              setIsReportOpen(true);
            }}
            onOpenMemoryCompare={(gid) => {
              setSelectedGroupId(gid);
              setSubView("memory");
            }}
          />

          {/* B–D + Pipeline Visual Analytics */}
          <DebugCharts
            analytics={analytics}
            isLoading={isLoadingData}
            activeSeverityFilter={severityFilter}
            activeLevelFilter={levelFilter}
            activeCategoryFilter={categoryFilter}
            onFilterSeverity={(sev) => {
              setPage(0);
              setSeverityFilter(sev);
            }}
            onFilterLevel={(lvl) => {
              setPage(0);
              setLevelFilter(lvl);
            }}
            onFilterCategory={(cat) => {
              setPage(0);
              setCategoryFilter(cat);
            }}
            onSelectGroup={handleSelectAndInspect}
          />

          {/* E. Debug Session & Collector Activity */}
          <DebugSessionActivity
            securityStatus={securityStatus}
            projects={projects}
            groups={groups}
            onSelectGroup={handleSelectAndInspect}
            onManageCollectors={() => setSubView("collector")}
          />

          {/* F & G. Investigation Intelligence & Hindsight Insights Summary */}
          <section
            aria-label="Investigation Intelligence & Hindsight Insights"
            className="grid grid-cols-1 gap-3.5 lg:grid-cols-2"
          >
            <article className="cb-pane flex min-w-0 flex-col gap-3 p-4">
              <header className="flex items-center justify-between gap-2">
                <h3 className="flex items-center gap-1.5 text-[13.5px] font-semibold">
                  <Brain className="h-4 w-4 text-[var(--cb-primary)]" aria-hidden="true" />
                  Investigation Intelligence
                </h3>
                {groupDetail?.group && (
                  <button
                    type="button"
                    onClick={() => handleSelectAndInspect(groupDetail.group.group_id)}
                    className="cb-btn cb-btn-sm !h-7 !px-3 !text-[11px]"
                  >
                    Open Full Workspace →
                  </button>
                )}
              </header>
              {!activeReport ? (
                <div className="flex min-h-[120px] items-center justify-center rounded-[14px] border border-dashed border-[var(--cb-line-2)] p-4 text-center text-xs text-[var(--cb-muted)]">
                  No Groq investigation report generated for the selected group yet. Submit a test case above or click Investigate on any log group.
                </div>
              ) : (
                <div className="flex flex-col gap-2.5 text-xs">
                  <div className="flex flex-wrap items-center gap-1.5 font-mono text-[10.5px]">
                    <span className="rounded-full bg-[var(--cb-primary-soft)] px-2.5 py-0.5 font-bold text-[var(--cb-primary-ink)]">
                      {activeReport.ai_status}
                    </span>
                    <span className="rounded-full bg-[var(--cb-well)] px-2.5 py-0.5">
                      {activeReport.model_used}
                    </span>
                    <span className="rounded-full bg-[var(--cb-well)] px-2.5 py-0.5">
                      {activeReport.hypotheses.length} hypotheses
                    </span>
                  </div>
                  <p className="font-semibold leading-snug">{activeReport.error_summary}</p>
                  {activeReport.hypotheses[0] && (
                    <div className="cb-well rounded-[12px] p-2.5">
                      <div className="flex items-center justify-between gap-2 font-mono text-[10.5px]">
                        <span className="font-bold">Top Finding: {activeReport.hypotheses[0].title}</span>
                        <span>{Math.round(activeReport.hypotheses[0].confidence * 100)}% conf</span>
                      </div>
                      <p className="cb-muted mt-1 line-clamp-2">{activeReport.hypotheses[0].explanation}</p>
                    </div>
                  )}
                  {activeReport.recommended_solution && (
                    <p className="text-[11.5px] text-[var(--cb-up)]">
                      <strong>Remediation:</strong> {activeReport.recommended_solution}
                    </p>
                  )}
                </div>
              )}
            </article>

            <article className="cb-pane flex min-w-0 flex-col gap-3 p-4">
              <header className="flex items-center justify-between gap-2">
                <h3 className="flex items-center gap-1.5 text-[13.5px] font-semibold">
                  <Database className="h-4 w-4 text-[var(--cb-sea)]" aria-hidden="true" />
                  Hindsight Memory Insights
                </h3>
                {groupDetail?.group && (
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedGroupId(groupDetail.group.group_id);
                      setSubView("memory");
                    }}
                    className="cb-btn cb-btn-sm !h-7 !px-3 !text-[11px]"
                  >
                    Compare & Citations →
                  </button>
                )}
              </header>
              {!activeReport || activeReport.citations.length === 0 ? (
                <div className="flex min-h-[120px] items-center justify-center rounded-[14px] border border-dashed border-[var(--cb-line-2)] p-4 text-center text-xs text-[var(--cb-muted)]">
                  No Hindsight historical memories retrieved for the active incident yet. Retrieved bank citations will appear here automatically.
                </div>
              ) : (
                <div className="flex flex-col gap-2 text-xs">
                  <div className="flex flex-wrap items-center gap-2 font-mono text-[10.5px]">
                    <span className="rounded-full bg-[var(--cb-well)] px-2.5 py-0.5 font-semibold">
                      {activeReport.citations.length} recalled memories
                    </span>
                    <span className="rounded-full bg-[var(--cb-up-soft)] px-2.5 py-0.5 font-semibold text-[var(--cb-up)]">
                      {activeReport.previously_successful_fixes.length} verified fix(es)
                    </span>
                    {activeReport.previously_harmful_interventions.length > 0 && (
                      <span className="rounded-full bg-[var(--cb-down-soft)] px-2.5 py-0.5 font-semibold text-[var(--cb-down)]">
                        {activeReport.previously_harmful_interventions.length} harmful warning(s)
                      </span>
                    )}
                  </div>
                  <ul className="space-y-1.5">
                    {activeReport.citations.slice(0, 3).map((c) => (
                      <li key={c.memory_id} className="cb-well rounded-[10px] p-2">
                        <div className="flex items-center justify-between font-mono text-[10px]">
                          <span className="font-bold">
                            {c.incident_id} · {c.bank_id}
                          </span>
                          <span className="uppercase">{c.outcome}</span>
                        </div>
                        <p className="cb-muted mt-0.5 line-clamp-2 text-[11px]">{c.summary}</p>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </article>
          </section>

          {/* Filtered Live Log Explorer */}
          <LogExplorer
            groups={groups}
            events={events}
            selectedGroupId={selectedGroupId}
            searchQuery={searchQuery}
            severityFilter={severityFilter}
            levelFilter={levelFilter}
            categoryFilter={categoryFilter}
            sinceFilter={sinceFilter}
            untilFilter={untilFilter}
            statusFilter={statusFilter}
            sortBy={sortBy}
            page={page}
            pageSize={pageSize}
            streamPaused={streamPaused}
            isLoading={isLoadingData}
            isInvestigatingGroupId={isInvestigatingId}
            onSearchChange={(q) => {
              setPage(0);
              setSearchQuery(q);
            }}
            onSeverityChange={(s) => {
              setPage(0);
              setSeverityFilter(s);
            }}
            onLevelChange={(l) => {
              setPage(0);
              setLevelFilter(l);
            }}
            onCategoryChange={(c) => {
              setPage(0);
              setCategoryFilter(c);
            }}
            onSinceChange={(v) => {
              setPage(0);
              setSinceFilter(v);
            }}
            onUntilChange={(v) => {
              setPage(0);
              setUntilFilter(v);
            }}
            onClearChartFilters={clearChartFilters}
            onStatusChange={(s) => {
              setPage(0);
              setStatusFilter(s);
            }}
            onSortChange={setSortBy}
            onPageChange={setPage}
            onTogglePause={() => setStreamPaused((p) => !p)}
            onSelectGroup={handleSelectAndInspect}
            onInvestigateGroup={(id) => void handleInvestigate(id, false)}
            onOpenCollector={() => setIsCollectorOpen(true)}
            onIngestSample={() => void handleIngestSample()}
          />
        </div>
      )}

      {subView === "logs" && (
        <LogExplorer
          groups={groups}
          events={events}
          selectedGroupId={selectedGroupId}
          searchQuery={searchQuery}
          severityFilter={severityFilter}
          levelFilter={levelFilter}
          categoryFilter={categoryFilter}
          sinceFilter={sinceFilter}
          untilFilter={untilFilter}
          statusFilter={statusFilter}
          sortBy={sortBy}
          page={page}
          pageSize={pageSize}
          streamPaused={streamPaused}
          isLoading={isLoadingData}
          isInvestigatingGroupId={isInvestigatingId}
          onSearchChange={(q) => {
            setPage(0);
            setSearchQuery(q);
          }}
          onSeverityChange={(s) => {
            setPage(0);
            setSeverityFilter(s);
          }}
          onLevelChange={(l) => {
            setPage(0);
            setLevelFilter(l);
          }}
          onCategoryChange={(c) => {
            setPage(0);
            setCategoryFilter(c);
          }}
          onSinceChange={(v) => {
            setPage(0);
            setSinceFilter(v);
          }}
          onUntilChange={(v) => {
            setPage(0);
            setUntilFilter(v);
          }}
          onClearChartFilters={clearChartFilters}
          onStatusChange={(s) => {
            setPage(0);
            setStatusFilter(s);
          }}
          onSortChange={setSortBy}
          onPageChange={setPage}
          onTogglePause={() => setStreamPaused((p) => !p)}
          onSelectGroup={handleSelectAndInspect}
          onInvestigateGroup={(id) => void handleInvestigate(id, false)}
          onOpenCollector={() => setIsCollectorOpen(true)}
          onIngestSample={() => void handleIngestSample()}
        />
      )}

      {subView === "investigation" && (
        <InvestigationPanel
          detail={groupDetail}
          isLoading={isLoadingDetail}
          isInvestigating={isInvestigatingId === selectedGroupId}
          isSubmittingOutcome={isSubmittingOutcome}
          outcomeMessage={outcomeMessage}
          onInvestigate={(id, force) => void handleInvestigate(id, force)}
          onOpenReport={() => setIsReportOpen(true)}
          onDeveloperAction={(id, payload) => void handleDeveloperAction(id, payload)}
          onRecordOutcome={(id, out, act, n, ver) => void handleRecordOutcome(id, out, act, n, ver)}
        />
      )}

      {subView === "memory" && (
        <DebugMemoryView
          detail={groupDetail}
          compareData={compareData}
          isComparing={isComparing}
          onRunCompare={(id) => void handleRunCompare(id)}
        />
      )}

      {subView === "collector" && (
        <section className="cb-pane flex flex-col gap-3.5 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="flex items-center gap-2 text-base font-semibold">
                <Server className="h-4 w-4 text-[var(--cb-primary)]" />
                Collector & External Application Health
              </h2>
              <p className="cb-muted text-xs">
                Registered read-only log sources, live heartbeats, last ingested events, and monitoring controls.
              </p>
            </div>
            <button type="button" onClick={() => setIsCollectorOpen(true)} className="cb-btn cb-btn-ink cb-btn-sm">
              + Register Application / Upload Log
            </button>
          </div>

          {projects.length === 0 ? (
            <div className="rounded-[16px] border border-dashed border-[var(--cb-line-2)] p-8 text-center text-xs text-[var(--cb-muted)]">
              No external applications or local projects registered yet. Click <strong>+ Register Application</strong> to monitor a scoped log file safely.
            </div>
          ) : (
            <div className="grid gap-3 md:grid-cols-2">
              {projects.map((p) => (
                <article
                  key={p.project_id}
                  className="rounded-[16px] bg-[var(--cb-glass-2)] p-4 shadow-[inset_0_0_0_1px_var(--cb-line)]"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="flex items-center gap-2">
                        <span
                          className={`h-2.5 w-2.5 rounded-full ${
                            p.monitoring_status === "online"
                              ? "bg-[var(--cb-up)]"
                              : p.monitoring_status === "paused"
                                ? "bg-[var(--cb-warn)]"
                                : "bg-[var(--cb-down)]"
                          }`}
                        />
                        <h3 className="text-sm font-bold">{p.name}</h3>
                        <span className="rounded-full bg-[var(--cb-well)] px-2 py-0.5 font-mono text-[10px] uppercase">
                          {p.language}
                        </span>
                      </div>
                      <p className="cb-faint mt-0.5 font-mono text-[11px]">
                        {p.project_id} · svc: {p.service} · env: {p.environment}
                      </p>
                    </div>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={async () => {
                          const updated = await debugApi.updateProject(p.project_id, {
                            monitoring_enabled: !(p.monitoring_enabled ?? true),
                          });
                          setProjects((prev) =>
                            prev.map((x) => (x.project_id === updated.project_id ? updated : x))
                          );
                        }}
                        className="cb-btn cb-btn-sm !h-7 !px-2.5 text-xs"
                      >
                        {p.monitoring_enabled ?? true ? (
                          <>
                            <PauseCircle className="h-3.5 w-3.5 text-[var(--cb-warn)]" /> Pause
                          </>
                        ) : (
                          <>
                            <PlayCircle className="h-3.5 w-3.5 text-[var(--cb-up)]" /> Resume
                          </>
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          await debugApi.deleteProject(p.project_id);
                          setProjects((prev) => prev.filter((x) => x.project_id !== p.project_id));
                          onToast(`Removed project ${p.name}`);
                        }}
                        className="cb-btn cb-btn-sm !h-7 !px-2"
                        title="Remove application"
                      >
                        <Trash2 className="h-3.5 w-3.5 text-[var(--cb-down)]" />
                      </button>
                    </div>
                  </div>
                  <dl className="mt-3 grid grid-cols-2 gap-2 font-mono text-[10.5px]">
                    <div className="cb-well rounded-[10px] p-2">
                      <dt className="cb-faint">STATUS</dt>
                      <dd className="font-bold uppercase">{p.monitoring_status ?? "registered"}</dd>
                    </div>
                    <div className="cb-well rounded-[10px] p-2">
                      <dt className="cb-faint">EVENTS INGESTED</dt>
                      <dd className="font-bold">{p.events_ingested_count ?? 0}</dd>
                    </div>
                    <div className="cb-well rounded-[10px] p-2">
                      <dt className="cb-faint">LAST COLLECTION</dt>
                      <dd className="truncate">{p.last_collected_at ?? "Not yet"}</dd>
                    </div>
                    <div className="cb-well rounded-[10px] p-2">
                      <dt className="cb-faint">LOG SOURCE</dt>
                      <dd className="truncate">{p.allowed_log_relpath}</dd>
                    </div>
                  </dl>
                  {p.last_error && (
                    <p className="mt-2 rounded-[10px] bg-[var(--cb-down-soft)] px-2.5 py-1.5 font-mono text-[10.5px] text-[var(--cb-down)]">
                      Collector error: {p.last_error}
                    </p>
                  )}
                </article>
              ))}
            </div>
          )}
        </section>
      )}

      <div className="cb-well flex flex-wrap items-center justify-between gap-2 rounded-[14px] px-4 py-2.5 text-[11px] text-[var(--cb-muted)]">
        <span className="inline-flex items-center gap-1.5">
          <Terminal className="h-3.5 w-3.5" />
          Read-only by default · Process wrapping disabled · Pattern-based redaction reduces risk but cannot guarantee 100% detection of custom secrets.
        </span>
        <span className="font-mono">
          Auth: {securityStatus?.auth_method ?? "cookie"} · Rate limit:{" "}
          {securityStatus?.rate_limit.requests ?? 60}/{securityStatus?.rate_limit.window_seconds ?? 60}s
        </span>
      </div>

      <DebugReportSheet
        open={isReportOpen}
        report={groupDetail?.latest_report ?? lastProcessedTest?.report ?? null}
        onClose={() => setIsReportOpen(false)}
      />

      <LocalCollectorModal
        open={isCollectorOpen}
        projects={projects}
        onClose={() => setIsCollectorOpen(false)}
        onProjectRegistered={(proj) => {
          setProjects((prev) => [proj, ...prev]);
          onToast(`Registered monitored app ${proj.name}`);
        }}
        onProjectUpdated={(proj) => {
          setProjects((prev) => prev.map((p) => (p.project_id === proj.project_id ? proj : p)));
          onToast(`Updated monitoring for ${proj.name}`);
        }}
        onProjectDeleted={(pid) => {
          setProjects((prev) => prev.filter((p) => p.project_id !== pid));
          onToast("Removed monitored application");
        }}
        onUploadComplete={(msg) => {
          onToast(msg);
          void loadWorkspaceData();
        }}
      />
    </div>
  );
}
