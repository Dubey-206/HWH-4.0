"use client";

import { useState } from "react";
import {
  AlertTriangle,
  Brain,
  Check,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  Copy,
  FileCode2,
  FileText,
  OctagonAlert,
  RefreshCw,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  ThumbsDown,
  ThumbsUp,
  Wrench,
} from "lucide-react";
import type { DebugGroupDetail } from "../../lib/debugApi";
import { MemoryPanel } from "../MemoryPanel";
import { InfoDot } from "@/components/ui/corbel-sales-dashboard";

interface InvestigationPanelProps {
  detail: DebugGroupDetail | null;
  isLoading: boolean;
  isInvestigating: boolean;
  isSubmittingOutcome: boolean;
  outcomeMessage: string | null;
  onInvestigate: (groupId: string, force: boolean) => void;
  onOpenReport: () => void;
  onDeveloperAction: (
    groupId: string,
    payload: {
      action_type:
        | "accept_recommendation"
        | "reject_recommendation"
        | "mark_fix_applied"
        | "record_verification"
        | "reopen";
      action_summary?: string;
      notes?: string | null;
      verification_passed?: boolean | null;
    }
  ) => void;
  onRecordOutcome: (
    groupId: string,
    outcome: "worked" | "worsened",
    actionTaken: string,
    notes: string,
    verified: boolean
  ) => void;
}

