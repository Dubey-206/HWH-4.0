"use client";

import { useCallback, useEffect, useState } from "react";
import {
  Activity,
  FileDiff,
  Radio,
  Shield,
  Wifi,
  WifiOff,
} from "lucide-react";
import {
  api,
  type BusinessImpact,
  type CompareResponse,
  type DemoAlert,
  type DemoMode,
  type DemoStatusResponse,
  type LiveFeedIncident,
  type LiveFeedResponse,
  type MemoryCitation,
  type OutcomeResponse,
  type RunbookDocument,
  type RunbookDriftResponse,
} from "./lib/api";
import { AlertInput } from "./components/AlertInput";
import { CompareView } from "./components/CompareView";
import { MemoryPanel } from "./components/MemoryPanel";
import { OutcomeBar } from "./components/OutcomeBar";
import { DriftModal } from "./components/DriftModal";

export default function DashboardPage() {
  const [alerts, setAlerts] = useState<DemoAlert[]>([]);
  const [liveFeed, setLiveFeed] = useState<LiveFeedResponse | null>(null);
  const [runbook, setRunbook] = useState<RunbookDocument | null>(null);
  const [status, setStatus] = useState<DemoStatusResponse | null>(null);

  const [selectedAlertId, setSelectedAlertId] = useState<string | null>(null);
  const [selectedLiveFeedId, setSelectedLiveFeedId] = useState<string | null>(null);
  const [service, setService] = useState<string>("cloudflare-edge");
  const [logText, setLogText] = useState<string>("");
  const [businessImpact, setBusinessImpact] = useState<BusinessImpact | null>(
    null
  );

  const [compareResult, setCompareResult] = useState<CompareResponse | null>(
    null
  );
  const [citations, setCitations] = useState<MemoryCitation[]>([]);
  const [lastOutcome, setLastOutcome] = useState<OutcomeResponse | null>(null);

  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [isRecordingOutcome, setIsRecordingOutcome] = useState(false);
  const [isSwitchingMode, setIsSwitchingMode] = useState(false);
  const [isRefreshingFeed, setIsRefreshingFeed] = useState(false);
  const [isSyncingFeed, setIsSyncingFeed] = useState(false);
  const [feedSyncMessage, setFeedSyncMessage] = useState<string | null>(null);
  const [compareError, setCompareError] = useState<string | null>(null);
  const [announcement, setAnnouncement] = useState<string>("");

  const [isDriftOpen, setIsDriftOpen] = useState(false);
  const [isDriftLoading, setIsDriftLoading] = useState(false);
  const [driftData, setDriftData] = useState<RunbookDriftResponse | null>(null);
  const [driftError, setDriftError] = useState<string | null>(null);

  const refreshStatus = useCallback(async () => {
    try {
      const nextStatus = await api.getStatus();
      setStatus(nextStatus);
    } catch {
      // Initial load error handled below
    }
  }, []);

  const loadLiveFeed = useCallback(async () => {
    setIsRefreshingFeed(true);
    try {
      const feed = await api.getLiveFeed("all", 12);
      setLiveFeed(feed);
      return feed;
    } catch {
      return null;
    } finally {
      setIsRefreshingFeed(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    async function bootstrap() {
      try {
        const [loadedAlerts, loadedRunbook, loadedStatus, loadedFeed] =
          await Promise.all([
            api.getAlerts(),
            api.getRunbook(),
            api.getStatus(),
            api.getLiveFeed("all", 12),
          ]);
        if (!active) return;

        setAlerts(loadedAlerts);
        setRunbook(loadedRunbook);
        setStatus(loadedStatus);
        setLiveFeed(loadedFeed);

        if (loadedFeed.incidents.length > 0) {
          const firstLive = loadedFeed.incidents[0];
          setSelectedLiveFeedId(firstLive.id);
          setSelectedAlertId(null);
          setService(firstLive.service);
          setLogText(firstLive.log_text);
          setBusinessImpact({
            revenue_at_risk_per_min: 0,
            affected_customers_per_min: 0,
            sla_tier: `${firstLive.provider} Statuspage (${firstLive.status.toUpperCase()})`,
            blast_radius: `${firstLive.service} — ${firstLive.title}`,
          });
        } else if (loadedAlerts.length > 0) {
          const first = loadedAlerts[0];
          setSelectedAlertId(first.id);
          setService(first.service);
          setLogText(first.log_text);
          setBusinessImpact(first.business_impact);
        }
      } catch (err) {
        if (!active) return;
        setCompareError(
          err instanceof Error
            ? `Failed to connect to RunbookDrift API: ${err.message}`
            : "Failed to connect to RunbookDrift API."
        );
      }
    }
    bootstrap();
    return () => {
      active = false;
    };
  }, []);

  const handleSelectPreset = (alert: DemoAlert) => {
    setSelectedAlertId(alert.id);
    setSelectedLiveFeedId(null);
    setService(alert.service);
    setLogText(alert.log_text);
    setBusinessImpact(alert.business_impact);
    setCompareError(null);
    setAnnouncement(`Loaded preset alert ${alert.id}: ${alert.title}`);
  };

  const handleSelectLiveIncident = (inc: LiveFeedIncident) => {
    setSelectedLiveFeedId(inc.id);
    setSelectedAlertId(null);
    setService(inc.service);
    setLogText(inc.log_text);
    setBusinessImpact({
      revenue_at_risk_per_min: 0,
      affected_customers_per_min: 0,
      sla_tier: `${inc.provider} Statuspage (${inc.status.toUpperCase()})`,
      blast_radius: `${inc.service} — ${inc.title}`,
    });
    setCompareError(null);
    setAnnouncement(`Loaded live ${inc.provider} incident: ${inc.title}`);
  };

  const handleRefreshLiveFeed = async () => {
    const feed = await loadLiveFeed();
    if (feed) {
      setAnnouncement(
        `Refreshed ${feed.incidents.length} real-world incidents (${feed.source}).`
      );
    }
  };

  const handleSyncLiveFeed = async () => {
    if (!liveFeed || liveFeed.incidents.length === 0) return;
    setIsSyncingFeed(true);
    setFeedSyncMessage(null);
    try {
      const resolved = liveFeed.incidents
        .filter((i) => i.status === "resolved")
        .slice(0, 4);
      const batch = resolved.length > 0 ? resolved : liveFeed.incidents.slice(0, 3);
      const res = await api.ingestLiveFeed(batch);
      setFeedSyncMessage(res.message);
      setCitations((prev) => [...res.new_citations, ...prev].slice(0, 12));
      setAnnouncement(res.message);
      await refreshStatus();
    } catch (err) {
      setFeedSyncMessage(
        err instanceof Error ? err.message : "Failed to sync feed to Hindsight."
      );
    } finally {
      setIsSyncingFeed(false);
    }
  };

  const handleLogChange = (value: string) => {
    setLogText(value);
    const matched = alerts.find((a) => a.log_text.trim() === value.trim());
    if (matched) {
      setSelectedAlertId(matched.id);
      setSelectedLiveFeedId(null);
      setBusinessImpact(matched.business_impact);
    } else {
      setSelectedAlertId(null);
    }
  };

  const handleAnalyze = async () => {
    setIsAnalyzing(true);
    setCompareError(null);
    setLastOutcome(null);
    try {
      const res = await api.compareIncident({
        service,
        alert_id: selectedAlertId ?? undefined,
        runbook_id: runbook?.runbook_id ?? "RUNBOOK-CHK-04",
        log_text: logText,
      });
      setCompareResult(res);
      setCitations(res.memory_citations);
      setBusinessImpact(res.business_impact);
      setService(res.service);
      setAnnouncement(
        `Parallel triage completed for ${res.service}. Hindsight blocked ${res.hindsight.blocked_actions.length} actions and cited ${res.memory_citations.length} memories.`
      );
      await refreshStatus();
    } catch (err) {
      setCompareError(
        err instanceof Error ? err.message : "Failed to run parallel triage."
      );
    } finally {
      setIsAnalyzing(false);
    }
  };

  const handleRecordOutcome = async (
    outcome: "worked" | "worsened",
    actionTaken: string,
    notes: string
  ) => {
    setIsRecordingOutcome(true);
    try {
      const res = await api.recordOutcome({
        run_id: compareResult?.run_id ?? null,
        alert_id: selectedAlertId ?? selectedLiveFeedId ?? null,
        service,
        action_taken: actionTaken,
        outcome,
        resolution_minutes: outcome === "worked" ? 3 : null,
        notes: notes.trim() || null,
      });
      setLastOutcome(res);
      setCitations(res.memory_citations);
      setAnnouncement(res.message);
      await refreshStatus();
    } catch (err) {
      setCompareError(
        err instanceof Error ? err.message : "Failed to retain incident outcome."
      );
    } finally {
      setIsRecordingOutcome(false);
    }
  };

  const handleToggleMode = async (nextMode: DemoMode) => {
    setIsSwitchingMode(true);
    try {
      const updated = await api.setMode(nextMode);
      setStatus(updated);
      setCompareError(null);
      await loadLiveFeed();
      setAnnouncement(`Switched demo mode to ${nextMode.toUpperCase()}.`);
    } catch (err) {
      setCompareError(
        err instanceof Error ? err.message : "Failed to switch mode."
      );
    } finally {
      setIsSwitchingMode(false);
    }
  };

  const handleOpenDrift = async () => {
    setIsDriftOpen(true);
    setIsDriftLoading(true);
    setDriftError(null);
    try {
      const res = await api.detectDrift(
        "checkout-api",
        runbook?.runbook_id ?? "RUNBOOK-CHK-04"
      );
      setDriftData(res);
      setAnnouncement(
        `Runbook drift analysis complete: score ${res.drift_score} out of 100.`
      );
    } catch (err) {
      setDriftError(
        err instanceof Error ? err.message : "Failed to analyze runbook drift."
      );
    } finally {
      setIsDriftLoading(false);
    }
  };

  const activeMode = status?.mode ?? "cached";
  const availableServices = (status?.banks ?? [])
    .filter((b) => b.startsWith("service:"))
    .map((b) => b.slice("service:".length));
  const defaultOutcomeAction =
    compareResult?.hindsight.verified_fix.commands[0] ??
    `Apply verified mitigation on ${service}`;

  return (
    <div className="flex min-h-dvh flex-col bg-[#080c12] text-slate-100">
      <div className="sr-only" aria-live="polite" aria-atomic="true">
        {announcement}
      </div>

      {/* Top SRE Command Bar */}
      <header className="border-b border-slate-800/90 bg-[#0b1019]/95 px-4 py-2.5 backdrop-blur">
        <div className="mx-auto flex max-w-[1720px] flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg border border-sky-500/50 bg-sky-950/60 text-sky-300">
              <Shield className="h-5 w-5" aria-hidden="true" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-sm font-bold tracking-tight text-slate-100 sm:text-base">
                  RunbookDrift
                </h1>
                <span className="rounded border border-sky-700/60 bg-sky-950/70 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-sky-300">
                  HINDSIGHT MEMORY SRE
                </span>
              </div>
              <p className="text-[11px] text-slate-400">
                Real-world Statuspage outages + documented postmortems · Negative
                learning + Live retain() + Runbook Drift Diff
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {/* Hindsight Status Pill */}
            <div className="flex items-center gap-2 rounded-lg border border-slate-800 bg-slate-950 px-2.5 py-1.5 font-mono text-[11px]">
              <Activity
                className={`h-3.5 w-3.5 ${
                  activeMode === "live" && status?.hindsight_configured
                    ? "text-emerald-400"
                    : "text-cyan-400"
                }`}
                aria-hidden="true"
              />
              <span className="text-slate-300">
                {activeMode === "live"
                  ? status?.hindsight_configured
                    ? "Hindsight Cloud LIVE"
                    : "LIVE (Keys Missing)"
                  : "Demo Snapshot READY"}
              </span>
              {status && (
                <span className="rounded bg-slate-900 px-1.5 py-0.5 text-[10px] text-slate-400">
                  {status.total_runs} runs · {status.live_retains_count} learns
                </span>
              )}
            </div>

            {/* LIVE / CACHED Toggle */}
            <div
              role="group"
              aria-label="Runtime execution mode"
              className="flex items-center rounded-lg border border-slate-700 bg-slate-950 p-0.5"
            >
              <button
                type="button"
                disabled={isSwitchingMode}
                onClick={() => handleToggleMode("cached")}
                aria-pressed={activeMode === "cached"}
                className={`inline-flex min-h-[30px] items-center gap-1 rounded-md px-2.5 font-mono text-[11px] font-semibold transition-colors ${
                  activeMode === "cached"
                    ? "bg-cyan-500 text-slate-950"
                    : "text-slate-300 hover:text-white"
                }`}
              >
                <WifiOff className="h-3 w-3" aria-hidden="true" />
                CACHED
              </button>
              <button
                type="button"
                disabled={isSwitchingMode}
                onClick={() => handleToggleMode("live")}
                aria-pressed={activeMode === "live"}
                className={`inline-flex min-h-[30px] items-center gap-1 rounded-md px-2.5 font-mono text-[11px] font-semibold transition-colors ${
                  activeMode === "live"
                    ? "bg-emerald-500 text-slate-950"
                    : "text-slate-300 hover:text-white"
                }`}
              >
                <Wifi className="h-3 w-3" aria-hidden="true" />
                LIVE
              </button>
            </div>

            {/* Runbook Drift Modal Trigger */}
            <button
              type="button"
              onClick={handleOpenDrift}
              className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-red-500/70 bg-red-950/50 px-3 py-1.5 text-xs font-semibold text-red-100 transition-colors hover:bg-red-900/60"
            >
              <FileDiff className="h-4 w-4 text-red-400" aria-hidden="true" />
              Detect Runbook Drift
              <Radio className="h-3 w-3 text-red-400" aria-hidden="true" />
            </button>
          </div>
        </div>
      </header>

      {/* Single-Screen 3-Column Operator Dashboard */}
      <main className="mx-auto grid w-full max-w-[1720px] flex-1 grid-cols-1 gap-3.5 p-3.5 lg:grid-cols-[minmax(300px,350px)_minmax(0,1fr)_minmax(290px,350px)]">
        <div className="min-w-0">
          <AlertInput
            alerts={alerts}
            liveFeed={liveFeed}
            availableServices={availableServices}
            selectedAlertId={selectedAlertId}
            selectedLiveFeedId={selectedLiveFeedId}
            service={service}
            logText={logText}
            runbook={runbook}
            businessImpact={businessImpact}
            isAnalyzing={isAnalyzing}
            isRefreshingFeed={isRefreshingFeed}
            isSyncingFeed={isSyncingFeed}
            feedSyncMessage={feedSyncMessage}
            onSelectPreset={handleSelectPreset}
            onSelectLiveIncident={handleSelectLiveIncident}
            onRefreshLiveFeed={handleRefreshLiveFeed}
            onSyncLiveFeed={handleSyncLiveFeed}
            onServiceChange={setService}
            onLogChange={handleLogChange}
            onAnalyze={handleAnalyze}
          />
        </div>

        <div className="flex min-w-0 flex-col gap-3.5">
          <CompareView
            result={compareResult}
            isAnalyzing={isAnalyzing}
            errorMessage={compareError}
          />
          <OutcomeBar
            service={service}
            defaultAction={defaultOutcomeAction}
            disabled={isAnalyzing}
            isSubmitting={isRecordingOutcome}
            lastOutcome={lastOutcome}
            onRecordOutcome={handleRecordOutcome}
          />
        </div>

        <div className="min-w-0">
          <MemoryPanel
            citations={citations}
            service={service}
            banks={status?.banks ?? []}
            lastOutcomeAt={status?.last_outcome_at}
          />
        </div>
      </main>

      <DriftModal
        isOpen={isDriftOpen}
        isLoading={isDriftLoading}
        drift={driftData}
        errorMessage={driftError}
        onClose={() => setIsDriftOpen(false)}
      />
    </div>
  );
}
