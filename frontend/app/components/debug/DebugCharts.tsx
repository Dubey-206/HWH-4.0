"use client";

import { useMemo, useState } from "react";
import {
  Activity,
  BarChart3,
  CheckCircle2,
  Clock,
  FilterX,
  Layers,
  PieChart,
  Repeat,
  ShieldAlert,
  TrendingUp,
} from "lucide-react";
import { motion } from "motion/react";
import type {
  DebugAnalyticsResponse,
  DebugSeverity,
} from "../../lib/debugApi";
import { EXPO, InfoDot, Segmented } from "@/components/ui/corbel-sales-dashboard";

interface DebugChartsProps {
  analytics: DebugAnalyticsResponse | null;
  isLoading: boolean;
  activeSeverityFilter: string;
  activeLevelFilter: string;
  activeCategoryFilter: string;
  onFilterSeverity?: (severity: string) => void;
  onFilterLevel?: (level: string) => void;
  onFilterCategory?: (category: string) => void;
  onSelectGroup?: (groupId: string) => void;
}

const SEV_COLOR: Record<DebugSeverity, string> = {
  critical: "var(--cb-down)",
  high: "var(--cb-c4)",
  medium: "var(--cb-warn)",
  low: "var(--cb-c2)",
};

const LEVEL_COLOR: Record<string, string> = {
  Critical: "var(--cb-down)",
  Error: "var(--cb-c4)",
  Warning: "var(--cb-warn)",
  Info: "var(--cb-primary)",
  Debug: "var(--cb-sea)",
};

function EmptyChart({ message }: { message: string }) {
  return (
    <div className="flex min-h-[148px] items-center justify-center rounded-[14px] border border-dashed border-[var(--cb-line-2)] p-4 text-center text-xs text-[var(--cb-muted)]">
      {message}
    </div>
  );
}

interface DonutSlice {
  key: string;
  label: string;
  count: number;
  color: string;
}

