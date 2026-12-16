"use client";

import { useState } from "react";
import {
  AlertTriangle,
  BookOpen,
  ChevronDown,
  ChevronUp,
  DollarSign,
  ExternalLink,
  Globe,
  Play,
  RefreshCw,
  Terminal,
  UploadCloud,
  Users,
} from "lucide-react";
import type {
  BusinessImpact,
  DemoAlert,
  LiveFeedIncident,
  LiveFeedResponse,
  RunbookDocument,
} from "../lib/api";

interface AlertInputProps {
  alerts: DemoAlert[];
  liveFeed: LiveFeedResponse | null;
  availableServices: string[];
  selectedAlertId: string | null;
  selectedLiveFeedId: string | null;
  service: string;
  logText: string;
  runbook: RunbookDocument | null;
  businessImpact: BusinessImpact | null;
  isAnalyzing: boolean;
  isRefreshingFeed: boolean;
  isSyncingFeed: boolean;
  feedSyncMessage: string | null;
  onSelectPreset: (alert: DemoAlert) => void;
  onSelectLiveIncident: (incident: LiveFeedIncident) => void;
  onRefreshLiveFeed: () => void;
  onSyncLiveFeed: () => void;
  onServiceChange: (service: string) => void;
  onLogChange: (value: string) => void;
  onAnalyze: () => void;
}

