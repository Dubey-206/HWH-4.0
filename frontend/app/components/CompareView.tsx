"use client";

import { useState } from "react";
import {
  AlertOctagon,
  Bot,
  Brain,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import type { CompareResponse } from "../lib/api";

interface CompareViewProps {
  result: CompareResponse | null;
  isAnalyzing: boolean;
  errorMessage: string | null;
}

export function CompareView({
  result,
  isAnalyzing,
  errorMessage,
}: CompareViewProps) {
  const [copiedCmd, setCopiedCmd] = useState<string | null>(null);

  const handleCopy = async (cmd: string) => {
    try {
      await navigator.clipboard.writeText(cmd);
      setCopiedCmd(cmd);
      setTimeout(() => setCopiedCmd(null), 1800);
    } catch {
      // Clipboard API unavailable in non-secure context
    }
  };

  if (errorMessage) {
    return (
      <div
        role="alert"
        className="flex flex-col gap-2 rounded-xl border border-red-700/70 bg-red-950/40 p-4 text-sm text-red-100"
      >
        <div className="flex items-center gap-2 font-semibold text-red-300">
          <AlertOctagon className="h-4 w-4" aria-hidden="true" />
          Triage Request Failed
        </div>
        <p className="font-mono text-xs text-red-200">{errorMessage}</p>
      </div>
    );
  }

  if (isAnalyzing) {
    return (
      <div className="grid min-w-0 grid-cols-1 gap-3 xl:grid-cols-2">
        {[
          "Stateless LLM (No Memory)",
          "Hindsight Agent (Recalling Service + Playbook)",
        ].map((title, idx) => (
          <div
            key={title}
            className="flex min-h-[380px] flex-col gap-3 rounded-xl border border-slate-800 bg-[#0e1520] p-4"
          >
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-300">
                {title}
              </span>
              <span className="animate-pulse rounded bg-sky-950 px-2 py-0.5 font-mono text-[10px] text-sky-300">
                {idx === 0 ? "INFERRING..." : "RECALL + TRIAGE..."}
              </span>
            </div>
            <div className="h-4 w-3/4 animate-pulse rounded bg-slate-800" />
            <div className="h-24 animate-pulse rounded-lg bg-slate-900" />
            <div className="h-32 animate-pulse rounded-lg bg-slate-900" />
          </div>
        ))}
      </div>
    );
  }

  if (!result) {
    return (
      <div className="flex min-h-[420px] flex-col items-center justify-center gap-3 rounded-xl border border-dashed border-slate-700 bg-[#0b111b] p-8 text-center">
        <Brain className="h-10 w-10 text-sky-400" aria-hidden="true" />
        <h2 className="text-base font-semibold text-slate-100">
          Parallel Triage Ready: Stateless LLM vs. Hindsight Memory
        </h2>
        <p className="max-w-lg text-xs leading-relaxed text-slate-400">
          Select a preset outage on the left or paste a production stack trace,
          then click{" "}
          <span className="font-semibold text-sky-300">
            Analyze: Stateless vs. Hindsight
          </span>{" "}
          to compare generic runbook advice against Hindsight-blocked negative
          learnings and verified fixes.
        </p>
      </div>
    );
  }

  const { stateless, hindsight } = result;
  const blockedLower = hindsight.blocked_actions.map((b) =>
    b.command_or_action.toLowerCase()
  );

  return (
    <div className="grid min-w-0 grid-cols-1 gap-3 xl:grid-cols-2">
      {/* LEFT: STATELESS AI */}
      <article
        aria-label="Stateless LLM Analysis"
        className="flex min-w-0 flex-col gap-3 rounded-xl border border-amber-500/35 bg-[#10151f] p-3.5"
      >
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-2.5">
          <div className="flex items-center gap-2">
            <Bot className="h-4 w-4 text-amber-400" aria-hidden="true" />
            <h2 className="text-xs font-semibold tracking-wider text-amber-200 uppercase">
              Stateless AI (No Memory)
            </h2>
          </div>
          <div className="flex items-center gap-1.5">
            <span className="rounded border border-amber-700/60 bg-amber-950/60 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-amber-300">
              AMNESIA MODE
            </span>
            <span className="inline-flex items-center gap-1 rounded border border-slate-700 bg-slate-900 px-1.5 py-0.5 font-mono text-[10px] text-slate-300">
              <Clock className="h-3 w-3" aria-hidden="true" />
              {stateless.latency_ms}ms
            </span>
          </div>
        </div>

        <div className="flex items-center justify-between gap-2 text-[11px] text-slate-400">
          <span className="font-mono text-slate-300">{stateless.model_used}</span>
          <span>
            Confidence:{" "}
            <strong className="font-mono text-amber-300">
              {Math.round(stateless.confidence * 100)}%
            </strong>
          </span>
        </div>

        <div className="rounded-lg border border-slate-800 bg-slate-950/70 p-2.5">
          <h3 className="mb-1 text-[11px] font-semibold tracking-wide text-slate-400 uppercase">
            Diagnosis
          </h3>
          <p className="text-xs leading-relaxed text-slate-200">
            {stateless.diagnosis}
          </p>
        </div>

        <div className="flex flex-col gap-1.5">
          <h3 className="text-[11px] font-semibold tracking-wide text-amber-300 uppercase">
            Blindly Recommended Actions
          </h3>
          <ul className="flex flex-col gap-2">
            {stateless.recommended_actions.map((action, idx) => {
              const lower = action.toLowerCase();
              const collides = blockedLower.some(
                (b) =>
                  b.includes("rollout restart") && lower.includes("rollout restart")
                  || b.includes("flushdb") && lower.includes("flushdb")
                  || b.includes("replicas=18") && lower.includes("replicas=18")
                  || b.includes("db_pool_max=100") && lower.includes("db_pool_max=100")
              );
              return (
                <li
                  key={`${idx}-${action.slice(0, 24)}`}
                  className={`rounded-lg border p-2.5 font-mono text-[11.5px] leading-snug ${
                    collides
                      ? "border-red-500/60 bg-red-950/30 text-red-100"
                      : "border-slate-800 bg-slate-900/70 text-slate-200"
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <span className="break-all">
                      {idx + 1}. {action}
                    </span>
                    {collides && (
                      <span className="shrink-0 rounded border border-red-600/80 bg-red-950 px-1.5 py-0.5 text-[9.5px] font-bold text-red-300">
                        OUTAGE RISK
                      </span>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        </div>

        <div className="mt-auto rounded-lg border border-slate-800/80 bg-slate-950/50 p-2.5 text-[11px] leading-relaxed text-slate-400">
          <strong className="text-slate-300">Why it said this:</strong>{" "}
          {stateless.reasoning}
        </div>
      </article>

      {/* CENTER/RIGHT: HINDSIGHT MEMORY-POWERED AGENT */}
      <article
        aria-label="Hindsight Memory-Grounded Analysis"
        className="flex min-w-0 flex-col gap-3 rounded-xl border border-sky-500/40 bg-[#0d1624] p-3.5"
      >
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-2.5">
          <div className="flex items-center gap-2">
            <Brain className="h-4 w-4 text-sky-400" aria-hidden="true" />
            <h2 className="text-xs font-semibold tracking-wider text-sky-200 uppercase">
              Hindsight Guardrail Agent
            </h2>
          </div>
          <div className="flex items-center gap-1.5">
            <span className="inline-flex items-center gap-1 rounded border border-sky-600/60 bg-sky-950/70 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-sky-300">
              <Sparkles className="h-3 w-3" aria-hidden="true" />
              {result.memory_citations.length} MEMORIES
            </span>
            <span className="inline-flex items-center gap-1 rounded border border-slate-700 bg-slate-900 px-1.5 py-0.5 font-mono text-[10px] text-slate-300">
              <Clock className="h-3 w-3" aria-hidden="true" />
              {hindsight.latency_ms}ms
            </span>
          </div>
        </div>

        <p className="text-xs leading-relaxed text-slate-200">
          {hindsight.diagnosis}
        </p>

        {/* RED BLOCKED ACTIONS (NEGATIVE LEARNING) */}
        <section
          aria-label="Blocked Dangerous Actions"
          className="rounded-xl border-2 border-red-500/80 bg-red-950/35 p-3 shadow-[0_0_24px_rgba(239,68,68,0.14)]"
        >
          <div className="mb-2 flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 text-xs font-bold tracking-wide text-red-200 uppercase">
              <ShieldAlert className="h-4 w-4 text-red-400" aria-hidden="true" />
              Blocked Actions (Negative Learning)
            </div>
            <span className="rounded bg-red-600 px-1.5 py-0.5 font-mono text-[10px] font-bold text-white">
              {hindsight.blocked_actions.length} BLOCKED
            </span>
          </div>

          <ul className="flex flex-col gap-2">
            {hindsight.blocked_actions.map((item, idx) => (
              <li
                key={`${item.past_incident_id}-${idx}`}
                className="rounded-lg border border-red-800/80 bg-[#190b10]/90 p-2.5"
              >
                <div className="flex flex-wrap items-center justify-between gap-1.5">
                  <code className="break-all font-mono text-[11.5px] font-semibold text-red-200 line-through decoration-red-400/80">
                    {item.command_or_action}
                  </code>
                  <span className="shrink-0 rounded border border-red-700/80 bg-red-950 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-red-300">
                    {item.past_incident_id} · {item.past_date}
                  </span>
                </div>
                <p className="mt-1 text-[11.5px] leading-snug text-red-100/90">
                  {item.reason}
                </p>
                <p className="mt-1 text-[11px] font-medium text-red-300">
                  Past Damage: {item.impact_summary}
                </p>
              </li>
            ))}
          </ul>
        </section>

        {/* EMERALD VERIFIED SAFE FIX */}
        <section
          aria-label="Verified Safe Fix"
          className="rounded-xl border border-emerald-500/60 bg-emerald-950/25 p-3"
        >
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 text-xs font-bold tracking-wide text-emerald-200 uppercase">
              <ShieldCheck className="h-4 w-4 text-emerald-400" aria-hidden="true" />
              Verified Safe Fix
            </div>
            <div className="flex items-center gap-1.5">
              <span className="rounded border border-emerald-700/80 bg-emerald-950 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-emerald-300">
                EST. {hindsight.verified_fix.expected_recovery_minutes} MIN
              </span>
              <span className="rounded border border-emerald-700/80 bg-emerald-950 px-1.5 py-0.5 font-mono text-[10px] text-emerald-200">
                {hindsight.verified_fix.past_incident_id} ·{" "}
                {Math.round(hindsight.verified_fix.confidence * 100)}%
              </span>
            </div>
          </div>

          <h3 className="text-xs font-semibold text-emerald-100">
            {hindsight.verified_fix.title}
          </h3>
          <p className="mt-1 text-[11.5px] leading-relaxed text-emerald-100/85">
            {hindsight.verified_fix.why_safe}
          </p>

          <ol className="mt-2 list-decimal space-y-1 pl-4 text-[11.5px] text-slate-200">
            {hindsight.verified_fix.steps.map((step, i) => (
              <li key={i}>{step}</li>
            ))}
          </ol>

          <div className="mt-2.5 flex flex-col gap-1.5">
            {hindsight.verified_fix.commands.map((cmd, i) => {
              const isCopied = copiedCmd === cmd;
              return (
                <div
                  key={i}
                  className="flex items-start justify-between gap-2 rounded-lg border border-emerald-800/70 bg-[#061310] p-2"
                >
                  <code className="break-all font-mono text-[11px] leading-relaxed text-emerald-200">
                    {cmd}
                  </code>
                  <button
                    type="button"
                    onClick={() => handleCopy(cmd)}
                    aria-label={`Copy command ${i + 1}`}
                    className="inline-flex min-h-[28px] shrink-0 items-center gap-1 rounded border border-emerald-700/60 bg-emerald-950/70 px-2 py-1 font-mono text-[10px] text-emerald-200 hover:bg-emerald-900/70"
                  >
                    {isCopied ? (
                      <>
                        <Check className="h-3 w-3" aria-hidden="true" />
                        Copied
                      </>
                    ) : (
                      <>
                        <Copy className="h-3 w-3" aria-hidden="true" />
                        Copy
                      </>
                    )}
                  </button>
                </div>
              );
            })}
          </div>
        </section>

        {/* Guardrail Warnings */}
        {hindsight.warnings.length > 0 && (
          <ul className="flex flex-col gap-1 rounded-lg border border-slate-800 bg-slate-950/60 p-2.5">
            {hindsight.warnings.map((w, i) => (
              <li
                key={i}
                className="flex items-start gap-1.5 text-[11px] text-slate-300"
              >
                <CheckCircle2
                  className="mt-0.5 h-3.5 w-3.5 shrink-0 text-sky-400"
                  aria-hidden="true"
                />
                <span>{w}</span>
              </li>
            ))}
          </ul>
        )}
      </article>
    </div>
  );
}
