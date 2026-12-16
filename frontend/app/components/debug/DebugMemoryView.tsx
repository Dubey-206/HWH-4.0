"use client";

import { useState } from "react";
import { Brain, CheckCircle2, Database, GitCompare, ShieldAlert, Sparkles } from "lucide-react";
import type { DebugCompareResponse, DebugGroupDetail } from "../../lib/debugApi";
import { MemoryPanel } from "../MemoryPanel";

interface DebugMemoryViewProps {
  detail: DebugGroupDetail | null;
  compareData: DebugCompareResponse | null;
  isComparing: boolean;
  onRunCompare: (groupId: string) => void;
}

export function DebugMemoryView({
  detail,
  compareData,
  isComparing,
  onRunCompare,
}: DebugMemoryViewProps) {
  const [bankFilter, setBankFilter] = useState<string>("all");

  if (!detail) {
    return (
      <section className="cb-pane flex min-h-[360px] flex-col items-center justify-center gap-3 p-8 text-center">
        <span className="cb-well grid h-12 w-12 place-items-center rounded-full text-[var(--cb-primary)]">
          <Database className="h-6 w-6" />
        </span>
        <h2 className="text-base font-semibold">Memory Intelligence Visualization</h2>
        <p className="cb-muted max-w-md text-xs">
          Select any error group from Overview or Log Explorer to inspect Hindsight memory provenance, retention timeline, and Stateless vs Hindsight-informed comparison.
        </p>
      </section>
    );
  }

  const { group, timeline, latest_report: report } = detail;
  const allCitations = compareData?.citations ?? report?.citations ?? [];
  const filteredCitations =
    bankFilter === "all"
      ? allCitations
      : allCitations.filter((c) => c.bank_id === bankFilter);
  const retentionEvents = timeline.filter(
    (t) => t.stage === "outcome_verified" || t.stage === "memory_retained" || t.stage === "memory_recalled"
  );

  return (
    <div className="flex flex-col gap-4">
      <div className="cb-pane flex flex-wrap items-center justify-between gap-3 p-4">
        <div>
          <h2 className="flex items-center gap-2 text-base font-semibold">
            <Brain className="h-5 w-5 text-[var(--cb-primary)]" />
            Hindsight Memory Intelligence — {group.service} ({group.error_type})
          </h2>
          <p className="cb-muted mt-0.5 text-xs">
            Compare Stateless Groq reasoning against Hindsight-grounded investigation using real retrieved operational memories from <code className="font-mono">service:{group.service}</code> and <code className="font-mono">postmortem_playbook</code>.
          </p>
        </div>

        <button
          type="button"
          disabled={isComparing}
          onClick={() => onRunCompare(group.group_id)}
          className="cb-btn cb-btn-ink cb-btn-sm !h-9"
        >
          <GitCompare className="h-4 w-4" />
          {isComparing ? "Running Comparison..." : "Run Stateless vs Hindsight Compare"}
        </button>
      </div>

      {/* Stateless vs Hindsight-Informed Side-by-Side Comparison */}
      {compareData ? (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <section className="cb-pane flex flex-col gap-3 p-4">
            <div className="flex items-center justify-between border-b border-[var(--cb-line)] pb-2.5">
              <span className="text-xs font-bold uppercase tracking-wider text-[var(--cb-warn)]">
                Stateless AI — No Historical Memory
              </span>
              <span className="cb-faint font-mono text-[10.5px]">
                {compareData.stateless.model_used} · {compareData.stateless.latency_ms}ms
              </span>
            </div>
            <p className="text-xs font-semibold">{compareData.stateless.top_hypothesis}</p>
            <p className="cb-muted text-xs leading-relaxed">{compareData.stateless.diagnosis}</p>
            {compareData.stateless.ai_note && (
              <div className="rounded-[10px] bg-[var(--cb-warn-soft)] p-2.5 text-[11px] text-[var(--cb-warn)]">
                {compareData.stateless.ai_note}
              </div>
            )}
            <ul className="space-y-1 text-xs">
              {compareData.stateless.recommended_actions.map((act, i) => (
                <li key={i} className="cb-well rounded-[10px] px-2.5 py-1.5 font-mono text-[11px]">
                  {act}
                </li>
              ))}
            </ul>
          </section>

          <section className="cb-pane flex flex-col gap-3 p-4 shadow-[inset_0_0_0_1.5px_var(--cb-primary)]">
            <div className="flex items-center justify-between border-b border-[var(--cb-line)] pb-2.5">
              <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-[var(--cb-up)]">
                <Sparkles className="h-3.5 w-3.5" />
                Hindsight-Enhanced AI — Memory Enabled
              </span>
              <span className="cb-faint font-mono text-[10.5px]">
                {compareData.hindsight.model_used} · {compareData.hindsight.latency_ms}ms
              </span>
            </div>
            <p className="text-xs font-semibold">{compareData.hindsight.top_hypothesis}</p>
            <p className="cb-muted text-xs leading-relaxed">{compareData.hindsight.diagnosis}</p>
            {compareData.hindsight.warnings.length > 0 && (
              <div className="rounded-[12px] bg-[var(--cb-down-soft)] p-2.5 text-xs text-[var(--cb-down)]">
                <div className="mb-1 flex items-center gap-1 font-bold">
                  <ShieldAlert className="h-3.5 w-3.5" />
                  Historical Harmful Warnings Recalled
                </div>
                <ul className="list-disc pl-4 text-[11px]">
                  {compareData.hindsight.warnings.map((w, i) => (
                    <li key={i}>{w}</li>
                  ))}
                </ul>
              </div>
            )}
            <ul className="space-y-1 text-xs">
              {compareData.hindsight.recommended_actions.map((act, i) => (
                <li key={i} className="cb-well rounded-[10px] px-2.5 py-1.5 font-mono text-[11px]">
                  {act}
                </li>
              ))}
            </ul>
          </section>
        </div>
      ) : (
        <div className="cb-well rounded-[16px] border border-dashed border-[var(--cb-line-2)] p-5 text-center text-xs text-[var(--cb-muted)]">
          Click <strong>Run Stateless vs Hindsight Compare</strong> above to execute real side-by-side comparison for {group.group_id} using current backend telemetry and retrieved Hindsight memories.
        </div>
      )}

      {/* Bank Filter + Provenance Citations + Retention History */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1.4fr)_minmax(280px,0.8fr)]">
        <div className="flex flex-col gap-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold uppercase tracking-wider">
              Retrieved Memory Evidence ({filteredCitations.length})
            </span>
            <select
              aria-label="Filter memory bank"
              value={bankFilter}
              onChange={(e) => setBankFilter(e.target.value)}
              className="cb-input !h-8 !w-auto !rounded-full !px-3 font-mono text-xs"
            >
              <option value="all">All banks</option>
              <option value={`service:${group.service}`}>service:{group.service}</option>
              <option value="postmortem_playbook">postmortem_playbook</option>
            </select>
          </div>
          <MemoryPanel
            citations={filteredCitations}
            service={group.service}
            banks={[`service:${group.service}`, "postmortem_playbook"]}
            lastOutcomeAt={group.resolved_at}
          />
        </div>

        <section className="cb-pane flex flex-col gap-3 p-4">
          <h3 className="flex items-center gap-1.5 text-sm font-semibold">
            <CheckCircle2 className="h-4 w-4 text-[var(--cb-up)]" />
            Recall & Retention Audit History
          </h3>
          {retentionEvents.length === 0 ? (
            <p className="cb-muted text-xs">
              No Hindsight recall or retention transitions logged for this group yet.
            </p>
          ) : (
            <ul className="space-y-2">
              {retentionEvents.map((ev, i) => (
                <li key={i} className="cb-well rounded-[12px] p-2.5 text-xs">
                  <div className="flex justify-between font-mono text-[10px]">
                    <span className="font-bold uppercase text-[var(--cb-primary-ink)]">{ev.stage}</span>
                    <span className="cb-faint">{ev.created_at}</span>
                  </div>
                  <p className="mt-1 text-[11px] text-[var(--cb-muted)]">{ev.detail}</p>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}