export function AlertInput({
  alerts,
  liveFeed,
  availableServices,
  selectedAlertId,
  selectedLiveFeedId,
  service,
  logText,
  runbook,
  businessImpact,
  isAnalyzing,
  isRefreshingFeed,
  isSyncingFeed,
  feedSyncMessage,
  onSelectPreset,
  onSelectLiveIncident,
  onRefreshLiveFeed,
  onSyncLiveFeed,
  onServiceChange,
  onLogChange,
  onAnalyze,
}: AlertInputProps) {
  const [sourceTab, setSourceTab] = useState<"live_feed" | "presets">("live_feed");
  const [showRunbook, setShowRunbook] = useState(false);

  const liveIncidents = liveFeed?.incidents ?? [];
  const hasFinancialImpact =
    businessImpact && businessImpact.revenue_at_risk_per_min > 0;

  return (
    <section
      aria-label="Incident Input & Static Runbook"
      className="flex min-w-0 flex-col gap-3 rounded-xl border border-slate-800 bg-[#0e1520] p-3.5"
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Terminal className="h-4 w-4 text-sky-400" aria-hidden="true" />
          <h2 className="text-xs font-semibold tracking-wider text-slate-200 uppercase">
            1. Live Incident Feed
          </h2>
        </div>
        <span className="rounded border border-slate-700 bg-slate-900 px-2 py-0.5 font-mono text-[11px] text-slate-300">
          READ-ONLY
        </span>
      </div>

      {/* Source Tabs: Live Public Statuspage Feeds vs Checkout Runbook Presets */}
      <div
        role="tablist"
        aria-label="Incident dataset source"
        className="grid grid-cols-2 gap-1 rounded-lg border border-slate-800 bg-slate-950 p-1"
      >
        <button
          type="button"
          role="tab"
          aria-selected={sourceTab === "live_feed"}
          onClick={() => setSourceTab("live_feed")}
          className={`inline-flex min-h-[34px] items-center justify-center gap-1.5 rounded-md px-2 py-1 text-[11px] font-semibold transition-colors ${
            sourceTab === "live_feed"
              ? "bg-sky-500/20 text-sky-200 border border-sky-500/50"
              : "text-slate-400 hover:text-slate-200"
          }`}
        >
          <Globe className="h-3.5 w-3.5" aria-hidden="true" />
          Real-World ({liveIncidents.length})
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={sourceTab === "presets"}
          onClick={() => setSourceTab("presets")}
          className={`inline-flex min-h-[34px] items-center justify-center gap-1.5 rounded-md px-2 py-1 text-[11px] font-semibold transition-colors ${
            sourceTab === "presets"
              ? "bg-amber-500/20 text-amber-200 border border-amber-500/50"
              : "text-slate-400 hover:text-slate-200"
          }`}
        >
          <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
          Drift Presets ({alerts.length})
        </button>
      </div>

      {sourceTab === "live_feed" ? (
        <div className="flex flex-col gap-2">
          <div className="flex flex-wrap items-center justify-between gap-1.5">
            <span className="font-mono text-[10.5px] text-slate-400">
              {liveFeed?.source === "live_api"
                ? "LIVE: GitHub · Cloudflare · Supabase · Vercel"
                : "SNAPSHOT: Real Statuspage Feed"}
            </span>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={onRefreshLiveFeed}
                disabled={isRefreshingFeed}
                title="Refresh public Statuspage feeds"
                className="inline-flex min-h-[28px] items-center gap-1 rounded border border-slate-700 bg-slate-900 px-2 py-1 font-mono text-[10px] text-slate-200 hover:bg-slate-800 disabled:opacity-50"
              >
                <RefreshCw
                  className={`h-3 w-3 ${isRefreshingFeed ? "animate-spin" : ""}`}
                  aria-hidden="true"
                />
                Fetch
              </button>
              <button
                type="button"
                onClick={onSyncLiveFeed}
                disabled={isSyncingFeed || liveIncidents.length === 0}
                className="inline-flex min-h-[28px] items-center gap-1 rounded border border-cyan-600/70 bg-cyan-950/60 px-2 py-1 font-mono text-[10px] font-semibold text-cyan-200 hover:bg-cyan-900/60 disabled:opacity-50"
              >
                <UploadCloud className="h-3 w-3" aria-hidden="true" />
                {isSyncingFeed ? "Syncing..." : "Sync → Hindsight"}
              </button>
            </div>
          </div>

          {feedSyncMessage && (
            <div className="rounded border border-cyan-700/70 bg-cyan-950/40 px-2.5 py-1.5 text-[11px] text-cyan-100">
              {feedSyncMessage}
            </div>
          )}

          <div className="sre-scroll flex max-h-[235px] flex-col gap-1.5 overflow-y-auto pr-1">
            {liveIncidents.length === 0 ? (
              <div className="rounded-lg border border-dashed border-slate-800 p-3 text-center text-[11px] text-slate-400">
                No external feed items loaded yet. Click Fetch above.
              </div>
            ) : (
              liveIncidents.map((inc) => {
                const isSelected = selectedLiveFeedId === inc.id;
                const isActive = inc.status !== "resolved";
                return (
                  <div
                    key={inc.id}
                    className={`rounded-lg border p-2 transition-colors ${
                      isSelected
                        ? "border-sky-500/80 bg-sky-950/40"
                        : "border-slate-800 bg-slate-900/70 hover:border-slate-700"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1.5">
                      <div className="flex items-center gap-1.5">
                        <span className="rounded border border-slate-700 bg-slate-950 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-sky-300">
                          {inc.provider}
                        </span>
                        <span
                          className={`rounded border px-1.5 py-0.5 font-mono text-[9.5px] font-bold uppercase ${
                            isActive
                              ? "border-red-600/80 bg-red-950/80 text-red-200"
                              : "border-emerald-700/70 bg-emerald-950/70 text-emerald-200"
                          }`}
                        >
                          {inc.status}
                        </span>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <span className="font-mono text-[10px] text-slate-400">
                          {inc.created_at.slice(0, 10)}
                        </span>
                        {inc.shortlink && (
                          <a
                            href={inc.shortlink}
                            target="_blank"
                            rel="noopener noreferrer"
                            aria-label={`Open ${inc.provider} status incident`}
                            className="text-slate-400 hover:text-sky-300"
                          >
                            <ExternalLink className="h-3 w-3" aria-hidden="true" />
                          </a>
                        )}
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => onSelectLiveIncident(inc)}
                      className="mt-1 flex w-full flex-col items-start text-left"
                    >
                      <span className="text-xs font-medium leading-snug text-slate-100">
                        {inc.title}
                      </span>
                      <span className="mt-0.5 line-clamp-2 text-[10.5px] leading-tight text-slate-400">
                        {inc.timeline_summary}
                      </span>
                    </button>
                  </div>
                );
              })
            )}
          </div>
        </div>
      ) : (
        <div className="flex flex-col gap-1.5">
          <span className="text-[11px] font-medium text-slate-400">
            RUNBOOK-CHK-04 Outage Scenarios
          </span>
          <div className="grid grid-cols-1 gap-2">
            {alerts.map((alert) => {
              const isSelected = selectedAlertId === alert.id;
              return (
                <button
                  key={alert.id}
                  type="button"
                  onClick={() => onSelectPreset(alert)}
                  aria-pressed={isSelected}
                  className={`flex min-h-[44px] flex-col items-start gap-1 rounded-lg border px-3 py-2 text-left transition-colors ${
                    isSelected
                      ? "border-sky-500/80 bg-sky-950/40 text-slate-100"
                      : "border-slate-800 bg-slate-900/70 text-slate-300 hover:border-slate-700 hover:bg-slate-900"
                  }`}
                >
                  <div className="flex w-full items-center justify-between gap-2">
                    <span className="font-mono text-xs font-semibold text-sky-300">
                      {alert.id}
                    </span>
                    <span className="inline-flex items-center gap-1 rounded border border-red-800/70 bg-red-950/80 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-red-300">
                      <AlertTriangle className="h-3 w-3" aria-hidden="true" />
                      {alert.severity}
                    </span>
                  </div>
                  <span className="text-xs font-medium leading-snug text-slate-100">
                    {alert.title}
                  </span>
                  <span className="text-[11px] leading-tight text-slate-400">
                    {alert.summary}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Business / Infrastructure Impact Banner */}
      {businessImpact && (
        <div className="rounded-lg border border-amber-500/40 bg-amber-950/25 p-2.5">
          <div className="mb-1 flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold tracking-wide text-amber-300 uppercase">
              <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
              {hasFinancialImpact ? "Business Impact" : "External Incident Scope"}
            </span>
            <span className="rounded border border-amber-700/60 bg-amber-950/60 px-1.5 py-0.5 font-mono text-[10px] text-amber-200">
              {businessImpact.sla_tier}
            </span>
          </div>
          {hasFinancialImpact && (
            <div className="mb-1.5 grid grid-cols-2 gap-2">
              <div className="rounded bg-slate-950/60 px-2 py-1.5">
                <div className="flex items-center gap-1 text-[10px] text-slate-400">
                  <DollarSign className="h-3 w-3 text-amber-400" aria-hidden="true" />
                  Revenue at Risk
                </div>
                <div className="font-mono text-sm font-bold text-amber-200">
                  ${businessImpact.revenue_at_risk_per_min.toLocaleString()}/min
                </div>
              </div>
              <div className="rounded bg-slate-950/60 px-2 py-1.5">
                <div className="flex items-center gap-1 text-[10px] text-slate-400">
                  <Users className="h-3 w-3 text-amber-400" aria-hidden="true" />
                  Impacted Users
                </div>
                <div className="font-mono text-sm font-bold text-slate-100">
                  {businessImpact.affected_customers_per_min.toLocaleString()}/min
                </div>
              </div>
            </div>
          )}
          <p className="text-[11px] text-amber-100/80">
            <span className="font-semibold text-amber-200">Blast Radius:</span>{" "}
            {businessImpact.blast_radius}
          </p>
        </div>
      )}

      {/* Service + Log Input */}
      <div className="flex flex-col gap-2">
        <div className="flex items-center justify-between gap-2">
          <label
            htmlFor="service-select"
            className="text-[11px] font-medium text-slate-300"
          >
            Target Service Bank
          </label>
          <select
            id="service-select"
            value={service}
            onChange={(e) => onServiceChange(e.target.value)}
            className="rounded-md border border-slate-700 bg-slate-950 px-2.5 py-1 font-mono text-xs text-sky-300"
          >
            {(availableServices.includes(service)
              ? availableServices
              : [service, ...availableServices]
            ).map((svc) => (
              <option key={svc} value={svc}>
                service:{svc}
              </option>
            ))}
          </select>
        </div>

        <label
          htmlFor="incident-log"
          className="text-[11px] font-medium text-slate-300"
        >
          Production Error Log / Statuspage Timeline
        </label>
        <textarea
          id="incident-log"
          rows={7}
          spellCheck={false}
          value={logText}
          onChange={(e) => onLogChange(e.target.value)}
          placeholder="Paste error log, Kubernetes event, or select a real-world Statuspage incident above..."
          className="sre-scroll w-full resize-y rounded-lg border border-slate-700 bg-[#070b11] p-2.5 font-mono text-[11.5px] leading-relaxed text-slate-200 placeholder:text-slate-500"
        />

        <button
          type="button"
          onClick={onAnalyze}
          disabled={isAnalyzing || logText.trim().length < 10}
          className="inline-flex min-h-[42px] w-full items-center justify-center gap-2 rounded-lg bg-sky-500 px-3.5 py-2 text-xs font-semibold text-slate-950 transition-colors hover:bg-sky-400 disabled:cursor-not-allowed disabled:bg-slate-700 disabled:text-slate-400"
        >
          <Play className="h-3.5 w-3.5 fill-current" aria-hidden="true" />
          {isAnalyzing
            ? "Running Parallel Triage..."
            : "Analyze: Stateless vs. Hindsight"}
        </button>
      </div>

      {/* Static Runbook Reference */}
      {runbook && (
        <div className="rounded-lg border border-slate-800 bg-slate-950/60">
          <button
            type="button"
            onClick={() => setShowRunbook((v) => !v)}
            aria-expanded={showRunbook}
            className="flex min-h-[38px] w-full items-center justify-between gap-2 px-3 py-2 text-left text-xs font-medium text-slate-300 hover:bg-slate-900/70"
          >
            <span className="inline-flex items-center gap-1.5">
              <BookOpen className="h-3.5 w-3.5 text-amber-400" aria-hidden="true" />
              <span>{runbook.runbook_id}</span>
              <span className="rounded border border-amber-800/60 bg-amber-950/80 px-1.5 py-0.5 font-mono text-[10px] text-amber-300">
                STALE {runbook.last_updated}
              </span>
            </span>
            {showRunbook ? (
              <ChevronUp className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
            ) : (
              <ChevronDown className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
            )}
          </button>
          {showRunbook && (
            <pre className="sre-scroll max-h-52 overflow-auto border-t border-slate-800 p-2.5 font-mono text-[11px] leading-relaxed whitespace-pre-wrap text-slate-300">
              {runbook.content}
            </pre>
          )}
        </div>
      )}
    </section>
  );
}
