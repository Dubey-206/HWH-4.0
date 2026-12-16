"use client";

import { useState, type FormEvent } from "react";
import {
  Brain,
  Check,
  Copy,
  Database,
  FileText,
  GitCompare,
  Play,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Terminal,
} from "lucide-react";
import type {
  DebugErrorGroup,
  DebugReport,
  NormalizedDebugEvent,
} from "../../lib/debugApi";
import { InfoDot } from "@/components/ui/corbel-sales-dashboard";

export interface TestCaseSubmitPayload {
  mode: "app" | "dev";
  application: string;
  service: string;
  environment: string;
  level: string;
  trace_id?: string;
  raw_log: string;
}

export interface ProcessedTestCaseResult {
  event: NormalizedDebugEvent | null;
  group: DebugErrorGroup;
  report: DebugReport;
  redactionCount: number;
  deduplicatedCount: number;
}

interface TestCaseRunnerProps {
  isProcessing: boolean;
  lastResult: ProcessedTestCaseResult | null;
  processError: string | null;
  onProcessTestCase: (payload: TestCaseSubmitPayload) => Promise<void>;
  onOpenInvestigation: (groupId: string) => void;
  onOpenReport: (groupId: string) => void;
  onOpenMemoryCompare: (groupId: string) => void;
}

const DEMO_TEMPLATES: { label: string; payload: TestCaseSubmitPayload }[] = [
  {
    label: "Payments PgBouncer",
    payload: {
      mode: "app",
      application: "payments-service",
      service: "payments-worker",
      environment: "prod",
      level: "ERROR",
      trace_id: "tr-pay-0520",
      raw_log:
        "2026-12-16T15:35:00Z ERROR [payments-worker] asyncpg.exceptions.DuplicatePreparedStatementError: prepared statement '__asyncpg_stmt_14' already exists behind PgBouncer transaction pool; p99 latency 3850ms, retry queue backlog 4200, engineers considering bypassing PgBouncer to connect directly to RDS primary",
    },
  },
  {
    label: "Checkout Redis Pool",
    payload: {
      mode: "app",
      application: "checkout-service",
      service: "checkout-api",
      environment: "prod",
      level: "CRITICAL",
      trace_id: "tr-chk-8841",
      raw_log:
        'Traceback (most recent call last):\n  File "app/cart_cache.py", line 142, in get_recommendations\n    return await redis_client.get(key)\nRedisTimeoutException: Connection pool exhausted on redis-checkout-cluster (active=64/64, waiting=312); checkout-api p99=4920ms, 504 gateway timeouts surging',
    },
  },
  {
    label: "Auth JWT Failure",
    payload: {
      mode: "app",
      application: "auth-gateway",
      service: "auth-gateway",
      environment: "prod",
      level: "WARN",
      trace_id: "tr-auth-9104",
      raw_log:
        "2026-12-16T15:42:00Z WARN [auth-gateway] JWTVerificationError: signature validation failed for issuer https://idp.internal/token (401 Unauthorized spike +18% after JWKS rotation)",
    },
  },
];