function InteractiveDonutCard({
  analytics,
  activeSeverityFilter,
  activeLevelFilter,
  onFilterSeverity,
  onFilterLevel,
}: {
  analytics: DebugAnalyticsResponse | null;
  activeSeverityFilter: string;
  activeLevelFilter: string;
  onFilterSeverity?: (sev: string) => void;
  onFilterLevel?: (lvl: string) => void;
}) {
  const [donutMode, setDonutMode] = useState<"severity" | "level">("level");
  const [hoveredKey, setHoveredKey] = useState<string | null>(null);

  const slices: DonutSlice[] = useMemo(() => {
    if (donutMode === "severity") {
      return (analytics?.severity_breakdown ?? []).map((s) => ({
        key: s.severity,
        label: s.severity.charAt(0).toUpperCase() + s.severity.slice(1),
        count: s.count,
        color: SEV_COLOR[s.severity],
      }));
    }
    const levels = analytics?.level_breakdown ?? [];
    if (levels.length > 0) {
      return levels.map((l) => ({
        key: l.label,
        label: l.label,
        count: l.count,
        color: LEVEL_COLOR[l.label] ?? "var(--cb-primary)",
      }));
    }
    return (analytics?.severity_breakdown ?? []).map((s) => ({
      key: s.severity === "critical" ? "Critical" : s.severity === "medium" ? "Warning" : s.severity === "low" ? "Debug" : "Error",
      label: s.severity === "critical" ? "Critical" : s.severity === "medium" ? "Warning" : s.severity === "low" ? "Debug" : "Error",
      count: s.count,
      color: SEV_COLOR[s.severity],
    }));
  }, [analytics, donutMode]);

  const total = slices.reduce((acc, s) => acc + s.count, 0);
  const activeFilter = donutMode === "severity" ? activeSeverityFilter : activeLevelFilter;

  const radius = 44;
  const circumference = 2 * Math.PI * radius;
  let cumulative = 0;
  const segments = slices.map((s) => {
    const fraction = total > 0 ? s.count / total : 0;
    const strokeLen = fraction * circumference;
    const offset = cumulative;
    cumulative += strokeLen;
    return { ...s, fraction, strokeLen, offset };
  });

  const hoveredSlice = segments.find((s) => s.key === hoveredKey) ?? null;

  const handleToggleSlice = (key: string) => {
    if (donutMode === "severity") {
      onFilterSeverity?.(activeSeverityFilter === key ? "all" : key);
    } else {
      onFilterLevel?.(activeLevelFilter === key ? "all" : key);
    }
  };

  return (
    <article className="cb-pane flex min-h-[258px] flex-col gap-3 p-4">
      <header className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="flex items-center gap-1.5 text-[13.5px] font-semibold">
          <PieChart className="h-4 w-4 text-[var(--cb-down)]" aria-hidden="true" />
          Log Severity Distribution
          <InfoDot text="Interactive breakdown across ingested events. Click any segment or legend row to filter logs." />
        </h3>
        <div className="flex items-center gap-1.5">
          {activeFilter !== "all" && (
            <button
              type="button"
              onClick={() =>
                donutMode === "severity" ? onFilterSeverity?.("all") : onFilterLevel?.("all")
              }
              className="inline-flex items-center gap-1 rounded-full bg-[var(--cb-primary-soft)] px-2 py-0.5 font-mono text-[10px] font-semibold text-[var(--cb-primary-ink)]"
              title="Clear severity filter"
            >
              <FilterX className="h-3 w-3" />
              {activeFilter}
            </button>
          )}
          <Segmented<"level" | "severity">
            small
            label="Donut mode"
            value={donutMode}
            onChange={setDonutMode}
            items={[
              { id: "level", label: "Level" },
              { id: "severity", label: "Severity" },
            ]}
          />
        </div>
      </header>

      {total === 0 ? (
        <EmptyChart message="Severity and level distribution will appear once log events are ingested." />
      ) : (
        <div className="mt-auto grid grid-cols-[124px_minmax(0,1fr)] items-center gap-4">
          <div className="relative mx-auto flex h-[124px] w-[124px] items-center justify-center">
            <svg
              viewBox="0 0 112 112"
              className="h-full w-full -rotate-90"
              role="img"
              aria-label="Log severity donut chart"
            >
              <circle
                cx="56"
                cy="56"
                r={radius}
                fill="none"
                stroke="var(--cb-well)"
                strokeWidth="14"
              />
              {segments.map((seg) => {
                const isSelected = activeFilter === seg.key;
                const isDimmed = activeFilter !== "all" && !isSelected;
                return (
                  <circle
                    key={seg.key}
                    cx="56"
                    cy="56"
                    r={radius}
                    fill="none"
                    stroke={seg.color}
                    strokeWidth={hoveredKey === seg.key || isSelected ? 17 : 14}
                    strokeDasharray={`${seg.strokeLen} ${circumference}`}
                    strokeDashoffset={-seg.offset}
                    opacity={isDimmed ? 0.35 : 1}
                    className="cursor-pointer transition-all duration-200"
                    onMouseEnter={() => setHoveredKey(seg.key)}
                    onMouseLeave={() => setHoveredKey(null)}
                    onClick={() => handleToggleSlice(seg.key)}
                  />
                );
              })}
            </svg>
            <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
              <span className="font-mono text-lg font-bold leading-none">
                {hoveredSlice ? hoveredSlice.count : total}
              </span>
              <span className="cb-faint mt-0.5 font-mono text-[9.5px] uppercase">
                {hoveredSlice
                  ? `${Math.round(hoveredSlice.fraction * 100)}% ${hoveredSlice.label}`
                  : "events"}
              </span>
            </div>
          </div>

          <ul className="grid gap-1.5 text-xs">
            {segments.map((seg) => {
              const isSelected = activeFilter === seg.key;
              return (
                <li key={seg.key}>
                  <button
                    type="button"
                    onMouseEnter={() => setHoveredKey(seg.key)}
                    onMouseLeave={() => setHoveredKey(null)}
                    onClick={() => handleToggleSlice(seg.key)}
                    className={`flex w-full items-center justify-between gap-2 rounded-[10px] px-2 py-1 text-left transition-colors ${
                      isSelected
                        ? "bg-[var(--cb-primary-soft)] font-semibold text-[var(--cb-primary-ink)]"
                        : "hover:bg-[var(--cb-well)]"
                    }`}
                  >
                    <span className="inline-flex min-w-0 items-center gap-2">
                      <span
                        className="h-2.5 w-2.5 shrink-0 rounded-full"
                        style={{ background: seg.color }}
                      />
                      <span className="truncate">{seg.label}</span>
                    </span>
                    <span className="shrink-0 font-mono text-[11px] font-semibold">
                      {seg.count} ({Math.round(seg.fraction * 100)}%)
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </article>
  );
}

function ErrorTrendsLineCard({ analytics }: { analytics: DebugAnalyticsResponse | null }) {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  const series = useMemo(() => {
    const trend = analytics?.trend_timeline ?? [];
    if (trend.length > 0) return trend;
    return (analytics?.volume_timeline ?? []).map((b) => ({
      label: b.label,
      total: b.count,
      critical: 0,
      warning: 0,
    }));
  }, [analytics]);

  const maxVal = Math.max(1, ...series.map((p) => Math.max(p.total, p.critical, p.warning)));
  const width = 380;
  const height = 134;
  const padX = 24;
  const padY = 14;
  const plotW = width - padX * 2;
  const plotH = height - padY * 2;

  const coordX = (i: number) =>
    series.length <= 1 ? padX + plotW / 2 : padX + (i / (series.length - 1)) * plotW;
  const coordY = (v: number) => padY + plotH - (v / maxVal) * plotH;

  const buildPath = (getter: (p: (typeof series)[number]) => number) =>
    series
      .map((p, i) => `${i === 0 ? "M" : "L"}${coordX(i).toFixed(1)},${coordY(getter(p)).toFixed(1)}`)
      .join(" ");

  const activePoint = hoverIdx !== null ? series[hoverIdx] : series[series.length - 1];

  return (
    <article className="cb-pane flex min-h-[258px] flex-col gap-3 p-4">
      <header className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="flex items-center gap-1.5 text-[13.5px] font-semibold">
          <Activity className="h-4 w-4 text-[var(--cb-primary)]" aria-hidden="true" />
          Error Trends Over Time
          <InfoDot text="Actual timestamp-bucketed total, critical, and warning event counts." />
        </h3>
        <div className="flex items-center gap-2.5 font-mono text-[10px]">
          <span className="inline-flex items-center gap-1">
            <span className="h-2 w-2 rounded-full bg-[var(--cb-primary)]" />
            Total
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="h-2 w-2 rounded-full bg-[var(--cb-down)]" />
            Crit
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="h-2 w-2 rounded-full bg-[var(--cb-warn)]" />
            Warn
          </span>
        </div>
      </header>

      {series.length === 0 ? (
        <EmptyChart message="No timestamped error events recorded in the selected time range yet." />
      ) : (
        <div className="mt-auto flex flex-col gap-2">
          <div className="relative">
            <svg
              viewBox={`0 0 ${width} ${height}`}
              className="h-[136px] w-full overflow-visible"
              role="img"
              aria-label="Error trends over time line chart"
            >
              {[0, 0.5, 1].map((t) => {
                const y = padY + plotH * (1 - t);
                const labelVal = Math.round(maxVal * t);
                return (
                  <g key={t}>
                    <line
                      x1={padX}
                      x2={width - padX}
                      y1={y}
                      y2={y}
                      stroke="var(--cb-line)"
                      strokeDasharray="3 3"
                    />
                    <text
                      x={2}
                      y={y + 3}
                      fill="var(--cb-faint)"
                      fontSize="9"
                      fontFamily="var(--font-mono)"
                    >
                      {labelVal}
                    </text>
                  </g>
                );
              })}

              {series.length > 1 && (
                <>
                  <path
                    d={buildPath((p) => p.total)}
                    fill="none"
                    stroke="var(--cb-primary)"
                    strokeWidth="2.2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                  <path
                    d={buildPath((p) => p.critical)}
                    fill="none"
                    stroke="var(--cb-down)"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                  <path
                    d={buildPath((p) => p.warning)}
                    fill="none"
                    stroke="var(--cb-warn)"
                    strokeWidth="1.8"
                    strokeDasharray="4 2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </>
              )}

              {series.map((p, i) => {
                const cx = coordX(i);
                const isHover = hoverIdx === i;
                return (
                  <g key={`${p.label}-${i}`}>
                    {isHover && (
                      <line
                        x1={cx}
                        x2={cx}
                        y1={padY}
                        y2={padY + plotH}
                        stroke="var(--cb-line-2)"
                        strokeWidth="1"
                      />
                    )}
                    <circle
                      cx={cx}
                      cy={coordY(p.total)}
                      r={isHover || series.length === 1 ? 4.5 : 3}
                      fill="var(--cb-primary)"
                    />
                    {p.critical > 0 && (
                      <circle
                        cx={cx}
                        cy={coordY(p.critical)}
                        r={isHover || series.length === 1 ? 4 : 2.5}
                        fill="var(--cb-down)"
                      />
                    )}
                    {p.warning > 0 && (
                      <circle
                        cx={cx}
                        cy={coordY(p.warning)}
                        r={isHover || series.length === 1 ? 3.5 : 2.2}
                        fill="var(--cb-warn)"
                      />
                    )}
                    <rect
                      x={cx - Math.max(10, plotW / Math.max(2, series.length) / 2)}
                      y={0}
                      width={Math.max(20, plotW / Math.max(2, series.length))}
                      height={height}
                      fill="transparent"
                      className="cursor-crosshair"
                      onMouseEnter={() => setHoverIdx(i)}
                      onMouseLeave={() => setHoverIdx(null)}
                    />
                  </g>
                );
              })}
            </svg>

            <div className="mt-1 flex items-center justify-between gap-2 font-mono text-[10px] text-[var(--cb-faint)]">
              <span>{series[0]?.label}</span>
              {activePoint && (
                <span className="rounded-full bg-[var(--cb-well)] px-2.5 py-0.5 text-[var(--cb-text)]">
                  {activePoint.label} · {activePoint.total} total · {activePoint.critical} crit ·{" "}
                  {activePoint.warning} warn
                </span>
              )}
              <span>{series[series.length - 1]?.label}</span>
            </div>
          </div>
        </div>
      )}
    </article>
  );
}

function CategoryAnalysisCard({
  analytics,
  activeCategoryFilter,
  onFilterCategory,
}: {
  analytics: DebugAnalyticsResponse | null;
  activeCategoryFilter: string;
  onFilterCategory?: (cat: string) => void;
}) {
  const categories = analytics?.category_breakdown ?? [];
  const maxCat = Math.max(1, ...categories.map((c) => c.count));

  return (
    <article className="cb-pane flex min-h-[258px] flex-col gap-3 p-4">
      <header className="flex items-center justify-between gap-2">
        <h3 className="flex items-center gap-1.5 text-[13.5px] font-semibold">
          <BarChart3 className="h-4 w-4 text-[var(--cb-sea)]" aria-hidden="true" />
          Error Category Analysis
          <InfoDot text="Categories deterministically classified from normalized error types and messages. Click a category to inspect matching logs." />
        </h3>
        {activeCategoryFilter !== "all" ? (
          <button
            type="button"
            onClick={() => onFilterCategory?.("all")}
            className="inline-flex items-center gap-1 rounded-full bg-[var(--cb-primary-soft)] px-2 py-0.5 font-mono text-[10px] font-semibold text-[var(--cb-primary-ink)]"
          >
            <FilterX className="h-3 w-3" />
            Clear
          </button>
        ) : (
          <span className="cb-faint font-mono text-[11px]">{categories.length} active</span>
        )}
      </header>

      {categories.length === 0 ? (
        <EmptyChart message="No error categories classified yet. Ingest or enter a test case log above." />
      ) : (
        <ul className="mt-auto flex flex-col gap-2">
          {categories.slice(0, 6).map((c, idx) => {
            const isSelected = activeCategoryFilter === c.category;
            return (
              <li key={c.category}>
                <button
                  type="button"
                  onClick={() => onFilterCategory?.(isSelected ? "all" : c.category)}
                  className={`grid w-full gap-1 rounded-[10px] p-1.5 text-left transition-colors ${
                    isSelected
                      ? "bg-[var(--cb-primary-soft)]"
                      : "hover:bg-[var(--cb-well)]"
                  }`}
                >
                  <div className="flex items-center justify-between font-mono text-[11px]">
                    <span className="truncate font-semibold">{c.category}</span>
                    <span className="font-bold">{c.count}</span>
                  </div>
                  <div className="cb-well h-2 overflow-hidden rounded-full">
                    <motion.div
                      className="h-full rounded-full"
                      style={{
                        background: isSelected ? "var(--cb-primary)" : "var(--cb-sea)",
                      }}
                      initial={{ width: 0 }}
                      animate={{ width: `${Math.max(8, (c.count / maxCat) * 100)}%` }}
                      transition={{ duration: 0.5, ease: EXPO, delay: idx * 0.04 }}
                    />
                  </div>
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </article>
  );
}

export function DebugCharts({
  analytics,
  isLoading,
  activeSeverityFilter,
  activeLevelFilter,
  activeCategoryFilter,
  onFilterSeverity,
  onFilterLevel,
  onFilterCategory,
  onSelectGroup,
}: DebugChartsProps) {
  if (isLoading && !analytics) {
    return (
      <div className="grid grid-cols-1 gap-3.5 md:grid-cols-2 xl:grid-cols-3">
        {Array.from({ length: 6 }).map((_, i) => (
          <div key={i} className="cb-pane flex min-h-[244px] flex-col gap-3 p-4">
            <div className="cb-well h-4 w-40 animate-pulse rounded-full" />
            <div className="cb-well flex-1 animate-pulse rounded-[14px]" />
          </div>
        ))}
      </div>
    );
  }

  const services = analytics?.service_breakdown ?? [];
  const recurring = analytics?.recurring_patterns ?? [];
  const resolutions = analytics?.resolution_history ?? [];
  const invActivity = analytics?.investigation_activity ?? [];
  const lat = analytics?.latency_percentiles;
  const newVsRec = analytics?.new_vs_recurring ?? { new_count: 0, recurring_count: 0 };
  const outcomes = analytics?.outcome_breakdown ?? {
    worked_count: 0,
    worsened_count: 0,
    pending_count: 0,
  };

  const maxSvc = Math.max(1, ...services.map((s) => s.count));
  const maxRec = Math.max(1, ...recurring.map((r) => r.occurrence_count));
  const maxRes = Math.max(1, ...resolutions.map((r) => r.count));
  const maxInv = Math.max(1, ...invActivity.map((a) => a.count));
  const totalNewRec = newVsRec.new_count + newVsRec.recurring_count;
  const totalOutcomes = outcomes.worked_count + outcomes.worsened_count + outcomes.pending_count;

  return (
    <section
      aria-label="Live Debug Analytics"
      className="grid grid-cols-1 gap-3.5 md:grid-cols-2 xl:grid-cols-3"
    >
      {/* 1. Interactive Severity / Log-Level Donut Chart */}
      <InteractiveDonutCard
        analytics={analytics}
        activeSeverityFilter={activeSeverityFilter}
        activeLevelFilter={activeLevelFilter}
        onFilterSeverity={onFilterSeverity}
        onFilterLevel={onFilterLevel}
      />

      {/* 2. Error Trends Over Time Multi-Series Line Chart */}
      <ErrorTrendsLineCard analytics={analytics} />

      {/* 3. Interactive Error Category Analysis Horizontal Bar Chart */}
      <CategoryAnalysisCard
        analytics={analytics}
        activeCategoryFilter={activeCategoryFilter}
        onFilterCategory={onFilterCategory}
      />

      {/* 4. Errors by Application / Service */}
      <article className="cb-pane flex min-h-[224px] flex-col gap-3 p-4">
        <header className="flex items-center justify-between gap-2">
          <h3 className="flex items-center gap-1.5 text-[13.5px] font-semibold">
            <Layers className="h-4 w-4 text-[var(--cb-sea)]" aria-hidden="true" />
            Errors by Service
            <InfoDot text="Observed event counts by normalized service identifier." />
          </h3>
          <span className="cb-faint font-mono text-[11px]">{services.length} services</span>
        </header>
        {services.length === 0 ? (
          <EmptyChart message="No service error distribution recorded yet." />
        ) : (
          <ul className="flex flex-1 flex-col justify-center gap-2">
            {services.slice(0, 5).map((s) => (
              <li key={s.service} className="grid gap-1 text-xs">
                <div className="flex items-center justify-between font-mono text-[11px]">
                  <span className="truncate font-semibold">{s.service}</span>
                  <span className="cb-muted">{s.count}</span>
                </div>
                <div className="cb-well h-2 overflow-hidden rounded-full">
                  <div
                    className="h-full rounded-full bg-[var(--cb-sea)]"
                    style={{ width: `${Math.max(6, (s.count / maxSvc) * 100)}%` }}
                  />
                </div>
              </li>
            ))}
          </ul>
        )}
      </article>

      {/* 5. Recurring Patterns & Investigation Outcomes */}
      <article className="cb-pane flex min-h-[224px] flex-col gap-3 p-4">
        <header className="flex items-center justify-between gap-2">
          <h3 className="flex items-center gap-1.5 text-[13.5px] font-semibold">
            <Repeat className="h-4 w-4 text-[var(--cb-warn)]" aria-hidden="true" />
            Recurring Patterns & Outcomes
            <InfoDot text="Top recurring incident signatures paired with verified outcomes and MTTA/MTTR." />
          </h3>
          <span className="cb-faint font-mono text-[11px]">{totalNewRec} groups</span>
        </header>
        {totalOutcomes === 0 ? (
          <EmptyChart message="Recurring patterns and outcome metrics appear once incidents are grouped." />
        ) : (
          <div className="flex flex-1 flex-col justify-between gap-2.5">
            <div className="grid grid-cols-3 gap-1.5 font-mono text-xs">
              <div className="rounded-[11px] bg-[var(--cb-up-soft)] p-2 text-[var(--cb-up)]">
                <div className="text-[9.5px] font-bold">WORKED</div>
                <div className="text-base font-bold">{outcomes.worked_count}</div>
              </div>
              <div className="rounded-[11px] bg-[var(--cb-down-soft)] p-2 text-[var(--cb-down)]">
                <div className="text-[9.5px] font-bold">FAILED</div>
                <div className="text-base font-bold">{outcomes.worsened_count}</div>
              </div>
              <div className="cb-well rounded-[11px] p-2">
                <div className="cb-faint text-[9.5px] font-bold">OPEN</div>
                <div className="text-base font-bold">{outcomes.pending_count}</div>
              </div>
            </div>

            <div className="cb-well grid grid-cols-2 gap-2 rounded-[11px] p-2 font-mono text-[10.5px]">
              <div>
                <span className="cb-faint">MTTA: </span>
                <span className="font-bold">
                  {analytics?.mtta_minutes != null ? `${analytics.mtta_minutes}m` : "n/a"}
                </span>
              </div>
              <div>
                <span className="cb-faint">MTTR: </span>
                <span className="font-bold">
                  {analytics?.mttr_minutes != null ? `${analytics.mttr_minutes}m` : "n/a"}
                </span>
              </div>
            </div>

            {recurring.length > 0 && (
              <ul className="flex flex-col gap-1.5">
                {recurring.slice(0, 2).map((r) => (
                  <li key={r.group_id}>
                    <button
                      type="button"
                      onClick={() => onSelectGroup?.(r.group_id)}
                      className="flex w-full items-center justify-between gap-2 rounded-[10px] bg-[var(--cb-glass-2)] px-2.5 py-1.5 text-left text-xs hover:bg-[var(--cb-glass-3)]"
                    >
                      <span className="truncate font-semibold">{r.title}</span>
                      <span className="shrink-0 font-mono font-bold text-[var(--cb-warn)]">
                        {r.occurrence_count}×
                      </span>
                    </button>
                    <div className="cb-well mt-1 h-1 overflow-hidden rounded-full">
                      <div
                        className="h-full rounded-full bg-[var(--cb-warn)]"
                        style={{ width: `${Math.max(8, (r.occurrence_count / maxRec) * 100)}%` }}
                      />
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
      </article>

      {/* 6. Investigation Activity & Latency Telemetry */}
      <article className="cb-pane flex min-h-[224px] flex-col gap-3 p-4">
        <header className="flex items-center justify-between gap-2">
          <h3 className="flex items-center gap-1.5 text-[13.5px] font-semibold">
            <CheckCircle2 className="h-4 w-4 text-[var(--cb-primary)]" aria-hidden="true" />
            Investigation Pipeline Activity
            <InfoDot text="Real SQLite lifecycle stage transitions plus event latency percentiles when supplied." />
          </h3>
          <span className="cb-faint inline-flex items-center gap-1 font-mono text-[10.5px]">
            <Clock className="h-3 w-3" aria-hidden="true" />
            {lat && lat.sample_count > 0 ? `${lat.sample_count} samples` : "No latency data"}
          </span>
        </header>
        {invActivity.length === 0 ? (
          <EmptyChart message="Investigation stage metrics appear after ingesting or investigating errors." />
        ) : (
          <div className="flex flex-1 flex-col justify-between gap-2">
            <ul className="grid gap-1.5 text-xs">
              {invActivity.map((a) => (
                <li
                  key={a.label}
                  className="grid grid-cols-[126px_minmax(0,1fr)_28px] items-center gap-2"
                >
                  <span className="cb-muted truncate font-mono text-[10.5px]">{a.label}</span>
                  <div className="cb-well h-2 overflow-hidden rounded-full">
                    <div
                      className="h-full rounded-full bg-[var(--cb-primary)]"
                      style={{ width: `${Math.max(8, (a.count / maxInv) * 100)}%` }}
                    />
                  </div>
                  <span className="text-right font-mono text-[11px] font-semibold">{a.count}</span>
                </li>
              ))}
            </ul>
            {resolutions.length > 0 && (
              <div className="flex items-center gap-1.5 font-mono text-[10px]">
                <span className="cb-faint">Resolved:</span>
                {resolutions.slice(-3).map((r) => (
                  <span
                    key={r.label}
                    className="rounded-full bg-[var(--cb-up-soft)] px-2 py-0.5 text-[var(--cb-up)]"
                  >
                    {r.label.slice(5)}: {r.count}
                  </span>
                ))}
              </div>
            )}
            {lat && lat.sample_count > 0 ? (
              <div className="cb-well flex items-center justify-between rounded-[12px] px-3 py-1.5 font-mono text-[10.5px]">
                <span>p50: {lat.p50_ms ?? "—"}ms</span>
                <span>p95: {lat.p95_ms ?? "—"}ms</span>
                <span>p99: {lat.p99_ms ?? "—"}ms</span>
              </div>
            ) : (
              <div className="cb-faint flex items-center gap-1.5 rounded-[12px] bg-[var(--cb-well)] px-3 py-1.5 font-mono text-[10.5px]">
                <TrendingUp className="h-3 w-3" />
                Latency percentiles populate when events include `latency_ms`.
              </div>
            )}
          </div>
        )}
      </article>
    </section>
  );
}
