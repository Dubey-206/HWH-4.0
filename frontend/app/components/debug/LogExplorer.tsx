"use client";

import { useState } from "react";
import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Clock,
  FilterX,
  Pause,
  Play,
  Search,
  ShieldCheck,
  Sparkles,
  Terminal,
  Upload,
} from "lucide-react";
import type {
  DebugErrorGroup,
  DebugSeverity,
  NormalizedDebugEvent,
} from "../../lib/debugApi";
import { InfoDot, Segmented } from "@/components/ui/corbel-sales-dashboard";

interface LogExplorerProps {
  groups: DebugErrorGroup[];
  events: NormalizedDebugEvent[];
  selectedGroupId: string | null;
  searchQuery: string;
  severityFilter: string;
  levelFilter: string;
  categoryFilter: string;
  sinceFilter: string;
  untilFilter: string;
  statusFilter: string;
  sortBy: "last_seen" | "occurrence_count" | "severity";
  streamPaused: boolean;
  isLoading: boolean;
  isInvestigatingGroupId: string | null;
  page: number;
  pageSize: number;
  onSearchChange: (q: string) => void;
  onSeverityChange: (sev: string) => void;
  onLevelChange: (lvl: string) => void;
  onCategoryChange: (cat: string) => void;
  onSinceChange: (val: string) => void;
  onUntilChange: (val: string) => void;
  onClearChartFilters: () => void;
  onStatusChange: (status: string) => void;
  onSortChange: (sort: "last_seen" | "occurrence_count" | "severity") => void;
  onPageChange: (nextPage: number) => void;
  onTogglePause: () => void;
  onSelectGroup: (groupId: string) => void;
  onInvestigateGroup: (groupId: string) => void;
  onOpenCollector: () => void;
  onIngestSample: () => void;
}

const SEV_BADGE: Record<DebugSeverity, string> = {
  critical: "bg-[var(--cb-down-soft)] text-[var(--cb-down)]",
  high: "bg-[var(--cb-warn-soft)] text-[var(--cb-warn)]",
  medium: "bg-[var(--cb-primary-soft)] text-[var(--cb-primary-ink)]",
  low: "bg-[var(--cb-well)] text-[var(--cb-muted)]",
};

const LEVEL_BADGE: Record<string, string> = {
  CRITICAL: "bg-[var(--cb-down-soft)] text-[var(--cb-down)]",
  FATAL: "bg-[var(--cb-down-soft)] text-[var(--cb-down)]",
  ERROR: "bg-[var(--cb-warn-soft)] text-[var(--cb-warn)]",
  WARN: "bg-[var(--cb-primary-soft)] text-[var(--cb-primary-ink)]",
  WARNING: "bg-[var(--cb-primary-soft)] text-[var(--cb-primary-ink)]",
  INFO: "bg-[var(--cb-well)] text-[var(--cb-text)]",
  DEBUG: "bg-[var(--cb-well)] text-[var(--cb-muted)]",
};

