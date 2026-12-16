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
import { InfoDot, Segmented } from "@/components/ui/corbel-sales-dashboard";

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
      aria-label="Incident Ingestion and Static Runbook"
      className="cb-pane flex min-w-0 flex-col gap-3.5 p-4"
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="cb-well grid h-7 w-7 place-items-center rounded-full text-[var(--cb-primary)]">
            <Terminal className="h-3.5 w-3.5" aria-hidden="true" />
          </span>
          <h2 className="flex items-center gap-1.5 text-[14px] font-semibold tracking-[-0.01em]">
            1. Incident Ingestion
            <InfoDot text="Select a real-world Statuspage incident, a RUNBOOK-CHK-04 preset, or paste any production stack trace." />
          </h2>
        </div>
        <span className="rounded-full bg-[var(--cb-well)] px-2.5 py-0.5 font-mono text-[10.5px] font-semibold text-[var(--cb-muted)]">
          READ-ONLY
        </span>
      </div>

      {/* Source Tabs via Corbel Segmented */}
      <Segmented<"live_feed" | "presets">
        tabs
        small
        label="Incident dataset source"
        value={sourceTab}
        onChange={setSourceTab}
        items={[
          { id: "live_feed", label: "Real-World Feed" },
          { id: "presets", label: "Drift Presets" },
        ]}
        counts={{
          live_feed: liveIncidents.length,
          presets: alerts.length,
        }}
      />

      {sourceTab === "live_feed" ? (
        <div className="flex flex-col gap-2">
          <div className="flex flex-wrap items-center justify-between gap-1.5">
            <span className="cb-faint inline-flex items-center gap-1 font-mono text-[10.5px]">
              <Globe className="h-3 w-3" aria-hidden="true" />
              {liveFeed?.source === "live_api"
                ? "LIVE: GitHub · Cloudflare · Supabase · Vercel"
                : "SNAPSHOT: Public Statuspage Feed"}
            </span>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={onRefreshLiveFeed}
                disabled={isRefreshingFeed}
                title="Refresh public Statuspage feeds"
                className="cb-btn cb-btn-sm !h-7 !px-2.5 font-mono !text-[10.5px]"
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
                className="cb-btn cb-btn-sm !h-7 !px-2.5 font-mono !text-[10.5px] !bg-[var(--cb-primary-soft)] !text-[var(--cb-primary-ink)]"
              >
                <UploadCloud className="h-3 w-3" aria-hidden="true" />
                {isSyncingFeed ? "Syncing..." : "Sync → Hindsight"}
              </button>
            </div>
          </div>

          {feedSyncMessage && (
            <div className="rounded-[14px] bg-[var(--cb-primary-soft)] px-3 py-2 text-[11.5px] font-medium text-[var(--cb-primary-ink)]">
              {feedSyncMessage}
            </div>
          )}

          <div className="sre-scroll flex max-h-[225px] flex-col gap-1.5 overflow-y-auto pr-1">
            {liveIncidents.length === 0 ? (
              <div className="rounded-[16px] border border-dashed border-[var(--cb-line-2)] p-4 text-center text-[11.5px] text-[var(--cb-muted)]">
                No external feed items loaded yet. Click Fetch above.
              </div>
            ) : (
              liveIncidents.map((inc) => {
                const isSelected = selectedLiveFeedId === inc.id;
                const isActive = inc.status !== "resolved";
                return (
                  <div
                    key={inc.id}
                    className={`rounded-[15px] p-2.5 transition-colors ${
                      isSelected
                        ? "bg-[var(--cb-glass-3)] shadow-[inset_0_0_0_1.5px_var(--cb-primary)]"
                        : "bg-[var(--cb-glass-2)] shadow-[inset_0_0_0_1px_var(--cb-line)] hover:bg-[var(--cb-glass-3)]"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1.5">
                      <div className="flex items-center gap-1.5">
                        <span className="rounded-full bg-[var(--cb-well)] px-2 py-0.5 font-mono text-[10px] font-semibold text-[var(--cb-primary-ink)]">
                          {inc.provider}
                        </span>
                        <span
                          className={`rounded-full px-2 py-0.5 font-mono text-[9.5px] font-bold uppercase ${
                            isActive
                              ? "bg-[var(--cb-down-soft)] text-[var(--cb-down)]"
                              : "bg-[var(--cb-up-soft)] text-[var(--cb-up)]"
                          }`}
                        >
                          {inc.status}
                        </span>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <span className="cb-faint font-mono text-[10px]">
                          {inc.created_at.slice(0, 10)}
                        </span>
                        {inc.shortlink && (
                          <a
                            href={inc.shortlink}
                            target="_blank"
                            rel="noopener noreferrer"
                            aria-label={`Open ${inc.provider} status incident`}
                            className="cb-muted hover:text-[var(--cb-primary-ink)]"
                          >
                            <ExternalLink className="h-3 w-3" aria-hidden="true" />
                          </a>
                        )}
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => onSelectLiveIncident(inc)}
                      className="mt-1.5 flex w-full flex-col items-start text-left"
                    >
                      <span className="text-[12.5px] font-semibold leading-snug">
                        {inc.title}
                      </span>
                      <span className="cb-muted mt-0.5 line-clamp-2 text-[11px] leading-tight">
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
        <div className="flex flex-col gap-2">
          <span className="cb-faint text-[11.5px] font-semibold">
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
                  className={`flex min-h-[44px] flex-col items-start gap-1 rounded-[16px] px-3 py-2.5 text-left transition-colors ${
                    isSelected
                      ? "bg-[var(--cb-glass-3)] shadow-[inset_0_0_0_1.5px_var(--cb-primary)]"
                      : "bg-[var(--cb-glass-2)] shadow-[inset_0_0_0_1px_var(--cb-line)] hover:bg-[var(--cb-glass-3)]"
                  }`}
                >
                  <div className="flex w-full items-center justify-between gap-2">
                    <span className="font-mono text-xs font-bold text-[var(--cb-primary-ink)]">
                      {alert.id}
                    </span>
                    <span className="inline-flex items-center gap-1 rounded-full bg-[var(--cb-down-soft)] px-2 py-0.5 font-mono text-[10px] font-bold text-[var(--cb-down)]">
                      <AlertTriangle className="h-3 w-3" aria-hidden="true" />
                      {alert.severity}
                    </span>
                  </div>
                  <span className="text-[12.5px] font-semibold leading-snug">
                    {alert.title}
                  </span>
                  <span className="cb-muted text-[11px] leading-tight">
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
        <div className="rounded-[16px] bg-[var(--cb-warn-soft)] p-3 shadow-[inset_0_0_0_1px_var(--cb-line)]">
          <div className="mb-1.5 flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-[11px] font-bold tracking-wide text-[var(--cb-warn)] uppercase">
              <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
              {hasFinancialImpact ? "Blast & Business Impact" : "External Incident Scope"}
            </span>
            <span className="rounded-full bg-[var(--cb-glass-3)] px-2 py-0.5 font-mono text-[10px] font-semibold">
              {businessImpact.sla_tier}
            </span>
          </div>
          {hasFinancialImpact && (
            <div className="mb-2 grid grid-cols-2 gap-2">
              <div className="rounded-[12px] bg-[var(--cb-glass-2)] px-2.5 py-1.5">
                <div className="cb-faint flex items-center gap-1 text-[10px] font-semibold">
                  <DollarSign className="h-3 w-3 text-[var(--cb-warn)]" aria-hidden="true" />
                  Revenue at Risk
                </div>
                <div className="font-mono text-sm font-bold text-[var(--cb-warn)]">
                  ${businessImpact.revenue_at_risk_per_min.toLocaleString()}/min
                </div>
              </div>
              <div className="rounded-[12px] bg-[var(--cb-glass-2)] px-2.5 py-1.5">
                <div className="cb-faint flex items-center gap-1 text-[10px] font-semibold">
                  <Users className="h-3 w-3 text-[var(--cb-warn)]" aria-hidden="true" />
                  Impacted Users
                </div>
                <div className="font-mono text-sm font-bold">
                  {businessImpact.affected_customers_per_min.toLocaleString()}/min
                </div>
              </div>
            </div>
          )}
          <p className="text-[11.5px] leading-snug">
            <span className="font-semibold">Blast Radius:</span>{" "}
            <span className="cb-muted">{businessImpact.blast_radius}</span>
          </p>
        </div>
      )}

      {/* Service + Log Input */}
      <div className="flex flex-col gap-2">
        <div className="flex items-center justify-between gap-2">
          <label htmlFor="service-select" className="cb-muted text-[12px] font-semibold">
            Target Service Bank
          </label>
          <select
            id="service-select"
            value={service}
            onChange={(e) => onServiceChange(e.target.value)}
            className="cb-input !h-8 !w-auto !rounded-full !px-3 font-mono text-xs font-semibold text-[var(--cb-primary-ink)]"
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

        <label htmlFor="incident-log" className="cb-muted text-[12px] font-semibold">
          Production Error Log / Statuspage Timeline
        </label>
        <textarea
          id="incident-log"
          rows={6}
          spellCheck={false}
          value={logText}
          onChange={(e) => onLogChange(e.target.value)}
          placeholder="Paste error log, Kubernetes event, or select a real-world Statuspage incident above..."
          className="sre-scroll w-full resize-y rounded-[16px] bg-[var(--cb-glass-2)] p-3 font-mono text-[11.5px] leading-relaxed shadow-[inset_0_0_0_1px_var(--cb-line-2)] placeholder:text-[var(--cb-faint)] focus:outline-none focus:shadow-[inset_0_0_0_1.5px_var(--cb-text)]"
        />

        <button
          type="button"
          onClick={onAnalyze}
          disabled={isAnalyzing || logText.trim().length < 10}
          className="cb-btn cb-btn-ink w-full"
        >
          <Play className="h-3.5 w-3.5 fill-current" aria-hidden="true" />
          {isAnalyzing
            ? "Running Parallel Triage..."
            : "Analyze: Stateless vs. Hindsight"}
        </button>
      </div>

      {/* Static Runbook Reference */}
      {runbook && (
        <div className="rounded-[16px] bg-[var(--cb-glass-2)] shadow-[inset_0_0_0_1px_var(--cb-line)]">
          <button
            type="button"
            onClick={() => setShowRunbook((v) => !v)}
            aria-expanded={showRunbook}
            className="flex min-h-[40px] w-full items-center justify-between gap-2 rounded-[16px] px-3 py-2 text-left text-xs font-semibold transition-colors hover:bg-[var(--cb-glass-3)]"
          >
            <span className="inline-flex items-center gap-1.5">
              <BookOpen className="h-3.5 w-3.5 text-[var(--cb-warn)]" aria-hidden="true" />
              <span>{runbook.runbook_id}</span>
              <span className="rounded-full bg-[var(--cb-warn-soft)] px-2 py-0.5 font-mono text-[10px] font-bold text-[var(--cb-warn)]">
                STALE {runbook.last_updated}
              </span>
            </span>
            {showRunbook ? (
              <ChevronUp className="cb-muted h-3.5 w-3.5" aria-hidden="true" />
            ) : (
              <ChevronDown className="cb-muted h-3.5 w-3.5" aria-hidden="true" />
            )}
          </button>
          {showRunbook && (
            <pre className="sre-scroll max-h-52 overflow-auto border-t border-[var(--cb-line)] p-3 font-mono text-[11px] leading-relaxed whitespace-pre-wrap text-[var(--cb-muted)]">
              {runbook.content}
            </pre>
          )}
        </div>
      )}
    </section>
  );
}
