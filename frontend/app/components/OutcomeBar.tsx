"use client";

import { useEffect, useState } from "react";
import { CheckCircle2, OctagonAlert, Radio } from "lucide-react";
import type { OutcomeResponse } from "../lib/api";

interface OutcomeBarProps {
  service: string;
  defaultAction: string;
  disabled: boolean;
  isSubmitting: boolean;
  lastOutcome: OutcomeResponse | null;
  onRecordOutcome: (
    outcome: "worked" | "worsened",
    actionTaken: string,
    notes: string
  ) => void;
}

export function OutcomeBar({
  service,
  defaultAction,
  disabled,
  isSubmitting,
  lastOutcome,
  onRecordOutcome,
}: OutcomeBarProps) {
  const [actionTaken, setActionTaken] = useState(defaultAction);
  const [notes, setNotes] = useState("");

  useEffect(() => {
    if (defaultAction) {
      setActionTaken(defaultAction);
    }
  }, [defaultAction]);

  const effectiveAction =
    actionTaken.trim() || `Mitigation applied on ${service}`;

  return (
    <section
      aria-label="Live Outcome Feedback Loop"
      className="flex min-w-0 flex-col gap-3 rounded-xl border border-slate-800 bg-[#0e1520] p-3.5"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Radio className="h-4 w-4 text-cyan-400" aria-hidden="true" />
          <h2 className="text-xs font-semibold tracking-wider text-slate-200 uppercase">
            Live Learning Loop · Hindsight retain()
          </h2>
        </div>
        <span className="font-mono text-[11px] text-slate-400">
          Updates <code className="text-sky-300">service:{service}</code> +{" "}
          <code className="text-violet-300">postmortem_playbook</code>
        </span>
      </div>

      <div className="grid grid-cols-1 gap-2.5 md:grid-cols-2">
        <div className="flex flex-col gap-1">
          <label
            htmlFor="outcome-action-input"
            className="text-[11px] font-medium text-slate-300"
          >
            Action Executed by Operator
          </label>
          <input
            id="outcome-action-input"
            type="text"
            value={actionTaken}
            onChange={(e) => setActionTaken(e.target.value)}
            placeholder="e.g. FF_CART_CACHE_DEGRADE=true"
            className="rounded-lg border border-slate-700 bg-[#070b11] px-2.5 py-2 font-mono text-xs text-slate-100 placeholder:text-slate-500"
          />
        </div>

        <div className="flex flex-col gap-1">
          <label
            htmlFor="outcome-notes-input"
            className="text-[11px] font-medium text-slate-300"
          >
            Operator Observation (Optional)
          </label>
          <input
            id="outcome-notes-input"
            type="text"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="e.g. p99 latency dropped from 4920ms to 170ms"
            className="rounded-lg border border-slate-700 bg-[#070b11] px-2.5 py-2 text-xs text-slate-100 placeholder:text-slate-500"
          />
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2.5">
        <button
          type="button"
          disabled={disabled || isSubmitting}
          onClick={() => onRecordOutcome("worked", effectiveAction, notes)}
          className="inline-flex min-h-[40px] flex-1 items-center justify-center gap-2 rounded-lg border border-emerald-500/70 bg-emerald-950/60 px-4 py-2 text-xs font-semibold text-emerald-100 transition-colors hover:bg-emerald-900/70 disabled:cursor-not-allowed disabled:opacity-50"
        >
          <CheckCircle2 className="h-4 w-4 text-emerald-400" aria-hidden="true" />
          Mark Fix Worked (3 min)
        </button>

        <button
          type="button"
          disabled={disabled || isSubmitting}
          onClick={() => onRecordOutcome("worsened", effectiveAction, notes)}
          className="inline-flex min-h-[40px] flex-1 items-center justify-center gap-2 rounded-lg border border-red-500/70 bg-red-950/60 px-4 py-2 text-xs font-semibold text-red-100 transition-colors hover:bg-red-900/70 disabled:cursor-not-allowed disabled:opacity-50"
        >
          <OctagonAlert className="h-4 w-4 text-red-400" aria-hidden="true" />
          Made It Worse
        </button>
      </div>

      {lastOutcome && (
        <div
          className={`rounded-lg border px-3 py-2 text-xs ${
            lastOutcome.new_citations[0]?.outcome === "worsened"
              ? "border-red-700/70 bg-red-950/40 text-red-100"
              : "border-emerald-700/70 bg-emerald-950/40 text-emerald-100"
          }`}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-semibold">{lastOutcome.message}</span>
            <span className="font-mono text-[10.5px] opacity-80">
              {lastOutcome.recorded_at}
            </span>
          </div>
        </div>
      )}
    </section>
  );
}