export function InvestigationPanel({
  detail,
  isLoading,
  isInvestigating,
  isSubmittingOutcome,
  outcomeMessage,
  onInvestigate,
  onOpenReport,
  onDeveloperAction,
  onRecordOutcome,
}: InvestigationPanelProps) {
  const [copiedCmd, setCopiedCmd] = useState<string | null>(null);
  const [actionTaken, setActionTaken] = useState("");
  const [notes, setNotes] = useState("");
  const [isVerifiedCheck, setIsVerifiedCheck] = useState(true);

  const copyText = async (val: string) => {
    try {
      await navigator.clipboard.writeText(val);
      setCopiedCmd(val);
      setTimeout(() => setCopiedCmd(null), 1600);
    } catch {
      // Clipboard unavailable
    }
  };

  if (isLoading && !detail) {
    return (
      <div className="cb-pane flex min-h-[460px] flex-col gap-3 p-5">
        <div className="cb-well h-6 w-60 animate-pulse rounded-full" />
        <div className="grid gap-3 xl:grid-cols-3">
          <div className="cb-well h-72 animate-pulse rounded-[16px]" />
          <div className="cb-well h-72 animate-pulse rounded-[16px]" />
          <div className="cb-well h-72 animate-pulse rounded-[16px]" />
        </div>
      </div>
    );
  }

  if (!detail) {
    return (
      <section
        aria-label="AI Investigation Workspace"
        className="cb-pane flex min-h-[420px] flex-col items-center justify-center gap-3 p-8 text-center"
      >
        <span className="cb-well grid h-12 w-12 place-items-center rounded-full text-[var(--cb-primary)]">
          <Brain className="h-6 w-6" aria-hidden="true" />
        </span>
        <h2 className="text-base font-semibold">Select an Incident Group to Investigate</h2>
        <p className="cb-muted max-w-md text-xs leading-relaxed">
          Pick any fingerprinted incident from Overview or Log Explorer to inspect its lifecycle timeline, Groq hypotheses, Hindsight citations, and human-approved resolution workflow.
        </p>
      </section>
    );
  }

  const { group, timeline, latest_report: report, events } = detail;
  const latestEvent = events[0];
  const defaultAction =
    actionTaken.trim() ||
    group.action_taken ||
    report?.recommended_solution ||
    report?.recommended_debugging_steps[0] ||
    `Mitigated ${group.error_type}`;

  return (
    <div className="flex min-w-0 flex-col gap-4">
      <div className="cb-pane flex flex-wrap items-center justify-between gap-3 p-4">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="rounded-full bg-[var(--cb-primary-soft)] px-2.5 py-0.5 font-mono text-[10.5px] font-bold uppercase text-[var(--cb-primary-ink)]">
              {group.resolution_stage ?? group.status}
            </span>
            <span className="rounded-full bg-[var(--cb-well)] px-2.5 py-0.5 font-mono text-[10.5px] font-semibold">
              Queue: {group.investigation_state ?? "idle"}
            </span>
            {group.pattern_changed && (
              <span className="rounded-full bg-[var(--cb-down-soft)] px-2.5 py-0.5 font-mono text-[10.5px] font-bold text-[var(--cb-down)]">
                Pattern Changed: {group.change_summary}
              </span>
            )}
          </div>
          <h2 className="mt-1.5 truncate text-base font-semibold tracking-[-0.01em]">{group.title}</h2>
          <p className="cb-faint font-mono text-[11px]">
            {group.group_id} · app: {group.application} · svc: {group.service} · envs:{" "}
            {(group.environments_seen ?? [group.environment]).join(", ")} · {group.occurrence_count}×
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {report && (
            <button type="button" onClick={onOpenReport} className="cb-btn cb-btn-sm !h-9">
              <FileText className="h-3.5 w-3.5" />
              Debug Report View
            </button>
          )}
          <button
            type="button"
            disabled={isInvestigating || group.investigation_state === "running"}
            onClick={() => onInvestigate(group.group_id, Boolean(report))}
            className="cb-btn cb-btn-ink cb-btn-sm !h-9"
          >
            {report ? (
              <RefreshCw
                className={`h-3.5 w-3.5 ${isInvestigating || group.investigation_state === "running" ? "animate-spin" : ""}`}
              />
            ) : (
              <Sparkles className="h-3.5 w-3.5" />
            )}
            {isInvestigating || group.investigation_state === "running"
              ? "Investigating..."
              : report
                ? "Re-investigate"
                : "Run Investigation"}
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-3.5 xl:grid-cols-[minmax(280px,0.9fr)_minmax(0,1.25fr)_minmax(300px,0.95fr)]">
        <section aria-label="Incident Context & Timeline" className="flex min-w-0 flex-col gap-3.5">
          <div className="cb-pane flex flex-col gap-3 p-4">
            <h3 className="flex items-center gap-1.5 text-[13.5px] font-semibold">
              <ShieldCheck className="h-4 w-4 text-[var(--cb-up)]" />
              Verified Incident Context
              <InfoDot text="Observed facts parsed directly from normalized telemetry." />
            </h3>

            <dl className="grid grid-cols-2 gap-2 font-mono text-[11px]">
              <div className="cb-well rounded-[12px] p-2.5">
                <dt className="cb-faint text-[10px]">FIRST SEEN</dt>
                <dd className="mt-0.5 truncate font-semibold">{group.first_seen}</dd>
              </div>
              <div className="cb-well rounded-[12px] p-2.5">
                <dt className="cb-faint text-[10px]">LAST SEEN</dt>
                <dd className="mt-0.5 truncate font-semibold">{group.last_seen}</dd>
              </div>
              <div className="cb-well rounded-[12px] p-2.5">
                <dt className="cb-faint text-[10px]">FINGERPRINT</dt>
                <dd className="mt-0.5 truncate font-semibold">{group.fingerprint.slice(0, 14)}</dd>
              </div>
              <div className="cb-well rounded-[12px] p-2.5">
                <dt className="cb-faint text-[10px]">LOCATION</dt>
                <dd className="mt-0.5 truncate font-semibold">
                  {group.source_file ? `${group.source_file}:${group.line_number ?? "?"}` : "Not parsed"}
                </dd>
              </div>
            </dl>

            {latestEvent?.stack_trace ? (
              <div>
                <div className="cb-faint mb-1 font-mono text-[10.5px] font-bold uppercase">
                  Sanitized Stack Trace
                </div>
                <pre className="sre-scroll max-h-48 overflow-auto rounded-[12px] bg-[var(--cb-well)] p-3 font-mono text-[10.5px] leading-relaxed whitespace-pre-wrap">
                  {latestEvent.stack_trace}
                </pre>
              </div>
            ) : (
              <div className="cb-well rounded-[12px] p-3 text-xs text-[var(--cb-muted)]">
                No stack trace attached to this log group.
              </div>
            )}
          </div>

          <div className="cb-pane flex flex-col gap-2.5 p-4">
            <h3 className="flex items-center gap-1.5 text-[13.5px] font-semibold">
              <Clock className="h-4 w-4 text-[var(--cb-primary)]" />
              Chronological Incident Timeline
            </h3>
            {timeline.length === 0 ? (
              <p className="cb-muted text-xs">No timeline events recorded yet.</p>
            ) : (
              <ol className="sre-scroll flex max-h-64 flex-col gap-2 overflow-y-auto pr-1">
                {timeline.map((tl, idx) => (
                  <li key={`${tl.stage}-${idx}`} className="cb-well rounded-[12px] p-2.5 text-xs">
                    <div className="flex items-center justify-between gap-2 font-mono text-[10px]">
                      <span className="font-bold uppercase text-[var(--cb-primary-ink)]">{tl.stage}</span>
                      <span className="cb-faint">{tl.created_at.slice(11, 19)}</span>
                    </div>
                    <p className="mt-1 text-[11px] leading-snug text-[var(--cb-muted)]">{tl.detail}</p>
                  </li>
                ))}
              </ol>
            )}
          </div>

          <div className="cb-pane flex flex-col gap-2 p-4">
            <h3 className="text-[13px] font-semibold">Recent Group Occurrences ({events.length})</h3>
            <ul className="sre-scroll flex max-h-48 flex-col gap-1.5 overflow-y-auto pr-1">
              {events.slice(0, 6).map((ev) => (
                <li key={ev.event_id} className="cb-well rounded-[10px] p-2 font-mono text-[10.5px]">
                  <div className="flex justify-between gap-2 text-[var(--cb-faint)]">
                    <span>{ev.environment} · {ev.log_level}</span>
                    <span>{ev.occurred_at.slice(11, 19)}</span>
                  </div>
                  <div className="mt-0.5 truncate">{ev.message}</div>
                </li>
              ))}
            </ul>
          </div>
        </section>

        <section aria-label="AI Root-Cause Investigation" className="cb-pane flex min-w-0 flex-col gap-3.5 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--cb-line)] pb-2.5">
            <h3 className="flex items-center gap-1.5 text-[14px] font-semibold">
              <Brain className="h-4 w-4 text-[var(--cb-primary)]" />
              Groq AI Investigation
              <InfoDot text="Strictly distinguishes confirmed observed facts from unverified AI hypotheses." />
            </h3>
            {report && (
              <span className="rounded-full bg-[var(--cb-well)] px-2.5 py-0.5 font-mono text-[10px] font-semibold">
                {report.model_used} · {report.ai_status}
              </span>
            )}
          </div>

          {group.investigation_error && (
            <div className="rounded-[12px] bg-[var(--cb-down-soft)] p-3 text-xs text-[var(--cb-down)]">
              <strong>Queue Worker Error:</strong> {group.investigation_error}
            </div>
          )}

          {!report ? (
            <div className="flex flex-1 flex-col items-center justify-center rounded-[16px] border border-dashed border-[var(--cb-line-2)] p-6 text-center text-xs text-[var(--cb-muted)]">
              {group.investigation_state === "queued" || group.investigation_state === "running"
                ? "Automatic background investigation is currently running for this incident..."
                : "No AI report generated yet. Click Run Investigation above."}
            </div>
          ) : (
            <div className="flex flex-col gap-3">
              <div className="rounded-[14px] bg-[var(--cb-up-soft)] p-3 text-xs text-[var(--cb-up)]">
                <div className="mb-1 flex items-center gap-1.5 font-mono text-[10.5px] font-bold uppercase">
                  <ShieldCheck className="h-3.5 w-3.5" />
                  Confirmed Facts (Verified Telemetry — Not AI Inference)
                </div>
                <ul className="list-disc space-y-0.5 pl-4">
                  {report.confirmed_facts.map((fact, idx) => (
                    <li key={idx}>{fact}</li>
                  ))}
                </ul>
              </div>

              {report.potential_impact && (
                <div className="cb-well rounded-[14px] p-3 text-xs">
                  <div className="cb-faint font-mono text-[10px] font-bold uppercase">Potential Impact</div>
                  <p className="mt-1 leading-relaxed">{report.potential_impact}</p>
                </div>
              )}

              {report.ai_status !== "completed" && report.ai_note && (
                <div className="rounded-[14px] bg-[var(--cb-warn-soft)] p-3 text-xs text-[var(--cb-warn)]">
                  <strong>Degraded / Unconfigured AI Notice:</strong> {report.ai_note}
                </div>
              )}

              <div className="flex flex-col gap-2.5">
                <div className="flex items-center justify-between text-[11px] font-bold uppercase tracking-wider text-[var(--cb-primary-ink)]">
                  <span>AI-Generated Root-Cause Hypotheses (Unverified Until Tested)</span>
                </div>

                {report.hypotheses.length === 0 ? (
                  <p className="cb-muted text-xs">
                    No AI hypotheses generated (missing live Groq API key or cached prompt match). Telemetry facts remain intact.
                  </p>
                ) : (
                  report.hypotheses.map((h) => (
                    <div
                      key={h.rank}
                      className="rounded-[16px] bg-[var(--cb-glass-2)] p-3.5 shadow-[inset_0_0_0_1px_var(--cb-line)]"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-[13px] font-bold">
                          Hypothesis #{h.rank}: {h.title}
                        </span>
                        <div className="flex items-center gap-1.5 font-mono text-[10px]">
                          <span className="rounded-full bg-[var(--cb-primary-soft)] px-2 py-0.5 font-bold text-[var(--cb-primary-ink)]">
                            {h.evidence_strength.toUpperCase()}
                          </span>
                          <span className="rounded-full bg-[var(--cb-well)] px-2 py-0.5 font-semibold">
                            {Math.round(h.confidence * 100)}% conf
                          </span>
                        </div>
                      </div>
                      <p className="mt-1.5 text-xs leading-relaxed">{h.explanation}</p>
                      {h.confidence_explanation && (
                        <p className="cb-muted mt-1 text-[11px]">
                          <strong>Confidence rationale:</strong> {h.confidence_explanation}
                        </p>
                      )}
                      <div className="mt-2.5 grid gap-2 sm:grid-cols-2">
                        <div className="cb-well rounded-[12px] p-2.5 text-[11px]">
                          <div className="font-bold text-[var(--cb-up)]">Supporting Evidence</div>
                          <ul className="mt-1 list-disc space-y-0.5 pl-4">
                            {h.supporting_evidence.length > 0 ? (
                              h.supporting_evidence.map((e, i) => <li key={i}>{e}</li>)
                            ) : (
                              <li className="cb-faint">None recorded</li>
                            )}
                          </ul>
                        </div>
                        <div className="cb-well rounded-[12px] p-2.5 text-[11px]">
                          <div className="font-bold text-[var(--cb-warn)]">Missing Evidence</div>
                          <ul className="mt-1 list-disc space-y-0.5 pl-4">
                            {h.missing_evidence.length > 0 ? (
                              h.missing_evidence.map((m, i) => <li key={i}>{m}</li>)
                            ) : (
                              <li className="cb-faint">None flagged</li>
                            )}
                          </ul>
                        </div>
                      </div>
                    </div>
                  ))
                )}
              </div>

              {report.alternative_hypotheses && report.alternative_hypotheses.length > 0 && (
                <div className="cb-well rounded-[14px] p-3 text-xs">
                  <div className="cb-faint font-mono text-[10px] font-bold uppercase">
                    Alternative Explanations Considered
                  </div>
                  <ul className="mt-1 list-disc space-y-0.5 pl-4 text-[var(--cb-muted)]">
                    {report.alternative_hypotheses.map((alt, idx) => (
                      <li key={idx}>{alt}</li>
                    ))}
                  </ul>
                </div>
              )}

              {report.suggested_patch && (
                <div className="rounded-[14px] bg-[var(--cb-glass-2)] p-3 shadow-[inset_0_0_0_1px_var(--cb-line)]">
                  <div className="mb-1.5 flex items-center justify-between text-[11px] font-bold uppercase">
                    <span className="inline-flex items-center gap-1.5">
                      <FileCode2 className="h-3.5 w-3.5 text-[var(--cb-primary)]" />
                      Suggested Code Change (Human Review Required)
                    </span>
                    <button
                      type="button"
                      onClick={() => copyText(report.suggested_patch ?? "")}
                      className="cb-btn cb-btn-sm !h-6 !px-2 !text-[10px]"
                    >
                      {copiedCmd === report.suggested_patch ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
                    </button>
                  </div>
                  <pre className="sre-scroll max-h-40 overflow-auto rounded-[10px] bg-[var(--cb-well)] p-2.5 font-mono text-[10.5px] whitespace-pre-wrap">
                    {report.suggested_patch}
                  </pre>
                </div>
              )}
            </div>
          )}
        </section>

        <section aria-label="Hindsight Memories & Developer Resolution" className="flex min-w-0 flex-col gap-3.5">
          {report && (
            <div className="cb-pane flex flex-col gap-3 p-4">
              {report.previously_harmful_interventions.length > 0 && (
                <div className="rounded-[14px] bg-[var(--cb-down-soft)] p-3 text-[var(--cb-down)]">
                  <div className="mb-1 flex items-center gap-1.5 text-[11px] font-bold uppercase">
                    <ShieldAlert className="h-4 w-4" />
                    Failed Interventions (Do Not Repeat)
                  </div>
                  <ul className="list-disc space-y-1 pl-4 text-xs">
                    {report.previously_harmful_interventions.map((item, idx) => (
                      <li key={idx}>{item}</li>
                    ))}
                  </ul>
                </div>
              )}

              {report.previously_successful_fixes.length > 0 && (
                <div className="rounded-[14px] bg-[var(--cb-up-soft)] p-3 text-[var(--cb-up)]">
                  <div className="mb-1 flex items-center gap-1.5 text-[11px] font-bold uppercase">
                    <CheckCircle2 className="h-4 w-4" />
                    Previously Successful Fixes
                  </div>
                  <ul className="list-disc space-y-1 pl-4 text-xs">
                    {report.previously_successful_fixes.map((item, idx) => (
                      <li key={idx}>{item}</li>
                    ))}
                  </ul>
                </div>
              )}

              {report.hindsight_comparison_note && (
                <div className="cb-well rounded-[12px] p-2.5 text-[11px] text-[var(--cb-muted)]">
                  <strong>Hindsight Context:</strong> {report.hindsight_comparison_note}
                </div>
              )}

              {report.recommended_debugging_steps.length > 0 && (
                <div>
                  <div className="mb-1.5 flex items-center justify-between text-[11px] font-bold uppercase">
                    <span>Recommended Actions (Read-Only)</span>
                    <AlertTriangle className="h-3.5 w-3.5 text-[var(--cb-warn)]" />
                  </div>
                  <ul className="flex flex-col gap-1.5">
                    {report.recommended_debugging_steps.map((step, idx) => (
                      <li
                        key={idx}
                        className="flex items-start justify-between gap-2 rounded-[10px] bg-[var(--cb-well)] p-2 text-[11px]"
                      >
                        <span className="font-mono leading-relaxed">{step}</span>
                        <button
                          type="button"
                          onClick={() => copyText(step)}
                          className="cb-btn cb-btn-sm !h-6 shrink-0 !px-2 !text-[10px]"
                        >
                          {copiedCmd === step ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
                        </button>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {report.verification_procedure.length > 0 && (
                <div>
                  <div className="mb-1 text-[11px] font-bold uppercase">Verification Checklist</div>
                  <ul className="space-y-1 text-[11px] text-[var(--cb-muted)]">
                    {report.verification_procedure.map((v, i) => (
                      <li key={i} className="cb-well flex items-start gap-2 rounded-[10px] px-2.5 py-1.5">
                        <ClipboardCheck className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--cb-primary)]" />
                        <span>{v}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          )}

          <div className="cb-pane flex flex-col gap-3 p-4">
            <div className="text-[11px] font-bold uppercase tracking-wider text-[var(--cb-primary-ink)]">
              Human-Approved Resolution Lifecycle
            </div>

            <div className="grid grid-cols-2 gap-1.5">
              <button
                type="button"
                onClick={() =>
                  onDeveloperAction(group.group_id, {
                    action_type: "accept_recommendation",
                    action_summary: defaultAction,
                  })
                }
                className="cb-btn cb-btn-sm !h-8 justify-start text-[11px]"
              >
                <ThumbsUp className="h-3.5 w-3.5 text-[var(--cb-up)]" />
                Accept Plan
              </button>
              <button
                type="button"
                onClick={() =>
                  onDeveloperAction(group.group_id, {
                    action_type: "reject_recommendation",
                    notes: notes || "Recommendation declined by operator",
                  })
                }
                className="cb-btn cb-btn-sm !h-8 justify-start text-[11px]"
              >
                <ThumbsDown className="h-3.5 w-3.5 text-[var(--cb-down)]" />
                Reject Plan
              </button>
              <button
                type="button"
                onClick={() =>
                  onDeveloperAction(group.group_id, {
                    action_type: "mark_fix_applied",
                    action_summary: defaultAction,
                    notes: notes || null,
                  })
                }
                className="cb-btn cb-btn-sm !h-8 justify-start text-[11px]"
              >
                <Wrench className="h-3.5 w-3.5 text-[var(--cb-primary)]" />
                Fix Applied
              </button>
              <button
                type="button"
                onClick={() =>
                  onDeveloperAction(group.group_id, {
                    action_type: "reopen",
                    notes: notes || "Reopened for further investigation",
                  })
                }
                className="cb-btn cb-btn-sm !h-8 justify-start text-[11px]"
              >
                <RotateCcw className="h-3.5 w-3.5 text-[var(--cb-warn)]" />
                Reopen
              </button>
            </div>

            <div className="grid gap-2">
              <input
                type="text"
                value={actionTaken}
                onChange={(e) => setActionTaken(e.target.value)}
                placeholder={defaultAction}
                aria-label="Actual mitigation applied"
                className="cb-input !h-9 font-mono text-xs"
              />
              <input
                type="text"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Verification test results / notes..."
                aria-label="Verification notes"
                className="cb-input !h-9 text-xs"
              />
              <label className="flex items-center gap-2 text-xs text-[var(--cb-muted)]">
                <input
                  type="checkbox"
                  checked={isVerifiedCheck}
                  onChange={(e) => setIsVerifiedCheck(e.target.checked)}
                />
                <span>Operator verified in live telemetry before Hindsight retention</span>
              </label>
            </div>

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={isSubmittingOutcome}
                onClick={() =>
                  onRecordOutcome(group.group_id, "worked", defaultAction, notes, isVerifiedCheck)
                }
                className="cb-btn cb-btn-sm flex-1 !bg-[var(--cb-up-soft)] !text-[var(--cb-up)] !shadow-[inset_0_0_0_1px_var(--cb-up)]"
              >
                <CheckCircle2 className="h-3.5 w-3.5" />
                Resolve & Retain Fix
              </button>
              <button
                type="button"
                disabled={isSubmittingOutcome}
                onClick={() =>
                  onRecordOutcome(group.group_id, "worsened", defaultAction, notes, isVerifiedCheck)
                }
                className="cb-btn cb-btn-sm flex-1 !bg-[var(--cb-down-soft)] !text-[var(--cb-down)] !shadow-[inset_0_0_0_1px_var(--cb-down)]"
              >
                <OctagonAlert className="h-3.5 w-3.5" />
                Mark Harmful
              </button>
            </div>

            {outcomeMessage && (
              <p className="rounded-[10px] bg-[var(--cb-primary-soft)] px-2.5 py-1.5 text-xs font-semibold text-[var(--cb-primary-ink)]">
                {outcomeMessage}
              </p>
            )}
          </div>

          <MemoryPanel
            citations={report?.citations ?? []}
            service={group.service}
            banks={[`service:${group.service}`, "postmortem_playbook"]}
            lastOutcomeAt={group.resolved_at}
          />
        </section>
      </div>
    </div>
  );
}
