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
      cls: "border-red-700/80 bg-red-950/80 text-red-200",
      Icon: AlertCircle,
    };
  }
  if (outcome === "worked") {
    return {
      label: justLearned ? "JUST LEARNED · WORKED" : "VERIFIED WORKED",
      cls: "border-emerald-700/80 bg-emerald-950/80 text-emerald-200",
      Icon: CheckCircle2,
    };
  }
  if (outcome === "mixed") {
    return {
      label: "EPISODE (FAIL + FIX)",
      cls: "border-amber-700/80 bg-amber-950/80 text-amber-200",
      Icon: AlertCircle,
    };
  }
  return {
    label: "PLAYBOOK LESSON",
    cls: "border-violet-700/80 bg-violet-950/80 text-violet-200",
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
      className="flex min-w-0 flex-col gap-3 rounded-xl border border-slate-800 bg-[#0e1520] p-3.5"
    >
      <div className="flex items-center justify-between gap-2 border-b border-slate-800 pb-2.5">
        <div className="flex items-center gap-2">
          <Database className="h-4 w-4 text-sky-400" aria-hidden="true" />
          <h2 className="text-xs font-semibold tracking-wider text-slate-200 uppercase">
            Hindsight Citations
          </h2>
        </div>
        <span className="rounded border border-sky-700/70 bg-sky-950/70 px-2 py-0.5 font-mono text-[10.5px] font-semibold text-sky-300">
          {citations.length} RECALLED
        </span>
      </div>

      {/* Dual Memory Bank Indicator */}
      <div className="flex flex-col gap-1.5 rounded-lg border border-slate-800 bg-slate-950/70 p-2.5">
        <div className="flex items-center justify-between text-[11px] text-slate-400">
          <span className="inline-flex items-center gap-1 font-medium text-slate-300">
            <Layers className="h-3.5 w-3.5 text-sky-400" aria-hidden="true" />
            Active Memory Banks
          </span>
          {learnedCount > 0 && (
            <span className="rounded bg-cyan-500/20 px-1.5 py-0.5 font-mono text-[10px] font-bold text-cyan-300 border border-cyan-500/50">
              +{learnedCount} LIVE RETAINED
            </span>
          )}
        </div>
        <div className="flex flex-wrap gap-1.5">
          <span className="rounded border border-sky-700/60 bg-sky-950/60 px-2 py-0.5 font-mono text-[10.5px] text-sky-200">
            service:{service}
          </span>
          <span className="rounded border border-violet-700/60 bg-violet-950/60 px-2 py-0.5 font-mono text-[10.5px] text-violet-200">
            postmortem_playbook
          </span>
        </div>
        {lastOutcomeAt && (
          <p className="font-mono text-[10px] text-slate-400">
            Last live retain(): {lastOutcomeAt}
          </p>
        )}
      </div>

      {/* Citations List */}
      {citations.length === 0 ? (
        <div className="flex flex-1 flex-col items-center justify-center gap-2 rounded-lg border border-dashed border-slate-800 bg-slate-950/40 p-5 text-center">
          <p className="text-xs font-medium text-slate-300">
            No citations recalled yet
          </p>
          <p className="text-[11px] leading-relaxed text-slate-400">
            Run triage to query Hindsight banks{" "}
            <code className="text-sky-300">service:{service}</code> and{" "}
            <code className="text-violet-300">postmortem_playbook</code> (total{" "}
            {banks.length} configured banks).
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
                className={`rounded-lg border p-2.5 transition-colors ${
                  cit.just_learned
                    ? "border-cyan-400/80 bg-cyan-950/30 shadow-[0_0_16px_rgba(34,211,238,0.14)]"
                    : "border-slate-800 bg-slate-900/70"
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-1.5">
                  <span
                    className={`rounded border px-1.5 py-0.5 font-mono text-[10px] font-semibold ${
                      isPlaybook
                        ? "border-violet-700/70 bg-violet-950/70 text-violet-200"
                        : "border-sky-700/70 bg-sky-950/70 text-sky-200"
                    }`}
                  >
                    {cit.bank_id}
                  </span>
                  <span
                    className={`inline-flex items-center gap-1 rounded border px-1.5 py-0.5 font-mono text-[10px] font-semibold ${badge.cls}`}
                  >
                    <BadgeIcon className="h-3 w-3" aria-hidden="true" />
                    {badge.label}
                  </span>
                </div>

                <div className="mt-1.5 flex items-center justify-between font-mono text-[10.5px] text-slate-400">
                  <span className="font-semibold text-slate-200">
                    {cit.incident_id}
                  </span>
                  <span>
                    {cit.date}
                    {typeof cit.score === "number"
                      ? ` · score ${cit.score.toFixed(2)}`
                      : ""}
                  </span>
                </div>

                <p className="mt-1.5 text-[11.5px] leading-relaxed text-slate-200">
                  {cit.summary}
                </p>

                {cit.source_url && (
                  <div className="mt-2 flex items-center justify-between gap-2 border-t border-slate-800/80 pt-1.5">
                    <span className="rounded border border-amber-600/60 bg-amber-950/50 px-1.5 py-0.5 font-mono text-[9.5px] font-semibold text-amber-200">
                      REAL-WORLD SOURCE{cit.source_org ? ` · ${cit.source_org.toUpperCase()}` : ""}
                    </span>
                    <a
                      href={cit.source_url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 font-mono text-[10.5px] text-sky-300 hover:text-sky-200 hover:underline"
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
