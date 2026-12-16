"use client";

import { useEffect, useRef, useState } from "react";
import {
  AlertTriangle,
  Check,
  Copy,
  FileDiff,
  Sparkles,
  X,
} from "lucide-react";
import type { RunbookDriftResponse } from "../lib/api";

interface DriftModalProps {
  isOpen: boolean;
  isLoading: boolean;
  drift: RunbookDriftResponse | null;
  errorMessage: string | null;
  onClose: () => void;
}

export function DriftModal({
  isOpen,
  isLoading,
  drift,
  errorMessage,
  onClose,
}: DriftModalProps) {
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const [copiedPatch, setCopiedPatch] = useState(false);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (isOpen && !dialog.open) {
      dialog.showModal();
    } else if (!isOpen && dialog.open) {
      dialog.close();
    }
  }, [isOpen]);

  // Progressive enhancement fallback for browsers lacking <dialog closedby="any">
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if ("closedBy" in HTMLDialogElement.prototype) return;

    let pressedOutside = false;
    const isOutside = (e: PointerEvent) => {
      const r = dialog.getBoundingClientRect();
      return (
        e.clientX < r.left ||
        e.clientX > r.right ||
        e.clientY < r.top ||
        e.clientY > r.bottom
      );
    };

    const onDown = (e: PointerEvent) => {
      pressedOutside = isOutside(e);
    };
    const onUp = (e: PointerEvent) => {
      if (pressedOutside && isOutside(e)) {
        dialog.close();
      }
      pressedOutside = false;
    };

    dialog.addEventListener("pointerdown", onDown);
    dialog.addEventListener("pointerup", onUp);
    return () => {
      dialog.removeEventListener("pointerdown", onDown);
      dialog.removeEventListener("pointerup", onUp);
    };
  }, []);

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
    <dialog
      ref={dialogRef}
      closedby="any"
      aria-labelledby="drift-modal-title"
      onClose={() => {
        if (dialogRef.current) {
          dialogRef.current.returnValue = "";
        }
        onClose();
      }}
      className="m-auto max-h-[90dvh] w-[min(96vw,1220px)] rounded-2xl border border-slate-700 bg-[#0c121c] p-0 text-slate-100 shadow-2xl"
    >
      <div className="flex max-h-[90dvh] flex-col">
        {/* Modal Header */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 bg-[#090e17] px-5 py-3.5">
          <div className="flex flex-wrap items-center gap-2.5">
            <FileDiff className="h-5 w-5 text-sky-400" aria-hidden="true" />
            <h1 id="drift-modal-title" className="text-base font-bold text-slate-100">
              Runbook Drift Audit · Hindsight reflect()
            </h1>
            {drift && (
              <>
                <span className="rounded border border-slate-700 bg-slate-900 px-2 py-0.5 font-mono text-xs text-slate-200">
                  {drift.runbook_id}
                </span>
                <span className="inline-flex items-center gap-1 rounded border border-red-600/80 bg-red-950/80 px-2 py-0.5 font-mono text-xs font-bold text-red-200">
                  <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
                  DRIFT SCORE {drift.drift_score}/100 ({drift.drift_severity.toUpperCase()})
                </span>
              </>
            )}
          </div>

          <div className="flex items-center gap-2">
            {drift && (
              <button
                type="button"
                onClick={handleCopyPatch}
                className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-emerald-600/70 bg-emerald-950/60 px-3 py-1.5 text-xs font-semibold text-emerald-200 hover:bg-emerald-900/70"
              >
                {copiedPatch ? (
                  <>
                    <Check className="h-3.5 w-3.5" aria-hidden="true" />
                    Copied Patched Markdown
                  </>
                ) : (
                  <>
                    <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                    Copy Patched Runbook
                  </>
                )}
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Close Runbook Drift modal"
              className="inline-flex min-h-[36px] items-center gap-1 rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-800"
            >
              <X className="h-4 w-4" aria-hidden="true" />
              Close
            </button>
          </div>
        </div>

        {/* Modal Body */}
        <div className="sre-scroll flex flex-1 flex-col gap-4 overflow-y-auto p-5">
          {isLoading && (
            <div className="flex flex-col gap-3 py-12 text-center">
              <Sparkles className="mx-auto h-8 w-8 animate-pulse text-sky-400" aria-hidden="true" />
              <p className="text-sm font-medium text-slate-200">
                Running Hindsight reflect() across service memory and postmortem playbook...
              </p>
              <p className="font-mono text-xs text-slate-400">
                Comparing static RUNBOOK-CHK-04 against live operational history
              </p>
            </div>
          )}

          {errorMessage && !isLoading && (
            <div
              role="alert"
              className="rounded-lg border border-red-700/70 bg-red-950/40 p-4 font-mono text-xs text-red-200"
            >
              {errorMessage}
            </div>
          )}

          {drift && !isLoading && (
            <>
              <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-3.5">
                <div className="mb-1 flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-semibold tracking-wider text-sky-300 uppercase">
                    Executive Drift Summary
                  </span>
                  <span className="font-mono text-[11px] text-slate-400">
                    {drift.model_used} · {drift.citations.length} cited facts
                  </span>
                </div>
                <p className="text-xs leading-relaxed text-slate-200">
                  {drift.summary}
                </p>
              </div>

              {/* Contradicted Sections */}
              <div className="grid grid-cols-1 gap-2.5 lg:grid-cols-3">
                {drift.stale_sections.map((sec, idx) => (
                  <div
                    key={idx}
                    className="flex flex-col gap-1.5 rounded-xl border border-slate-800 bg-[#101826] p-3"
                  >
                    <div className="flex items-center justify-between gap-1.5">
                      <span className="text-xs font-semibold text-slate-100">
                        {sec.section_title}
                      </span>
                    </div>
                    <div className="flex flex-wrap gap-1">
                      {sec.contradicting_incidents.map((inc) => (
                        <span
                          key={inc}
                          className="rounded border border-red-700/70 bg-red-950/80 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-red-200"
                        >
                          {inc}
                        </span>
                      ))}
                    </div>
                    <p className="font-mono text-[11px] text-red-300 line-through">
                      - {sec.old_guidance}
                    </p>
                    <p className="text-[11px] leading-snug text-slate-300">
                      {sec.why_dangerous}
                    </p>
                    <p className="mt-auto font-mono text-[11px] text-emerald-300">
                      + {sec.new_guidance}
                    </p>
                  </div>
                ))}
              </div>

              {/* Side-by-side Red/Green Patch Diff */}
              <div className="overflow-hidden rounded-xl border border-slate-800 bg-[#070b11]">
                <div className="grid grid-cols-2 border-b border-slate-800 bg-slate-950 text-[11px] font-semibold">
                  <div className="border-r border-slate-800 px-3 py-2 text-red-300">
                    - Static Runbook ({drift.runbook_id} · Outdated)
                  </div>
                  <div className="px-3 py-2 text-emerald-300">
                    + Hindsight-Patched Runbook (Memory-Verified)
                  </div>
                </div>

                <div className="sre-scroll max-h-[380px] overflow-auto font-mono text-[11.5px] leading-relaxed">
                  {drift.diff_rows.map((row, idx) => (
                    <div
                      key={idx}
                      className="grid grid-cols-2 border-b border-slate-900/70 last:border-b-0"
                    >
                      {/* LEFT CELL */}
                      <div
                        className={`flex min-w-0 gap-2 border-r border-slate-800 px-2.5 py-0.5 ${
                          row.left_type === "removed"
                            ? "bg-red-950/55 text-red-200"
                            : row.left_type === "empty"
                            ? "bg-slate-950/60 text-slate-600"
                            : "text-slate-300"
                        }`}
                      >
                        <span className="w-7 shrink-0 select-none text-right text-slate-500">
                          {row.left_line_no ?? ""}
                        </span>
                        <span className="w-3 shrink-0 select-none font-bold">
                          {row.left_type === "removed" ? "-" : " "}
                        </span>
                        <span className="break-words whitespace-pre-wrap">
                          {row.left_text}
                        </span>
                      </div>

                      {/* RIGHT CELL */}
                      <div
                        className={`flex min-w-0 gap-2 px-2.5 py-0.5 ${
                          row.right_type === "added"
                            ? "bg-emerald-950/50 text-emerald-200"
                            : row.right_type === "empty"
                            ? "bg-slate-950/60 text-slate-600"
                            : "text-slate-300"
                        }`}
                      >
                        <span className="w-7 shrink-0 select-none text-right text-slate-500">
                          {row.right_line_no ?? ""}
                        </span>
                        <span className="w-3 shrink-0 select-none font-bold">
                          {row.right_type === "added" ? "+" : " "}
                        </span>
                        <span className="break-words whitespace-pre-wrap">
                          {row.right_text}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </>
          )}
        </div>
      </div>
    </dialog>
  );
}
