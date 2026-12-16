"use client";

import { useState } from "react";
import { Download, FileText } from "lucide-react";
import { debugApi, type DebugReport } from "../../lib/debugApi";
import { Sheet } from "@/components/ui/corbel-sales-dashboard";

interface DebugReportSheetProps {
  open: boolean;
  report: DebugReport | null;
  onClose: () => void;
}

export function DebugReportSheet({ open, report, onClose }: DebugReportSheetProps) {
  const [exporting, setExporting] = useState<"md" | "json" | null>(null);
  const [exportError, setExportError] = useState<string | null>(null);

  const handleExport = async (fmt: "md" | "json") => {
    if (!report) return;
    setExporting(fmt);
    setExportError(null);
    try {
      await debugApi.exportReport(report.report_id, fmt);
    } catch (err) {
      setExportError(err instanceof Error ? err.message : "Export failed.");
    } finally {
      setExporting(null);
    }
  };

  return (
    <Sheet
      open={open}
      onClose={onClose}
      wide
      title={
        <div className="flex flex-wrap items-center gap-2">
          <FileText className="h-5 w-5 text-[var(--cb-primary)]" aria-hidden="true" />
          <span>Structured Debugging Report</span>
          {report && (
            <span className="rounded-full bg-[var(--cb-well)] px-2.5 py-0.5 font-mono text-xs">
              {report.report_id}
            </span>
          )}
        </div>
      }
      footer={
        <>
          {report && (
            <>
              <button
                type="button"
                disabled={exporting !== null}
                onClick={() => handleExport("md")}
                className="cb-btn cb-btn-ink"
              >
                <Download className="h-4 w-4" />
                {exporting === "md" ? "Exporting..." : "Download Markdown"}
              </button>
              <button
                type="button"
                disabled={exporting !== null}
                onClick={() => handleExport("json")}
                className="cb-btn"
              >
                <Download className="h-4 w-4" />
                {exporting === "json" ? "Exporting..." : "Download JSON"}
              </button>
            </>
          )}
          <button type="button" onClick={onClose} className="cb-btn">
            Close
          </button>
        </>
      }
    >
      {!report ? null : (
        <div className="flex flex-col gap-4 text-xs">
          {exportError && (
            <div className="rounded-[12px] bg-[var(--cb-down-soft)] p-3 text-[var(--cb-down)]">
              {exportError}
            </div>
          )}

          {/* Metadata Header */}
          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
            <div className="cb-well rounded-[14px] p-3">
              <div className="cb-faint text-[10.5px] font-semibold">Application / Service</div>
              <div className="mt-0.5 font-mono font-bold">
                {report.application_name ? `${report.application_name} · ` : ""}
                {report.affected_service} ({report.environment ?? "dev"})
              </div>
            </div>
            <div className="cb-well rounded-[14px] p-3">
              <div className="cb-faint text-[10.5px] font-semibold">Severity & Resolution Stage</div>
              <div className="mt-0.5 font-mono font-bold uppercase">
                {report.severity} · {report.resolution_stage ?? "awaiting_developer"}
              </div>
            </div>
            <div className="cb-well rounded-[14px] p-3">
              <div className="cb-faint text-[10.5px] font-semibold">First Observed ({report.occurrence_count ?? 1}×)</div>
              <div className="mt-0.5 font-mono">{report.first_observed}</div>
            </div>
            <div className="cb-well rounded-[14px] p-3">
              <div className="cb-faint text-[10.5px] font-semibold">Last Observed</div>
              <div className="mt-0.5 font-mono">{report.last_observed}</div>
            </div>
          </div>

          {/* Error Summary & Confirmed Facts */}
          <section className="cb-pane p-4">
            <h3 className="mb-1.5 text-sm font-bold">1–4. Error Summary, Impact & Confirmed Facts</h3>
            <p className="leading-relaxed">{report.error_summary}</p>
            {report.potential_impact && (
              <p className="mt-2 rounded-[10px] bg-[var(--cb-well)] p-2.5 text-[var(--cb-muted)]">
                <strong>Potential Impact:</strong> {report.potential_impact}
              </p>
            )}
            <ul className="mt-2 list-disc space-y-1 pl-4 text-[var(--cb-muted)]">
              {report.confirmed_facts.map((f, i) => (
                <li key={i}>{f}</li>
              ))}
            </ul>
          </section>

          {/* Source Location & Stack Trace */}
          <section className="cb-pane p-4">
            <h3 className="mb-1.5 text-sm font-bold">
              8–9. Stack Trace & Source Location (
              {report.source_location.file ?? "unknown"}:{report.source_location.line ?? "?"})
            </h3>
            <pre className="sre-scroll max-h-48 overflow-auto rounded-[12px] bg-[var(--cb-well)] p-3 font-mono text-[11px] whitespace-pre-wrap">
              {report.stack_trace || "(No stack trace captured)"}
            </pre>
          </section>

          {/* Hypotheses */}
          <section className="cb-pane p-4">
            <h3 className="mb-2 text-sm font-bold">
              6–7. Root-Cause Hypotheses (AI-Generated · Requires Verification)
            </h3>
            {report.hypotheses.length === 0 ? (
              <p className="cb-muted">{report.ai_note ?? "No AI hypotheses generated."}</p>
            ) : (
              <div className="grid gap-2.5">
                {report.hypotheses.map((h) => (
                  <div key={h.rank} className="cb-well rounded-[14px] p-3">
                    <div className="font-bold">
                      #{h.rank}: {h.title} ({Math.round(h.confidence * 100)}% · {h.evidence_strength})
                    </div>
                    <p className="mt-1">{h.explanation}</p>
                    <p className="cb-muted mt-1">
                      <strong>Supporting:</strong> {h.supporting_evidence.join("; ") || "None"}
                    </p>
                    <p className="cb-muted mt-0.5">
                      <strong>Missing:</strong> {h.missing_evidence.join("; ") || "None"}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Historical Evidence */}
          <section className="cb-pane p-4">
            <h3 className="mb-2 text-sm font-bold">
              10–12 & 16. Historical Evidence & Hindsight Citations
            </h3>
            <div className="grid gap-3 md:grid-cols-2">
              <div className="rounded-[14px] bg-[var(--cb-up-soft)] p-3 text-[var(--cb-up)]">
                <div className="font-bold">Previously Successful Fixes</div>
                <ul className="mt-1 list-disc space-y-1 pl-4">
                  {report.previously_successful_fixes.length > 0 ? (
                    report.previously_successful_fixes.map((s, i) => <li key={i}>{s}</li>)
                  ) : (
                    <li>None recalled.</li>
                  )}
                </ul>
              </div>
              <div className="rounded-[14px] bg-[var(--cb-down-soft)] p-3 text-[var(--cb-down)]">
                <div className="font-bold">Previously Harmful Interventions</div>
                <ul className="mt-1 list-disc space-y-1 pl-4">
                  {report.previously_harmful_interventions.length > 0 ? (
                    report.previously_harmful_interventions.map((h, i) => <li key={i}>{h}</li>)
                  ) : (
                    <li>None recalled.</li>
                  )}
                </ul>
              </div>
            </div>
            <ul className="mt-3 space-y-1.5">
              {report.citations.map((c) => (
                <li key={`${c.memory_id}-${c.bank_id}`} className="cb-well rounded-[12px] p-2.5">
                  <span className="font-mono font-bold">
                    [{c.bank_id}] {c.incident_id} ({c.date}, {c.outcome})
                  </span>
                  : {c.summary}
                </li>
              ))}
            </ul>
          </section>

          {/* Recommendations, Patch & Verification */}
          <section className="cb-pane p-4">
            <h3 className="mb-2 text-sm font-bold">
              9–12. Proposed Solution, Suggested Patch & Verification (Human-Approved Only)
            </h3>
            {report.recommended_solution && (
              <div className="cb-well mb-3 rounded-[12px] p-3">
                <div className="font-bold">Recommended Solution</div>
                <p className="mt-1">{report.recommended_solution}</p>
              </div>
            )}
            {report.suggested_patch && (
              <pre className="sre-scroll mb-3 max-h-40 overflow-auto rounded-[12px] bg-[var(--cb-well)] p-3 font-mono text-[11px] whitespace-pre-wrap">
                {report.suggested_patch}
              </pre>
            )}
            <div className="grid gap-3 md:grid-cols-3">
              <div className="cb-well rounded-[14px] p-3">
                <div className="font-bold">Debugging Steps</div>
                <ul className="mt-1 list-disc space-y-1 pl-4">
                  {report.recommended_debugging_steps.map((s, i) => (
                    <li key={i}>{s}</li>
                  ))}
                </ul>
              </div>
              <div className="cb-well rounded-[14px] p-3">
                <div className="font-bold">Potential Changes</div>
                <ul className="mt-1 list-disc space-y-1 pl-4">
                  {report.potential_code_or_config_changes.length > 0 ? (
                    report.potential_code_or_config_changes.map((c, i) => <li key={i}>{c}</li>)
                  ) : (
                    <li className="cb-faint">None suggested yet.</li>
                  )}
                </ul>
              </div>
              <div className="cb-well rounded-[14px] p-3">
                <div className="font-bold">Verification Procedure</div>
                <ul className="mt-1 list-disc space-y-1 pl-4">
                  {report.verification_procedure.map((v, i) => (
                    <li key={i}>{v}</li>
                  ))}
                </ul>
              </div>
            </div>
          </section>
        </div>
      )}
    </Sheet>
  );
}
