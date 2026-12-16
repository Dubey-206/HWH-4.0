"use client";

import { useState } from "react";
import { AlertTriangle, Check, Copy, FileDiff, Sparkles } from "lucide-react";
import type { RunbookDriftResponse } from "../lib/api";
import { Gauge, Sheet } from "@/components/ui/corbel-sales-dashboard";

interface DriftModalProps {
  isOpen: boolean;
  isLoading: boolean;
  drift: RunbookDriftResponse | null;
  errorMessage: string | null;
  onClose: () => void;
}

export function DriftReportBody({
  isLoading,
  drift,
  errorMessage,
}: {
  isLoading: boolean;
  drift: RunbookDriftResponse | null;
  errorMessage: string | null;
}) {
  if (isLoading) {
    return (
      <div className="flex flex-col gap-3 py-12 text-center">
        <Sparkles className="mx-auto h-8 w-8 animate-pulse text-[var(--cb-primary)]" aria-hidden="true" />
        <p className="text-sm font-semibold">
          Running Hindsight reflect() across service memory and postmortem playbook...
        </p>
        <p className="cb-muted font-mono text-xs">
          Auditing static RUNBOOK-CHK-04 against live operational history
        </p>
      </div>
    );
  }

  if (errorMessage) {
    return (
      <div
        role="alert"
        className="rounded-[16px] bg-[var(--cb-down-soft)] p-4 font-mono text-xs text-[var(--cb-down)]"
      >
        {errorMessage}
      </div>
    );
  }

  if (!drift) {
    return null;
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[300px_minmax(0,1fr)]">
        <div className="cb-ocean flex flex-col items-center justify-center p-5">
          <span className="mb-1 text-xs font-semibold uppercase tracking-wider opacity-80">
            Drift Severity Gauge
          </span>
          <Gauge
            score={drift.drift_score}
            unitLabel={`of 100 · ${drift.drift_severity.toUpperCase()}`}
            ariaLabel={`Drift score ${drift.drift_score} of 100`}
          />
        </div>

        <div className="cb-pane flex flex-col justify-between gap-3 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-bold tracking-wider text-[var(--cb-primary-ink)] uppercase">
              Executive Drift Summary
            </span>
            <span className="cb-muted font-mono text-[11px]">
              {drift.model_used} · {drift.citations.length} cited facts
            </span>
          </div>
          <p className="text-[13px] leading-relaxed">{drift.summary}</p>
          <div className="cb-well rounded-[14px] p-3 text-[11.5px] leading-relaxed">
            <span className="font-semibold">Hindsight reflect() synthesis: </span>
            <span className="cb-muted line-clamp-4">{drift.reflect_summary}</span>
          </div>
        </div>
      </div>

      {/* Contradicted Sections */}
      <div className="grid grid-cols-1 gap-3 lg:grid-cols-3">
        {drift.stale_sections.map((sec, idx) => (
          <div
            key={idx}
            className="cb-pane flex flex-col gap-2 p-3.5"
          >
            <span className="text-[13px] font-semibold">{sec.section_title}</span>
            <div className="flex flex-wrap gap-1">
              {sec.contradicting_incidents.map((inc) => (
                <span
                  key={inc}
                  className="rounded-full bg-[var(--cb-down-soft)] px-2 py-0.5 font-mono text-[10px] font-bold text-[var(--cb-down)]"
                >
                  {inc}
                </span>
              ))}
            </div>
            <p className="font-mono text-[11px] text-[var(--cb-down)] line-through">
              - {sec.old_guidance}
            </p>
            <p className="cb-muted text-[11.5px] leading-snug">{sec.why_dangerous}</p>
            <p className="mt-auto font-mono text-[11px] font-semibold text-[var(--cb-up)]">
              + {sec.new_guidance}
            </p>
          </div>
        ))}
      </div>

      {/* Side-by-side Red/Green Patch Diff */}
      <div className="cb-pane overflow-hidden">
        <div className="grid grid-cols-2 border-b border-[var(--cb-line)] bg-[var(--cb-surface-2)] text-[11.5px] font-semibold">
          <div className="border-r border-[var(--cb-line)] px-3.5 py-2.5 text-[var(--cb-down)]">
            - Static Runbook ({drift.runbook_id} · Outdated)
          </div>
          <div className="px-3.5 py-2.5 text-[var(--cb-up)]">
            + Hindsight-Patched Runbook (Memory-Verified)
          </div>
        </div>

        <div className="sre-scroll max-h-[380px] overflow-auto font-mono text-[11.5px] leading-relaxed">
          {drift.diff_rows.map((row, idx) => (
            <div
              key={idx}
              className="grid grid-cols-2 border-b border-[var(--cb-line)] last:border-b-0"
            >
              <div
                className={`flex min-w-0 gap-2 border-r border-[var(--cb-line)] px-2.5 py-0.5 ${
                  row.left_type === "removed"
                    ? "bg-[var(--cb-down-soft)] text-[var(--cb-down)]"
                    : row.left_type === "empty"
                      ? "cb-well cb-faint"
                      : ""
                }`}
              >
                <span className="cb-faint w-7 shrink-0 select-none text-right">
                  {row.left_line_no ?? ""}
                </span>
                <span className="w-3 shrink-0 select-none font-bold">
                  {row.left_type === "removed" ? "-" : " "}
                </span>
                <span className="break-words whitespace-pre-wrap">{row.left_text}</span>
              </div>

              <div
                className={`flex min-w-0 gap-2 px-2.5 py-0.5 ${
                  row.right_type === "added"
                    ? "bg-[var(--cb-up-soft)] text-[var(--cb-up)]"
                    : row.right_type === "empty"
                      ? "cb-well cb-faint"
                      : ""
                }`}
              >
                <span className="cb-faint w-7 shrink-0 select-none text-right">
                  {row.right_line_no ?? ""}
                </span>
                <span className="w-3 shrink-0 select-none font-bold">
                  {row.right_type === "added" ? "+" : " "}
                </span>
                <span className="break-words whitespace-pre-wrap">{row.right_text}</span>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

export function DriftModal({
  isOpen,
  isLoading,
  drift,
  errorMessage,
  onClose,
}: DriftModalProps) {
  const [copiedPatch, setCopiedPatch] = useState(false);

  const handleCopyPatch = async () => {
    if (!drift) return;
    try {
      await navigator.clipboard.writeText(drift.patched_markdown);
      setCopiedPatch(true);
      setTimeout(() => setCopiedPatch(false), 1800);
    } catch {
      // Clipboard unavailable
    }
  };

  return (
    <Sheet
      open={isOpen}
      onClose={onClose}
      wide
      title={
        <div className="flex flex-wrap items-center gap-2">
          <FileDiff className="h-5 w-5 text-[var(--cb-primary)]" aria-hidden="true" />
          <span>Runbook Drift Audit · Hindsight reflect()</span>
          {drift && (
            <>
              <span className="rounded-full bg-[var(--cb-well)] px-2.5 py-0.5 font-mono text-xs">
                {drift.runbook_id}
              </span>
              <span className="inline-flex items-center gap-1 rounded-full bg-[var(--cb-down-soft)] px-2.5 py-0.5 font-mono text-xs font-bold text-[var(--cb-down)]">
                <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
                DRIFT SCORE {drift.drift_score}/100 ({drift.drift_severity.toUpperCase()})
              </span>
            </>
          )}
        </div>
      }
      footer={
        <>
          {drift && (
            <button
              type="button"
              onClick={handleCopyPatch}
              className="cb-btn cb-btn-ink"
            >
              {copiedPatch ? (
                <>
                  <Check className="h-4 w-4" aria-hidden="true" />
                  Copied Patched Markdown
                </>
              ) : (
                <>
                  <Copy className="h-4 w-4" aria-hidden="true" />
                  Copy Patched Runbook
                </>
              )}
            </button>
          )}
          <button type="button" onClick={onClose} className="cb-btn">
            Close
          </button>
        </>
      }
    >
      <DriftReportBody
        isLoading={isLoading}
        drift={drift}
        errorMessage={errorMessage}
      />
    </Sheet>
  );
}
