"use client";

import { useEffect, useState } from "react";
import { CheckCircle2, OctagonAlert, Radio } from "lucide-react";
import type { OutcomeResponse } from "../lib/api";
import { InfoDot } from "@/components/ui/corbel-sales-dashboard";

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
      className="cb-pane flex min-w-0 flex-col gap-3 p-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="cb-well grid h-7 w-7 place-items-center rounded-full text-[var(--cb-primary)]">
            <Radio className="h-3.5 w-3.5" aria-hidden="true" />
          </span>
          <h2 className="flex items-center gap-1.5 text-[14px] font-semibold tracking-[-0.01em]">
            3. Live Learning Loop · Hindsight retain()
            <InfoDot text="Writes operator mitigation outcomes back to both service memory and postmortem_playbook." />
          </h2>
        </div>
        <span className="cb-muted font-mono text-[11px]">
          Updates{" "}
          <code className="font-semibold text-[var(--cb-primary-ink)]">
            service:{service}
          </code>{" "}
          +{" "}
          <code className="font-semibold text-[var(--cb-sea)]">
            postmortem_playbook
          </code>
        </span>
      </div>

      <div className="grid grid-cols-1 gap-2.5 md:grid-cols-2">
        <div className="flex flex-col gap-1">
          <label
            htmlFor="outcome-action-input"
            className="cb-muted text-[12px] font-semibold"
          >
            Action Executed by Operator
          </label>
          <input
            id="outcome-action-input"
            type="text"
            value={actionTaken}
            onChange={(e) => setActionTaken(e.target.value)}
            placeholder="e.g. FF_CART_CACHE_DEGRADE=true"
            className="cb-input font-mono text-xs"
          />
        </div>

        <div className="flex flex-col gap-1">
          <label
            htmlFor="outcome-notes-input"
            className="cb-muted text-[12px] font-semibold"
          >
            Operator Observation (Optional)
          </label>
          <input
            id="outcome-notes-input"
            type="text"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="e.g. p99 latency dropped from 4920ms to 170ms"
            className="cb-input text-xs"
          />
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2.5">
        <button
          type="button"
          disabled={disabled || isSubmitting}
          onClick={() => onRecordOutcome("worked", effectiveAction, notes)}
          className="cb-btn flex-1 !bg-[var(--cb-up-soft)] !text-[var(--cb-up)] !shadow-[inset_0_0_0_1px_var(--cb-up)]"
        >
          <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
          Mark Fix Worked (3 min)
        </button>

        <button
          type="button"
          disabled={disabled || isSubmitting}
          onClick={() => onRecordOutcome("worsened", effectiveAction, notes)}
          className="cb-btn flex-1 !bg-[var(--cb-down-soft)] !text-[var(--cb-down)] !shadow-[inset_0_0_0_1px_var(--cb-down)]"
        >
          <OctagonAlert className="h-4 w-4" aria-hidden="true" />
          Made It Worse
        </button>
      </div>

      {lastOutcome && (
        <div
          className={`rounded-[14px] px-3.5 py-2.5 text-xs ${
            lastOutcome.new_citations[0]?.outcome === "worsened"
              ? "bg-[var(--cb-down-soft)] text-[var(--cb-down)]"
              : "bg-[var(--cb-up-soft)] text-[var(--cb-up)]"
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
