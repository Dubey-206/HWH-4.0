"use client";

import {
  AlertCircle,
  CheckCircle2,
  Database,
  ExternalLink,
  Layers,
  Sparkles,
} from "lucide-react";
import type { MemoryCitation } from "../lib/api";
import { InfoDot } from "@/components/ui/corbel-sales-dashboard";

interface MemoryPanelProps {
  citations: MemoryCitation[];
  service: string;
  banks: string[];
  lastOutcomeAt?: string | null;
}

function outcomeBadge(outcome: MemoryCitation["outcome"], justLearned: boolean) {
  if (outcome === "worsened") {
    return {
      label: justLearned ? "JUST LEARNED · WORSENED" : "WORSENED / BLOCKED",
      cls: "bg-[var(--cb-down-soft)] text-[var(--cb-down)]",
      Icon: AlertCircle,
    };
  }
  if (outcome === "worked") {
    return {
      label: justLearned ? "JUST LEARNED · WORKED" : "VERIFIED WORKED",
      cls: "bg-[var(--cb-up-soft)] text-[var(--cb-up)]",
      Icon: CheckCircle2,
    };
  }
  if (outcome === "mixed") {
    return {
      label: "EPISODE (FAIL + FIX)",
      cls: "bg-[var(--cb-warn-soft)] text-[var(--cb-warn)]",
      Icon: AlertCircle,
    };
  }
  return {
    label: "PLAYBOOK LESSON",
    cls: "bg-[var(--cb-sea-soft)] text-[var(--cb-sea)]",
    Icon: Sparkles,
  };
}

export function MemoryPanel({
  citations,
  service,
  banks,
  lastOutcomeAt,
}: MemoryPanelProps) {
  const learnedCount = citations.filter((c) => c.just_learned).length;

  return (
    <aside
      aria-label="Hindsight Memory Citations"
      className="cb-pane flex min-w-0 flex-col gap-3.5 p-4"
    >
      <div className="flex items-center justify-between gap-2 border-b border-[var(--cb-line)] pb-3">
        <div className="flex items-center gap-2">
          <span className="cb-well grid h-7 w-7 place-items-center rounded-full text-[var(--cb-primary)]">
            <Database className="h-3.5 w-3.5" aria-hidden="true" />
          </span>
          <h2 className="flex items-center gap-1.5 text-[14px] font-semibold tracking-[-0.01em]">
            4. Hindsight Citations
            <InfoDot text="Scored episodes and playbook facts retrieved in parallel via arecall()." />
          </h2>
        </div>
        <span className="rounded-full bg-[var(--cb-primary-soft)] px-2.5 py-0.5 font-mono text-[10.5px] font-bold text-[var(--cb-primary-ink)]">
          {citations.length} RECALLED
        </span>
      </div>

      {/* Dual Memory Bank Indicator */}
      <div className="cb-well flex flex-col gap-2 rounded-[16px] p-3">
        <div className="flex items-center justify-between text-[11.5px]">
          <span className="inline-flex items-center gap-1.5 font-semibold">
            <Layers className="h-3.5 w-3.5 text-[var(--cb-primary)]" aria-hidden="true" />
            Dual Memory Banks
          </span>
          {learnedCount > 0 && (
            <span className="rounded-full bg-[var(--cb-up-soft)] px-2 py-0.5 font-mono text-[10px] font-bold text-[var(--cb-up)]">
              +{learnedCount} LIVE RETAINED
            </span>
          )}
        </div>
        <div className="flex flex-wrap gap-1.5">
          <span className="rounded-full bg-[var(--cb-primary-soft)] px-2.5 py-0.5 font-mono text-[10.5px] font-semibold text-[var(--cb-primary-ink)]">
            service:{service}
          </span>
          <span className="rounded-full bg-[var(--cb-sea-soft)] px-2.5 py-0.5 font-mono text-[10.5px] font-semibold text-[var(--cb-sea)]">
            postmortem_playbook
          </span>
        </div>
        {lastOutcomeAt && (
          <p className="cb-faint font-mono text-[10.5px]">
            Last live retain(): {lastOutcomeAt}
          </p>
        )}
      </div>

      {/* Citations List */}
      {citations.length === 0 ? (
        <div className="flex flex-1 flex-col items-center justify-center gap-2 rounded-[16px] border border-dashed border-[var(--cb-line-2)] p-6 text-center">
          <p className="text-xs font-semibold">No citations recalled yet</p>
          <p className="cb-muted text-[11.5px] leading-relaxed">
            Run triage to query Hindsight banks{" "}
            <code className="font-mono font-semibold text-[var(--cb-primary-ink)]">
              service:{service}
            </code>{" "}
            and{" "}
            <code className="font-mono font-semibold text-[var(--cb-sea)]">
              postmortem_playbook
            </code>{" "}
            ({banks.length} configured banks).
          </p>
        </div>
      ) : (
        <ul className="sre-scroll flex max-h-[680px] flex-col gap-2 overflow-y-auto pr-1">
          {citations.map((cit) => {
            const badge = outcomeBadge(cit.outcome, cit.just_learned);
            const BadgeIcon = badge.Icon;
            const isPlaybook = cit.bank_id === "postmortem_playbook";
            return (
              <li
                key={`${cit.memory_id}-${cit.bank_id}`}
                className={`rounded-[16px] p-3 transition-colors ${
                  cit.just_learned
                    ? "bg-[var(--cb-glass-3)] shadow-[inset_0_0_0_1.5px_var(--cb-primary)]"
                    : "bg-[var(--cb-glass-2)] shadow-[inset_0_0_0_1px_var(--cb-line)]"
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-1.5">
                  <span
                    className={`rounded-full px-2 py-0.5 font-mono text-[10px] font-bold ${
                      isPlaybook
                        ? "bg-[var(--cb-sea-soft)] text-[var(--cb-sea)]"
                        : "bg-[var(--cb-primary-soft)] text-[var(--cb-primary-ink)]"
                    }`}
                  >
                    {cit.bank_id}
                  </span>
                  <span
                    className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 font-mono text-[10px] font-bold ${badge.cls}`}
                  >
                    <BadgeIcon className="h-3 w-3" aria-hidden="true" />
                    {badge.label}
                  </span>
                </div>

                <div className="cb-faint mt-1.5 flex items-center justify-between font-mono text-[10.5px]">
                  <span className="font-semibold text-[var(--cb-text)]">
                    {cit.incident_id}
                  </span>
                  <span>
                    {cit.date}
                    {typeof cit.score === "number"
                      ? ` · score ${cit.score.toFixed(2)}`
                      : ""}
                  </span>
                </div>

                <p className="mt-1.5 text-[11.5px] leading-relaxed">
                  {cit.summary}
                </p>

                {cit.source_url && (
                  <div className="mt-2 flex items-center justify-between gap-2 border-t border-[var(--cb-line)] pt-2">
                    <span className="rounded-full bg-[var(--cb-warn-soft)] px-2 py-0.5 font-mono text-[9.5px] font-bold text-[var(--cb-warn)]">
                      REAL-WORLD SOURCE
                      {cit.source_org ? ` · ${cit.source_org.toUpperCase()}` : ""}
                    </span>
                    <a
                      href={cit.source_url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 font-mono text-[10.5px] font-semibold text-[var(--cb-primary-ink)] hover:underline"
                    >
                      Verify Postmortem
                      <ExternalLink className="h-3 w-3" aria-hidden="true" />
                    </a>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </aside>
  );
}