export function LogExplorer({
  groups,
  events,
  selectedGroupId,
  searchQuery,
  severityFilter,
  levelFilter,
  categoryFilter,
  sinceFilter,
  untilFilter,
  statusFilter,
  sortBy,
  streamPaused,
  isLoading,
  isInvestigatingGroupId,
  page,
  pageSize,
  onSearchChange,
  onSeverityChange,
  onLevelChange,
  onCategoryChange,
  onSinceChange,
  onUntilChange,
  onClearChartFilters,
  onStatusChange,
  onSortChange,
  onPageChange,
  onTogglePause,
  onSelectGroup,
  onInvestigateGroup,
  onOpenCollector,
  onIngestSample,
}: LogExplorerProps) {
  const [viewMode, setViewMode] = useState<"groups" | "events">("events");
  const [expandedIds, setExpandedIds] = useState<Set<string>>(() => new Set());
  const [showTimestampFilter, setShowTimestampFilter] = useState(false);

  const toggleExpand = (id: string) => {
    setExpandedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const hasActiveFilters =
    severityFilter !== "all" ||
    levelFilter !== "all" ||
    categoryFilter !== "all" ||
    Boolean(sinceFilter) ||
    Boolean(untilFilter);

  return (
    <section aria-label="Live Incident Stream & Log Explorer" className="cb-pane flex min-w-0 flex-col gap-3.5 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="cb-well grid h-7 w-7 place-items-center rounded-full text-[var(--cb-primary)]">
            <Terminal className="h-3.5 w-3.5" aria-hidden="true" />
          </span>
          <h2 className="flex items-center gap-1.5 text-[14px] font-semibold tracking-[-0.01em]">
            Live Debug Log Explorer & Incident Stream
            <InfoDot text="Sanitized, fingerprinted application & developer log stream synced with chart filters and bounded pagination." />
          </h2>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => setShowTimestampFilter((s) => !s)}
            className="cb-btn cb-btn-sm !h-8"
            title="Filter logs by timestamp window"
          >
            <Clock className="h-3.5 w-3.5" />
            Timestamp Window
          </button>
          <button
            type="button"
            onClick={onTogglePause}
            className="cb-btn cb-btn-sm !h-8"
            title={streamPaused ? "Resume live stream updates" : "Pause live stream updates"}
          >
            {streamPaused ? <Play className="h-3.5 w-3.5" /> : <Pause className="h-3.5 w-3.5" />}
            {streamPaused ? "Resume" : "Pause"}
          </button>
          <button
            type="button"
            onClick={onOpenCollector}
            className="cb-btn cb-btn-sm !h-8"
          >
            <Upload className="h-3.5 w-3.5" />
            Collector / Upload
          </button>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <Segmented<"events" | "groups">
          small
          label="Log explorer view"
          value={viewMode}
          onChange={setViewMode}
          items={[
            { id: "events", label: "Log Events" },
            { id: "groups", label: "Incident Groups" },
          ]}
          counts={{ events: events.length, groups: groups.length }}
        />

        <select
          aria-label="Filter by severity"
          value={severityFilter}
          onChange={(e) => onSeverityChange(e.target.value)}
          className="cb-input !h-8 !w-auto !rounded-full !px-3 font-mono text-xs"
        >
          <option value="all">All severities</option>
          <option value="critical">Critical</option>
          <option value="high">High</option>
          <option value="medium">Medium</option>
          <option value="low">Low</option>
        </select>

        <select
          aria-label="Filter by status"
          value={statusFilter}
          onChange={(e) => onStatusChange(e.target.value)}
          className="cb-input !h-8 !w-auto !rounded-full !px-3 font-mono text-xs"
        >
          <option value="all">All statuses</option>
          <option value="active">Active</option>
          <option value="investigating">Investigating</option>
          <option value="resolved">Resolved</option>
        </select>

        <select
          aria-label="Sort incidents"
          value={sortBy}
          onChange={(e) => onSortChange(e.target.value as "last_seen" | "occurrence_count" | "severity")}
          className="cb-input !h-8 !w-auto !rounded-full !px-3 font-mono text-xs"
        >
          <option value="last_seen">Sort: Newest</option>
          <option value="occurrence_count">Sort: Occurrences</option>
          <option value="severity">Sort: Severity</option>
        </select>

        <label className="relative min-w-[180px] flex-1">
          <span className="sr-only">Search logs or error categories</span>
          <Search
            size={14}
            className="cb-faint pointer-events-none absolute left-3 top-1/2 -translate-y-1/2"
            aria-hidden="true"
          />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder="Search message, error category, trace_id, fingerprint..."
            className="cb-input !h-8 !rounded-full !pl-8 text-xs"
          />
        </label>
      </div>

      {showTimestampFilter && (
        <div className="cb-well grid grid-cols-1 gap-2 rounded-[14px] p-3 sm:grid-cols-2">
          <label className="grid gap-1">
            <span className="cb-faint font-mono text-[10px] font-bold uppercase">
              From Timestamp (UTC ISO or YYYY-MM-DDTHH:MM)
            </span>
            <input
              type="text"
              value={sinceFilter}
              onChange={(e) => onSinceChange(e.target.value)}
              placeholder="e.g. 2026-12-16T00:00:00Z"
              className="cb-input !h-8 font-mono text-xs"
            />
          </label>
          <label className="grid gap-1">
            <span className="cb-faint font-mono text-[10px] font-bold uppercase">
              To Timestamp (UTC ISO or YYYY-MM-DDTHH:MM)
            </span>
            <input
              type="text"
              value={untilFilter}
              onChange={(e) => onUntilChange(e.target.value)}
              placeholder="e.g. 2026-12-16T23:59:59Z"
              className="cb-input !h-8 font-mono text-xs"
            />
          </label>
        </div>
      )}

      {hasActiveFilters && (
        <div className="flex flex-wrap items-center gap-1.5 font-mono text-[10.5px]">
          <span className="cb-faint">Active filters:</span>
          {severityFilter !== "all" && (
            <button
              type="button"
              onClick={() => onSeverityChange("all")}
              className="inline-flex items-center gap-1 rounded-full bg-[var(--cb-primary-soft)] px-2.5 py-0.5 font-semibold text-[var(--cb-primary-ink)]"
            >
              severity={severityFilter} ×
            </button>
          )}
          {levelFilter !== "all" && (
            <button
              type="button"
              onClick={() => onLevelChange("all")}
              className="inline-flex items-center gap-1 rounded-full bg-[var(--cb-primary-soft)] px-2.5 py-0.5 font-semibold text-[var(--cb-primary-ink)]"
            >
              level={levelFilter} ×
            </button>
          )}
          {categoryFilter !== "all" && (
            <button
              type="button"
              onClick={() => onCategoryChange("all")}
              className="inline-flex items-center gap-1 rounded-full bg-[var(--cb-primary-soft)] px-2.5 py-0.5 font-semibold text-[var(--cb-primary-ink)]"
            >
              category={categoryFilter} ×
            </button>
          )}
          {(sinceFilter || untilFilter) && (
            <button
              type="button"
              onClick={() => {
                onSinceChange("");
                onUntilChange("");
              }}
              className="inline-flex items-center gap-1 rounded-full bg-[var(--cb-primary-soft)] px-2.5 py-0.5 font-semibold text-[var(--cb-primary-ink)]"
            >
              timestamp window ×
            </button>
          )}
          <button
            type="button"
            onClick={onClearChartFilters}
            className="cb-muted inline-flex items-center gap-1 rounded-full px-2 py-0.5 hover:text-[var(--cb-text)]"
          >
            <FilterX className="h-3 w-3" />
            Clear all
          </button>
        </div>
      )}

      {isLoading && groups.length === 0 && events.length === 0 ? (
        <div className="flex flex-col gap-2 py-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="cb-well h-16 animate-pulse rounded-[14px]" />
          ))}
        </div>
      ) : viewMode === "groups" ? (
        groups.length === 0 ? (
          <div className="flex min-h-[240px] flex-col items-center justify-center gap-3 rounded-[16px] border border-dashed border-[var(--cb-line-2)] p-6 text-center">
            <p className="text-sm font-semibold">No grouped incidents match the current filters</p>
            <p className="cb-muted max-w-md text-xs leading-relaxed">
              Submit a test case in the processor above, send events via <code className="font-mono">POST /debug/ingest</code>, upload a log file, or test with a sanitized sample trace.
            </p>
            <div className="flex flex-wrap gap-2">
              <button type="button" onClick={onIngestSample} className="cb-btn cb-btn-ink cb-btn-sm">
                <Sparkles className="h-3.5 w-3.5" />
                Ingest Sample Incident Log
              </button>
              <button type="button" onClick={onOpenCollector} className="cb-btn cb-btn-sm">
                Register App / Collector
              </button>
            </div>
          </div>
        ) : (
          <ul className="sre-scroll flex max-h-[540px] flex-col gap-2 overflow-y-auto pr-1">
            {groups.map((grp) => {
              const selected = grp.group_id === selectedGroupId;
              const investigating =
                isInvestigatingGroupId === grp.group_id || grp.investigation_state === "running";
              return (
                <li
                  key={grp.group_id}
                  className={`rounded-[16px] p-3 transition-colors ${
                    selected
                      ? "bg-[var(--cb-glass-3)] shadow-[inset_0_0_0_1.5px_var(--cb-primary)]"
                      : "bg-[var(--cb-glass-2)] shadow-[inset_0_0_0_1px_var(--cb-line)] hover:bg-[var(--cb-glass-3)]"
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span
                        className={`rounded-full px-2 py-0.5 font-mono text-[10px] font-bold uppercase ${SEV_BADGE[grp.severity]}`}
                      >
                        {grp.severity}
                      </span>
                      <span className="rounded-full bg-[var(--cb-well)] px-2 py-0.5 font-mono text-[10px] font-semibold">
                        {grp.application} · {grp.service} ({grp.environment})
                      </span>
                      {grp.is_recurring && (
                        <span className="rounded-full bg-[var(--cb-warn-soft)] px-2 py-0.5 font-mono text-[10px] font-bold text-[var(--cb-warn)]">
                          RECURRING
                        </span>
                      )}
                      {grp.pattern_changed && (
                        <span className="rounded-full bg-[var(--cb-down-soft)] px-2 py-0.5 font-mono text-[10px] font-bold text-[var(--cb-down)]">
                          CHANGED
                        </span>
                      )}
                    </div>

                    <div className="flex items-center gap-1.5 font-mono text-[10.5px]">
                      <span className="rounded-full bg-[var(--cb-warn-soft)] px-2 py-0.5 font-bold text-[var(--cb-warn)]">
                        {grp.occurrence_count}×
                      </span>
                      <span className="rounded-full bg-[var(--cb-well)] px-2 py-0.5 uppercase">
                        {grp.resolution_stage ?? grp.status}
                      </span>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => onSelectGroup(grp.group_id)}
                    className="mt-1.5 flex w-full flex-col items-start text-left"
                  >
                    <span className="text-[12.5px] font-semibold leading-snug">{grp.title}</span>
                    <span className="cb-faint mt-1 font-mono text-[10.5px]">
                      {grp.group_id} · first {grp.first_seen.slice(11, 19)} · last{" "}
                      {grp.last_seen.slice(11, 19)}
                    </span>
                  </button>

                  <div className="mt-2.5 flex items-center justify-between gap-2 border-t border-[var(--cb-line)] pt-2">
                    <button
                      type="button"
                      onClick={() => onSelectGroup(grp.group_id)}
                      className="text-[11.5px] font-semibold text-[var(--cb-primary-ink)] hover:underline"
                    >
                      {selected ? "Open Investigation →" : "Inspect & Timeline →"}
                    </button>
                    <button
                      type="button"
                      disabled={investigating}
                      onClick={() => onInvestigateGroup(grp.group_id)}
                      className="cb-btn cb-btn-ink cb-btn-sm !h-7 !px-3 !text-[11px]"
                    >
                      <Sparkles className="h-3 w-3" />
                      {investigating
                        ? "Investigating..."
                        : grp.latest_report_id
                          ? "Re-run AI"
                          : "Investigate"}
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        )
      ) : events.length === 0 ? (
        <div className="flex min-h-[240px] flex-col items-center justify-center gap-2 rounded-[16px] border border-dashed border-[var(--cb-line-2)] p-6 text-center text-xs text-[var(--cb-muted)]">
          <p className="font-semibold text-[var(--cb-text)]">No sanitized log events match the active filters.</p>
          <p className="max-w-md">
            Enter a test case in the processor above, click a sample template, or clear chart filters to view ingested events.
          </p>
        </div>
      ) : (
        <ul className="sre-scroll flex max-h-[540px] flex-col gap-2 overflow-y-auto pr-1">
          {events.map((ev) => {
            const expanded = expandedIds.has(ev.event_id);
            const lvlClass =
              LEVEL_BADGE[ev.log_level.toUpperCase()] ?? SEV_BADGE[ev.severity];
            return (
              <li
                key={ev.event_id}
                className="rounded-[15px] bg-[var(--cb-glass-2)] p-3 shadow-[inset_0_0_0_1px_var(--cb-line)]"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span
                      className={`rounded-full px-2 py-0.5 font-mono text-[10px] font-bold uppercase ${lvlClass}`}
                    >
                      {ev.log_level}
                    </span>
                    <span
                      className={`rounded-full px-2 py-0.5 font-mono text-[10px] font-bold uppercase ${SEV_BADGE[ev.severity]}`}
                    >
                      {ev.severity}
                    </span>
                    <span className="font-mono text-[11px] font-semibold text-[var(--cb-primary-ink)]">
                      {ev.service} ({ev.environment})
                    </span>
                    <span className="rounded-full bg-[var(--cb-well)] px-2 py-0.5 font-mono text-[10px]">
                      {ev.error_type}
                    </span>
                    {(ev.trace_id || ev.request_id) && (
                      <span className="rounded-full bg-[var(--cb-well)] px-2 py-0.5 font-mono text-[10px]">
                        trace: {ev.trace_id || ev.request_id}
                      </span>
                    )}
                    {ev.redaction_count > 0 && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-[var(--cb-up-soft)] px-2 py-0.5 font-mono text-[10px] font-semibold text-[var(--cb-up)]">
                        <ShieldCheck className="h-3 w-3" />
                        {ev.redaction_count} redacted
                      </span>
                    )}
                  </div>
                  <span className="cb-faint font-mono text-[10px]">
                    {ev.occurred_at.replace("T", " ").replace("Z", " UTC")}
                  </span>
                </div>

                {/* Clean primary message without raw JSON/unnecessary noise */}
                <p className="mt-1.5 line-clamp-2 text-[12.5px] font-medium leading-snug">
                  {ev.message}
                </p>

                <div className="mt-2 flex flex-wrap items-center justify-between gap-2 border-t border-[var(--cb-line)] pt-1.5">
                  <button
                    type="button"
                    onClick={() => onSelectGroup(ev.group_id)}
                    className="font-mono text-[10.5px] font-semibold text-[var(--cb-primary-ink)] hover:underline"
                  >
                    Investigate Group {ev.group_id} →
                  </button>
                  <button
                    type="button"
                    onClick={() => toggleExpand(ev.event_id)}
                    className="cb-muted inline-flex items-center gap-1 font-mono text-[10.5px] hover:text-[var(--cb-text)]"
                  >
                    {expanded ? "Hide technical details" : "Technical details & stack trace"}
                    {expanded ? <ChevronUp className="h-3 w-3" /> : <ChevronDown className="h-3 w-3" />}
                  </button>
                </div>

                {expanded && (
                  <div className="mt-2 flex flex-col gap-2 rounded-[12px] bg-[var(--cb-well)] p-3 text-xs">
                    <dl className="grid grid-cols-2 gap-2 font-mono text-[10.5px] sm:grid-cols-4">
                      <div>
                        <dt className="cb-faint">EVENT ID</dt>
                        <dd className="truncate font-semibold">{ev.event_id}</dd>
                      </div>
                      <div>
                        <dt className="cb-faint">FINGERPRINT</dt>
                        <dd className="truncate font-semibold">{ev.fingerprint.slice(0, 14)}</dd>
                      </div>
                      <div>
                        <dt className="cb-faint">SOURCE</dt>
                        <dd className="truncate font-semibold">
                          {ev.source_file
                            ? `${ev.source_file}${ev.line_number ? `:${ev.line_number}` : ""}`
                            : "n/a"}
                        </dd>
                      </div>
                      <div>
                        <dt className="cb-faint">LANGUAGE / LATENCY</dt>
                        <dd className="font-semibold">
                          {ev.language}
                          {ev.latency_ms != null ? ` · ${ev.latency_ms}ms` : ""}
                        </dd>
                      </div>
                    </dl>
                    {ev.stack_trace ? (
                      <pre className="sre-scroll max-h-44 overflow-auto rounded-[10px] bg-[var(--cb-glass-2)] p-2.5 font-mono text-[10.5px] leading-relaxed whitespace-pre-wrap">
                        {ev.stack_trace}
                      </pre>
                    ) : (
                      <p className="cb-faint font-mono text-[10.5px]">
                        No stack trace attached to this event.
                      </p>
                    )}
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}

      <div className="flex items-center justify-between border-t border-[var(--cb-line)] pt-2 text-xs">
        <span className="cb-faint font-mono text-[11px]">
          Page {page + 1} · bounded ({pageSize} max per query)
        </span>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            disabled={page === 0}
            onClick={() => onPageChange(Math.max(0, page - 1))}
            className="cb-btn cb-btn-sm !h-7 !px-2.5"
          >
            <ChevronLeft className="h-3.5 w-3.5" />
            Prev
          </button>
          <button
            type="button"
            disabled={(viewMode === "groups" ? groups.length : events.length) < pageSize}
            onClick={() => onPageChange(page + 1)}
            className="cb-btn cb-btn-sm !h-7 !px-2.5"
          >
            Next
            <ChevronRight className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>
    </section>
  );
}
