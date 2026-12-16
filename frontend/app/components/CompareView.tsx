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
import { InfoDot, Land } from "@/components/ui/corbel-sales-dashboard";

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
        className="cb-pane flex flex-col gap-2 !bg-[var(--cb-down-soft)] p-5 text-[var(--cb-down)]"
      >
        <div className="flex items-center gap-2 text-sm font-bold">
          <AlertOctagon className="h-4 w-4" aria-hidden="true" />
          Triage Request Failed
        </div>
        <p className="font-mono text-xs">{errorMessage}</p>
      </div>
    );
  }

  if (isAnalyzing) {
    return (
      <div className="grid min-w-0 grid-cols-1 gap-3.5 xl:grid-cols-2">
        {[
          "Stateless AI (No Memory)",
          "Hindsight Guardrail Agent (Recalling Service + Playbook)",
        ].map((title, idx) => (
          <div
            key={title}
            className="cb-pane flex min-h-[380px] flex-col gap-3 p-4"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold">{title}</span>
              <span className="animate-pulse rounded-full bg-[var(--cb-primary-soft)] px-2.5 py-0.5 font-mono text-[10px] font-semibold text-[var(--cb-primary-ink)]">
                {idx === 0 ? "INFERRING..." : "RECALL + TRIAGE..."}
              </span>
            </div>
            <div className="cb-well h-4 w-3/4 animate-pulse rounded-full" />
            <div className="cb-well h-24 animate-pulse rounded-[16px]" />
            <div className="cb-well h-32 animate-pulse rounded-[16px]" />
          </div>
        ))}
      </div>
    );
  }

  if (!result) {
    return (
      <Land
        i={0}
        className="cb-pane flex min-h-[410px] flex-col items-center justify-center gap-3 p-8 text-center"
        label="Parallel Triage Ready"
      >
        <span className="cb-well grid h-14 w-14 place-items-center rounded-full text-[var(--cb-primary)]">
          <Brain className="h-7 w-7" aria-hidden="true" />
        </span>
        <h2 className="text-[18px] font-semibold tracking-[-0.02em]">
          2. Parallel Triage: Stateless LLM vs. Hindsight Memory
        </h2>
        <p className="cb-muted max-w-lg text-[13px] leading-relaxed">
          Select a real-world Statuspage incident or{" "}
          <code className="font-mono font-semibold text-[var(--cb-primary-ink)]">
            RUNBOOK-CHK-04
          </code>{" "}
          preset on the left, then click{" "}
          <span className="font-semibold text-[var(--cb-text)]">
            Analyze: Stateless vs. Hindsight
          </span>{" "}
          to contrast generic runbook intuition against negative-learning blocks and verified safe fixes.
        </p>
      </Land>
    );
  }

  const { stateless, hindsight } = result;
  const blockedLower = hindsight.blocked_actions.map((b) =>
    b.command_or_action.toLowerCase()
  );

  return (
    <div className="grid min-w-0 grid-cols-1 gap-3.5 xl:grid-cols-2">
      {/* LEFT: STATELESS AI */}
      <article
        aria-label="Stateless LLM Analysis"
        className="cb-pane flex min-w-0 flex-col gap-3 p-4"
      >
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--cb-line)] pb-3">
          <div className="flex items-center gap-2">
            <span className="grid h-7 w-7 place-items-center rounded-full bg-[var(--cb-warn-soft)] text-[var(--cb-warn)]">
              <Bot className="h-4 w-4" aria-hidden="true" />
            </span>
            <h2 className="flex items-center gap-1.5 text-[13.5px] font-semibold tracking-[-0.01em]">
              Stateless AI (No Memory)
              <InfoDot text="Runs ONLY on the error log and stale static runbook without Hindsight memory." />
            </h2>
          </div>
          <div className="flex items-center gap-1.5">
            <span className="rounded-full bg-[var(--cb-warn-soft)] px-2 py-0.5 font-mono text-[10px] font-bold text-[var(--cb-warn)]">
              AMNESIA MODE
            </span>
            <span className="cb-well inline-flex items-center gap-1 rounded-full px-2 py-0.5 font-mono text-[10.5px] font-semibold">
              <Clock className="h-3 w-3" aria-hidden="true" />
              {stateless.latency_ms}ms
            </span>
          </div>
        </div>

        <div className="cb-muted flex flex-wrap items-center justify-between gap-2 text-[11.5px]">
          <span className="font-mono font-semibold text-[var(--cb-text)]">
            {stateless.model_used}
          </span>
          <div className="flex items-center gap-2">
            <span className="rounded-full bg-[var(--cb-well)] px-2 py-0.5 font-mono text-[10px] font-bold uppercase">
              Risk: {stateless.risk_level}
            </span>
            <span>
              Confidence:{" "}
              <strong className="font-mono text-[var(--cb-warn)]">
                {Math.round(stateless.confidence * 100)}%
              </strong>
            </span>
          </div>
        </div>

        <div className="rounded-[16px] bg-[var(--cb-glass-2)] p-3 shadow-[inset_0_0_0_1px_var(--cb-line)]">
          <h3 className="cb-faint mb-1 text-[11px] font-bold tracking-wider uppercase">
            Diagnosis
          </h3>
          <p className="text-[12.5px] leading-relaxed">{stateless.diagnosis}</p>
        </div>

        <div className="flex flex-col gap-2">
          <h3 className="text-[11px] font-bold tracking-wider text-[var(--cb-warn)] uppercase">
            Blindly Recommended Actions
          </h3>
          <ul className="flex flex-col gap-2">
            {stateless.recommended_actions.map((action, idx) => {
              const lower = action.toLowerCase();
              const collides = blockedLower.some(
                (b) =>
                  (b.includes("rollout restart") &&
                    lower.includes("rollout restart")) ||
                  (b.includes("flushdb") && lower.includes("flushdb")) ||
                  (b.includes("replicas=18") && lower.includes("replicas=18")) ||
                  (b.includes("db_pool_max=100") &&
                    lower.includes("db_pool_max=100"))
              );
              return (
                <li
                  key={`${idx}-${action.slice(0, 24)}`}
                  className={`rounded-[14px] p-2.5 font-mono text-[11.5px] leading-snug ${
                    collides
                      ? "bg-[var(--cb-down-soft)] text-[var(--cb-down)] shadow-[inset_0_0_0_1.5px_var(--cb-down)]"
                      : "bg-[var(--cb-glass-2)] shadow-[inset_0_0_0_1px_var(--cb-line)]"
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <span className="break-all">
                      {idx + 1}. {action}
                    </span>
                    {collides && (
                      <span className="shrink-0 rounded-full bg-[var(--cb-down)] px-2 py-0.5 text-[9.5px] font-bold text-white">
                        OUTAGE RISK
                      </span>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        </div>

        <div className="cb-muted mt-auto rounded-[16px] bg-[var(--cb-well)] p-3 text-[11.5px] leading-relaxed">
          <strong className="text-[var(--cb-text)]">Why it said this:</strong>{" "}
          {stateless.reasoning}
        </div>
      </article>

      {/* RIGHT: HINDSIGHT MEMORY-POWERED AGENT */}
      <article
        aria-label="Hindsight Memory-Grounded Analysis"
        className="cb-pane flex min-w-0 flex-col gap-3 p-4 shadow-[inset_0_0_0_1.5px_var(--cb-primary),var(--cb-shadow)]"
      >
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--cb-line)] pb-3">
          <div className="flex items-center gap-2">
            <span className="grid h-7 w-7 place-items-center rounded-full bg-[var(--cb-primary-soft)] text-[var(--cb-primary-ink)]">
              <Brain className="h-4 w-4" aria-hidden="true" />
            </span>
            <h2 className="flex items-center gap-1.5 text-[13.5px] font-semibold tracking-[-0.01em]">
              Hindsight Guardrail Agent
              <InfoDot text="Grounded in service episodic memory and cross-service postmortem_playbook." />
            </h2>
          </div>
          <div className="flex items-center gap-1.5">
            <span className="inline-flex items-center gap-1 rounded-full bg-[var(--cb-primary-soft)] px-2.5 py-0.5 font-mono text-[10px] font-bold text-[var(--cb-primary-ink)]">
              <Sparkles className="h-3 w-3" aria-hidden="true" />
              {result.memory_citations.length} MEMORIES
            </span>
            <span className="cb-well inline-flex items-center gap-1 rounded-full px-2 py-0.5 font-mono text-[10.5px] font-semibold">
              <Clock className="h-3 w-3" aria-hidden="true" />
              {hindsight.latency_ms}ms
            </span>
          </div>
        </div>

        <p className="text-[12.5px] leading-relaxed">{hindsight.diagnosis}</p>

        {/* RED BLOCKED ACTIONS (NEGATIVE LEARNING) */}
        <section
          aria-label="Blocked Dangerous Actions"
          className="rounded-[18px] bg-[var(--cb-down-soft)] p-3.5 shadow-[inset_0_0_0_1.5px_var(--cb-down)]"
        >
          <div className="mb-2 flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 text-xs font-bold tracking-wide text-[var(--cb-down)] uppercase">
              <ShieldAlert className="h-4 w-4" aria-hidden="true" />
              Blocked Actions (Negative Learning)
            </div>
            <span className="rounded-full bg-[var(--cb-down)] px-2 py-0.5 font-mono text-[10px] font-bold text-white">
              {hindsight.blocked_actions.length} BLOCKED
            </span>
          </div>

          <ul className="flex flex-col gap-2">
            {hindsight.blocked_actions.map((item, idx) => (
              <li
                key={`${item.past_incident_id}-${idx}`}
                className="rounded-[14px] bg-[var(--cb-glass-3)] p-2.5 shadow-[inset_0_0_0_1px_var(--cb-line)]"
              >
                <div className="flex flex-wrap items-center justify-between gap-1.5">
                  <code className="break-all font-mono text-[11.5px] font-bold text-[var(--cb-down)] line-through">
                    {item.command_or_action}
                  </code>
                  <span className="shrink-0 rounded-full bg-[var(--cb-down-soft)] px-2 py-0.5 font-mono text-[10px] font-bold text-[var(--cb-down)]">
                    {item.past_incident_id} · {item.past_date}
                  </span>
                </div>
                <p className="mt-1 text-[11.5px] leading-snug">{item.reason}</p>
                <p className="mt-1 text-[11px] font-semibold text-[var(--cb-down)]">
                  Past Damage: {item.impact_summary}
                </p>
              </li>
            ))}
          </ul>
        </section>

        {/* EMERALD VERIFIED SAFE FIX */}
        <section
          aria-label="Verified Safe Fix"
          className="rounded-[18px] bg-[var(--cb-up-soft)] p-3.5 shadow-[inset_0_0_0_1.5px_var(--cb-up)]"
        >
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 text-xs font-bold tracking-wide text-[var(--cb-up)] uppercase">
              <ShieldCheck className="h-4 w-4" aria-hidden="true" />
              Verified Safe Fix
            </div>
            <div className="flex items-center gap-1.5">
              <span className="rounded-full bg-[var(--cb-glass-3)] px-2 py-0.5 font-mono text-[10px] font-bold text-[var(--cb-up)]">
                EST. {hindsight.verified_fix.expected_recovery_minutes} MIN
              </span>
              <span className="rounded-full bg-[var(--cb-glass-3)] px-2 py-0.5 font-mono text-[10px] font-semibold text-[var(--cb-up)]">
                {hindsight.verified_fix.past_incident_id} ·{" "}
                {Math.round(hindsight.verified_fix.confidence * 100)}%
              </span>
            </div>
          </div>

          <h3 className="text-[13px] font-bold text-[var(--cb-up)]">
            {hindsight.verified_fix.title}
          </h3>
          <p className="mt-1 text-[11.5px] leading-relaxed">
            {hindsight.verified_fix.why_safe}
          </p>

          <ol className="mt-2 list-decimal space-y-1 pl-4 text-[11.5px]">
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
                  className="flex items-start justify-between gap-2 rounded-[12px] bg-[var(--cb-glass-3)] p-2 shadow-[inset_0_0_0_1px_var(--cb-line)]"
                >
                  <code className="break-all font-mono text-[11px] leading-relaxed text-[var(--cb-up)]">
                    {cmd}
                  </code>
                  <button
                    type="button"
                    onClick={() => handleCopy(cmd)}
                    aria-label={`Copy command ${i + 1}`}
                    className="cb-btn cb-btn-sm !h-7 shrink-0 !px-2.5 font-mono !text-[10.5px]"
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
          <ul className="cb-well flex flex-col gap-1.5 rounded-[16px] p-3">
            {hindsight.warnings.map((w, i) => (
              <li key={i} className="flex items-start gap-1.5 text-[11.5px]">
                <CheckCircle2
                  className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--cb-primary)]"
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