export function TestCaseRunner({
  isProcessing,
  lastResult,
  processError,
  onProcessTestCase,
  onOpenInvestigation,
  onOpenReport,
  onOpenMemoryCompare,
}: TestCaseRunnerProps) {
  const [service, setService] = useState("payments-worker");
  const [application, setApplication] = useState("payments-service");
  const [environment, setEnvironment] = useState("prod");
  const [level, setLevel] = useState("ERROR");
  const [mode, setMode] = useState<"app" | "dev">("app");
  const [traceId, setTraceId] = useState("tr-demo-live-01");
  const [rawLog, setRawLog] = useState(DEMO_TEMPLATES[0].payload.raw_log);
  const [copiedSolution, setCopiedSolution] = useState(false);

  const applyTemplate = (tpl: (typeof DEMO_TEMPLATES)[number]) => {
    setService(tpl.payload.service);
    setApplication(tpl.payload.application);
    setEnvironment(tpl.payload.environment);
    setLevel(tpl.payload.level);
    setMode(tpl.payload.mode);
    setTraceId(tpl.payload.trace_id ?? "");
    setRawLog(tpl.payload.raw_log);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!rawLog.trim()) return;
    await onProcessTestCase({
      mode,
      application: application.trim() || service.trim() || "runbookdrift-app",
      service: service.trim() || "checkout-api",
      environment: environment.trim() || "prod",
      level,
      trace_id: traceId.trim() || undefined,
      raw_log: rawLog.trim(),
    });
  };

  const topHypothesis = lastResult?.report.hypotheses[0];

  const handleCopySolution = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedSolution(true);
      setTimeout(() => setCopiedSolution(false), 1600);
    } catch {
      // clipboard unavailable
    }
  };

  return (
    <section
      aria-label="Interactive Test Case Processor"
      className="cb-pane flex min-w-0 flex-col gap-3 p-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="cb-well grid h-7 w-7 place-items-center rounded-full text-[var(--cb-primary)]">
            <Terminal className="h-3.5 w-3.5" aria-hidden="true" />
          </span>
          <h2 className="flex items-center gap-1.5 text-[14px] font-semibold tracking-[-0.01em]">
            Test Case Processor & Live AI Reply
            <InfoDot text="Paste an error log or stack trace. RunbookDrift sanitizes secrets, classifies severity/category, groups by fingerprint, queries Groq + Hindsight, and replies immediately." />
          </h2>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <span className="cb-faint mr-1 font-mono text-[10.5px]">Sample testcase:</span>
          {DEMO_TEMPLATES.map((tpl) => (
            <button
              key={tpl.label}
              type="button"
              onClick={() => applyTemplate(tpl)}
              className="cb-btn cb-btn-sm !h-7 !px-2.5 !text-[11px]"
            >
              {tpl.label}
            </button>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-1 gap-3.5 lg:grid-cols-[minmax(0,1.05fr)_minmax(0,0.95fr)]">
        <form onSubmit={handleSubmit} className="flex flex-col gap-2.5">
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            <label className="grid gap-1">
              <span className="cb-faint font-mono text-[10px] font-bold uppercase">Service</span>
              <input
                type="text"
                value={service}
                onChange={(e) => setService(e.target.value)}
                className="cb-input !h-8 font-mono text-xs"
                placeholder="payments-worker"
                required
              />
            </label>
            <label className="grid gap-1">
              <span className="cb-faint font-mono text-[10px] font-bold uppercase">Env / Mode</span>
              <div className="grid grid-cols-2 gap-1.5">
                <select
                  aria-label="Environment"
                  value={environment}
                  onChange={(e) => setEnvironment(e.target.value)}
                  className="cb-input !h-8 !px-2 font-mono text-xs"
                >
                  <option value="prod">prod</option>
                  <option value="staging">staging</option>
                  <option value="dev">dev</option>
                </select>
                <select
                  aria-label="Mode"
                  value={mode}
                  onChange={(e) => setMode(e.target.value as "app" | "dev")}
                  className="cb-input !h-8 !px-2 font-mono text-xs"
                >
                  <option value="app">app</option>
                  <option value="dev">dev</option>
                </select>
              </div>
            </label>
            <label className="grid gap-1">
              <span className="cb-faint font-mono text-[10px] font-bold uppercase">Level & Trace</span>
              <div className="grid grid-cols-2 gap-1.5">
                <select
                  aria-label="Log Level"
                  value={level}
                  onChange={(e) => setLevel(e.target.value)}
                  className="cb-input !h-8 !px-2 font-mono text-xs"
                >
                  <option value="CRITICAL">CRIT</option>
                  <option value="ERROR">ERROR</option>
                  <option value="WARN">WARN</option>
                  <option value="INFO">INFO</option>
                  <option value="DEBUG">DEBUG</option>
                </select>
                <input
                  type="text"
                  aria-label="Trace ID"
                  value={traceId}
                  onChange={(e) => setTraceId(e.target.value)}
                  className="cb-input !h-8 !px-2 font-mono text-xs"
                  placeholder="trace_id"
                />
              </div>
            </label>
          </div>

          <label className="grid gap-1">
            <span className="cb-faint font-mono text-[10px] font-bold uppercase">
              Paste Test Case Log / Stack Trace
            </span>
            <textarea
              value={rawLog}
              onChange={(e) => setRawLog(e.target.value)}
              rows={3}
              placeholder="Paste any error log, JSON event, or Python/Node.js stack trace..."
              className="cb-input sre-scroll !h-auto min-h-[82px] py-2 font-mono text-xs leading-relaxed"
              required
            />
          </label>

          {processError && (
            <div role="alert" className="rounded-[12px] bg-[var(--cb-down-soft)] px-3 py-2 text-xs text-[var(--cb-down)]">
              {processError}
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="cb-faint flex items-center gap-1.5 text-[11px]">
              <ShieldCheck className="h-3.5 w-3.5 text-[var(--cb-up)]" />
              Sanitized → Fingerprinted → Groq + Hindsight
            </span>
            <button
              type="submit"
              disabled={isProcessing || !rawLog.trim()}
              className="cb-btn cb-btn-ink cb-btn-sm !h-8 !px-4"
            >
              {isProcessing ? (
                <>
                  <RefreshCw className="h-3.5 w-3.5 animate-spin" />
                  Processing...
                </>
              ) : (
                <>
                  <Play className="h-3.5 w-3.5" />
                  Process & Reply Output
                </>
              )}
            </button>
          </div>
        </form>

        {/* Live Processed Output Reply Box */}
        {!lastResult ? (
          <div className="flex min-h-[168px] flex-col items-center justify-center gap-2 rounded-[16px] border border-dashed border-[var(--cb-line-2)] p-4 text-center text-xs text-[var(--cb-muted)]">
            <Sparkles className="h-5 w-5 text-[var(--cb-primary)]" />
            <p className="font-semibold text-[var(--cb-text)]">Processed Output Appears Here</p>
            <p className="max-w-sm leading-relaxed">
              Click <strong>Process & Reply Output</strong> to run your test case through normalization, Groq root-cause investigation, and Hindsight memory recall. Charts below update automatically.
            </p>
          </div>
        ) : (
          <div
            aria-label="Processed Test Case Output"
            className="flex flex-col justify-between gap-2.5 rounded-[16px] bg-[var(--cb-glass-2)] p-3.5 shadow-[inset_0_0_0_1.5px_var(--cb-primary)]"
          >
            <div className="flex flex-wrap items-center justify-between gap-1.5 border-b border-[var(--cb-line)] pb-2">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="inline-flex items-center gap-1 rounded-full bg-[var(--cb-up-soft)] px-2 py-0.5 font-mono text-[10px] font-bold text-[var(--cb-up)]">
                  PROCESSED
                </span>
                <span className="rounded-full bg-[var(--cb-well)] px-2 py-0.5 font-mono text-[10px] font-semibold uppercase">
                  {lastResult.group.severity}
                </span>
                <span className="rounded-full bg-[var(--cb-well)] px-2 py-0.5 font-mono text-[10px]">
                  {lastResult.report.model_used}
                </span>
                <span className="rounded-full bg-[var(--cb-well)] px-2 py-0.5 font-mono text-[10px]">
                  {lastResult.report.citations.length} memories
                </span>
              </div>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => onOpenInvestigation(lastResult.group.group_id)}
                  className="cb-btn cb-btn-ink cb-btn-sm !h-6 !px-2.5 !text-[10.5px]"
                >
                  <Brain className="h-3 w-3" />
                  Inspect
                </button>
                <button
                  type="button"
                  onClick={() => onOpenMemoryCompare(lastResult.group.group_id)}
                  className="cb-btn cb-btn-sm !h-6 !px-2 !text-[10.5px]"
                >
                  <GitCompare className="h-3 w-3" />
                  Compare
                </button>
                <button
                  type="button"
                  onClick={() => onOpenReport(lastResult.group.group_id)}
                  className="cb-btn cb-btn-sm !h-6 !px-2 !text-[10.5px]"
                >
                  <FileText className="h-3 w-3" />
                  Report
                </button>
              </div>
            </div>

            <div className="space-y-2 text-xs">
              {topHypothesis ? (
                <div className="cb-well rounded-[10px] p-2.5">
                  <div className="flex items-center justify-between gap-2 font-mono text-[10px]">
                    <span className="font-bold uppercase text-[var(--cb-primary-ink)]">
                      Hypothesis #{topHypothesis.rank}: {topHypothesis.title}
                    </span>
                    <span className="font-bold">{Math.round(topHypothesis.confidence * 100)}%</span>
                  </div>
                  <p className="cb-muted mt-1 line-clamp-2 leading-relaxed">{topHypothesis.explanation}</p>
                </div>
              ) : (
                <p className="font-semibold">{lastResult.report.error_summary}</p>
              )}

              {lastResult.report.recommended_solution && (
                <div className="cb-well rounded-[10px] p-2.5">
                  <div className="flex items-center justify-between font-mono text-[10px]">
                    <span className="font-bold uppercase text-[var(--cb-up)]">Recommended Fix</span>
                    <button
                      type="button"
                      onClick={() => handleCopySolution(lastResult.report.recommended_solution ?? "")}
                      className="inline-flex items-center gap-1 hover:underline"
                    >
                      {copiedSolution ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
                      {copiedSolution ? "Copied" : "Copy"}
                    </button>
                  </div>
                  <p className="mt-1 line-clamp-2">{lastResult.report.recommended_solution}</p>
                </div>
              )}

              {lastResult.report.previously_harmful_interventions.length > 0 && (
                <div className="rounded-[10px] bg-[var(--cb-down-soft)] px-2.5 py-1.5 text-[11px] text-[var(--cb-down)]">
                  <strong className="inline-flex items-center gap-1 font-mono text-[10px] uppercase">
                    <ShieldAlert className="h-3 w-3" />
                    Blocked Harmful Action:
                  </strong>{" "}
                  <span className="line-clamp-1">{lastResult.report.previously_harmful_interventions[0]}</span>
                </div>
              )}
            </div>

            <div className="flex items-center justify-between font-mono text-[10px] text-[var(--cb-faint)]">
              <span>
                Group: {lastResult.group.group_id} · Class: {lastResult.report.error_classification}
              </span>
              <span className="inline-flex items-center gap-1">
                <Database className="h-3 w-3" />
                {lastResult.redactionCount} redacted
              </span>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
