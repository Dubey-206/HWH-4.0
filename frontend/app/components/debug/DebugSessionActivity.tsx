"use client";

import { Activity, KeyRound, Server, ShieldCheck } from "lucide-react";
import type {
  DebugErrorGroup,
  DebugProject,
  DebugSecurityStatus,
} from "../../lib/debugApi";
import { InfoDot } from "@/components/ui/corbel-sales-dashboard";

interface DebugSessionActivityProps {
  securityStatus: DebugSecurityStatus | null;
  projects: DebugProject[];
  groups: DebugErrorGroup[];
  onSelectGroup: (groupId: string) => void;
  onManageCollectors: () => void;
}

export function DebugSessionActivity({
  securityStatus,
  projects,
  groups,
  onSelectGroup,
  onManageCollectors,
}: DebugSessionActivityProps) {
  return (
    <section
      aria-label="Debug Session Activity"
      className="cb-pane flex min-w-0 flex-col gap-3 p-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="flex items-center gap-1.5 text-[14px] font-semibold tracking-[-0.01em]">
          <Activity className="h-4 w-4 text-[var(--cb-primary)]" aria-hidden="true" />
          Debug Session & Collector Activity
          <InfoDot text="Live operator session state, explicitly scoped project collectors, and investigation progress. Raw auth tokens are never shown." />
        </h3>
        <button
          type="button"
          onClick={onManageCollectors}
          className="cb-btn cb-btn-sm !h-7 !px-3 !text-[11px]"
        >
          Manage Collectors
        </button>
      </div>

      <div className="grid grid-cols-1 gap-3 lg:grid-cols-3">
        {/* Operator Session Security Posture */}
        <div className="cb-well flex flex-col justify-between gap-2 rounded-[14px] p-3 text-xs">
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 font-mono text-[10.5px] font-bold uppercase text-[var(--cb-primary-ink)]">
              <KeyRound className="h-3.5 w-3.5" />
              Operator Debug Session
            </span>
            <span className="rounded-full bg-[var(--cb-up-soft)] px-2 py-0.5 font-mono text-[10px] font-bold text-[var(--cb-up)]">
              {securityStatus?.authenticated ? "ACTIVE" : "CHECKING"}
            </span>
          </div>
          <dl className="grid grid-cols-2 gap-1.5 font-mono text-[10.5px]">
            <div>
              <dt className="cb-faint">METHOD</dt>
              <dd className="font-semibold">{securityStatus?.auth_method ?? "cookie"}</dd>
            </div>
            <div>
              <dt className="cb-faint">FINGERPRINT</dt>
              <dd className="truncate font-semibold">
                {securityStatus?.token_fingerprint
                  ? `sha256:${securityStatus.token_fingerprint}`
                  : "masked"}
              </dd>
            </div>
            <div>
              <dt className="cb-faint">RATE LIMIT</dt>
              <dd className="font-semibold">
                {securityStatus?.rate_limit.requests ?? 60}/
                {securityStatus?.rate_limit.window_seconds ?? 60}s
              </dd>
            </div>
            <div>
              <dt className="cb-faint">EXECUTION GUARD</dt>
              <dd className="inline-flex items-center gap-1 font-semibold text-[var(--cb-up)]">
                <ShieldCheck className="h-3 w-3" />
                Read-only
              </dd>
            </div>
          </dl>
        </div>

        {/* Registered Collector / App Sessions */}
        <div className="cb-well flex flex-col gap-2 rounded-[14px] p-3 text-xs">
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 font-mono text-[10.5px] font-bold uppercase">
              <Server className="h-3.5 w-3.5 text-[var(--cb-sea)]" />
              Collector Sessions ({projects.length})
            </span>
            <span className="cb-faint font-mono text-[10px]">
              {projects.filter((p) => p.monitoring_enabled && p.monitoring_status === "online").length} online
            </span>
          </div>
          {projects.length === 0 ? (
            <p className="cb-muted text-[11px] leading-relaxed">
              No persistent local collectors running yet. Events submitted directly via API or Test Case Processor still appear in real time.
            </p>
          ) : (
            <ul className="space-y-1.5 font-mono text-[10.5px]">
              {projects.slice(0, 3).map((p) => (
                <li
                  key={p.project_id}
                  className="flex items-center justify-between gap-2 rounded-[10px] bg-[var(--cb-glass-2)] px-2.5 py-1.5"
                >
                  <span className="truncate font-semibold">
                    {p.name} · {p.environment}
                  </span>
                  <span className="shrink-0 uppercase text-[var(--cb-muted)]">
                    {p.monitoring_status ?? "registered"} ({p.events_ingested_count ?? 0})
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>

        {/* Active & Recent Investigation Sessions */}
        <div className="cb-well flex flex-col gap-2 rounded-[14px] p-3 text-xs">
          <div className="flex items-center justify-between gap-2">
            <span className="font-mono text-[10.5px] font-bold uppercase">
              Recent Investigation Progress ({groups.length})
            </span>
          </div>
          {groups.length === 0 ? (
            <p className="cb-muted text-[11px] leading-relaxed">
              No investigation sessions recorded yet. Submit a test case or upload a log file to start tracking.
            </p>
          ) : (
            <ul className="space-y-1.5 font-mono text-[10.5px]">
              {groups.slice(0, 3).map((g) => (
                <li key={g.group_id}>
                  <button
                    type="button"
                    onClick={() => onSelectGroup(g.group_id)}
                    className="flex w-full items-center justify-between gap-2 rounded-[10px] bg-[var(--cb-glass-2)] px-2.5 py-1.5 text-left hover:bg-[var(--cb-glass-3)]"
                  >
                    <span className="truncate font-semibold">
                      {g.service} · {g.error_type}
                    </span>
                    <span className="shrink-0 rounded-full bg-[var(--cb-well)] px-2 py-0.5 text-[9.5px] uppercase">
                      {g.resolution_stage ?? g.status}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </section>
  );
}
