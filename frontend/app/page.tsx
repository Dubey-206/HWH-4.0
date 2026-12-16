"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Activity,
  Bell,
  Check,
  Copy,
  Database,
  ExternalLink,
  FileDiff,
  Globe,
  Layers,
  LayoutGrid,
  Moon,
  Play,
  RefreshCw,
  Search,
  Settings,
  Shield,
  Sun,
  Terminal,
  UploadCloud,
  Wifi,
  WifiOff,
  Zap,
} from "lucide-react";
import { AnimatePresence, MotionConfig, motion, useReducedMotion } from "motion/react";
import {
  api,
  type BusinessImpact,
  type CompareResponse,
  type DemoAlert,
  type DemoMode,
  type DemoStatusResponse,
  type LiveFeedIncident,
  type LiveFeedResponse,
  type MemoryCitation,
  type OutcomeResponse,
  type RunbookDocument,
  type RunbookDriftResponse,
} from "./lib/api";
import { AlertInput } from "./components/AlertInput";
import { CompareView } from "./components/CompareView";
import { MemoryPanel } from "./components/MemoryPanel";
import { OutcomeBar } from "./components/OutcomeBar";
import { DriftModal, DriftReportBody } from "./components/DriftModal";
import { DebugWorkspace } from "./components/debug/DebugWorkspace";
import {
  BACK,
  CORBEL_STYLE,
  Count,
  EXPO,
  Equaliser,
  KpiTile,
  Land,
  MiniBars,
  MiniRing,
  Odometer,
  PalettePicker,
  PillTabs,
  RiseTitle,
  Row,
  Segmented,
  SetCard,
  type CorbelPalette,
  type CorbelTheme,
} from "@/components/ui/corbel-sales-dashboard";

type AppView = "triage" | "debug" | "feed" | "drift" | "banks" | "settings";

const VIEW_TITLES: Record<AppView, string> = {
  triage: "Incident Triage",
  debug: "Live Debug Intelligence",
  feed: "Real-World Statuspage Feed",
  drift: "Runbook Drift Audit",
  banks: "Hindsight Memory Banks",
  settings: "Workspace Settings",
};

export default function DashboardPage() {
  const reduce = useReducedMotion();
  const rootRef = useRef<HTMLDivElement>(null);
  const mainRef = useRef<HTMLElement>(null);

  const [theme, setTheme] = useState<CorbelTheme>("light");
  const [palette, setPalette] = useState<CorbelPalette>("mono");
  const [view, setView] = useState<AppView>("triage");

  const [alerts, setAlerts] = useState<DemoAlert[]>([]);
  const [liveFeed, setLiveFeed] = useState<LiveFeedResponse | null>(null);
  const [runbook, setRunbook] = useState<RunbookDocument | null>(null);
  const [status, setStatus] = useState<DemoStatusResponse | null>(null);

  const [selectedAlertId, setSelectedAlertId] = useState<string | null>(null);
  const [selectedLiveFeedId, setSelectedLiveFeedId] = useState<string | null>(null);
  const [service, setService] = useState<string>("cloudflare-edge");
  const [logText, setLogText] = useState<string>("");
  const [businessImpact, setBusinessImpact] = useState<BusinessImpact | null>(null);

  const [compareResult, setCompareResult] = useState<CompareResponse | null>(null);
  const [citations, setCitations] = useState<MemoryCitation[]>([]);
  const [lastOutcome, setLastOutcome] = useState<OutcomeResponse | null>(null);

  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [isRecordingOutcome, setIsRecordingOutcome] = useState(false);
  const [isSwitchingMode, setIsSwitchingMode] = useState(false);
  const [isRefreshingFeed, setIsRefreshingFeed] = useState(false);
  const [isSyncingFeed, setIsSyncingFeed] = useState(false);
  const [feedSyncMessage, setFeedSyncMessage] = useState<string | null>(null);
  const [compareError, setCompareError] = useState<string | null>(null);
  const [announcement, setAnnouncement] = useState<string>("");

  const [isDriftOpen, setIsDriftOpen] = useState(false);
  const [isDriftLoading, setIsDriftLoading] = useState(false);
  const [driftData, setDriftData] = useState<RunbookDriftResponse | null>(null);
  const [driftError, setDriftError] = useState<string | null>(null);
  const [copiedDriftTab, setCopiedDriftTab] = useState(false);

  const [feedProviderFilter, setFeedProviderFilter] = useState<string>("all");
  const [feedQuery, setFeedQuery] = useState<string>("");
  const [bellOpen, setBellOpen] = useState(false);
  const [toasts, setToasts] = useState<{ id: number; text: string }[]>([]);

  const toast = useCallback((text: string) => {
    const id = Date.now() + Math.random();
    setToasts((t) => [...t.slice(-2), { id, text }]);
    window.setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 3000);
  }, []);

  const refreshStatus = useCallback(async () => {
    try {
      const nextStatus = await api.getStatus();
      setStatus(nextStatus);
    } catch {
      // Initial load error handled below
    }
  }, []);

  const loadLiveFeed = useCallback(async () => {
    setIsRefreshingFeed(true);
    try {
      const feed = await api.getLiveFeed("all", 16);
      setLiveFeed(feed);
      return feed;
    } catch {
      return null;
    } finally {
      setIsRefreshingFeed(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    async function bootstrap() {
      try {
        const [loadedAlerts, loadedRunbook, loadedStatus, loadedFeed] =
          await Promise.all([
            api.getAlerts(),
            api.getRunbook(),
            api.getStatus(),
            api.getLiveFeed("all", 16),
          ]);
        if (!active) return;

        setAlerts(loadedAlerts);
        setRunbook(loadedRunbook);
        setStatus(loadedStatus);
        setLiveFeed(loadedFeed);

        if (loadedFeed.incidents.length > 0) {
          const firstLive = loadedFeed.incidents[0];
          setSelectedLiveFeedId(firstLive.id);
          setSelectedAlertId(null);
          setService(firstLive.service);
          setLogText(firstLive.log_text);
          setBusinessImpact({
            revenue_at_risk_per_min: 0,
            affected_customers_per_min: 0,
            sla_tier: `${firstLive.provider} Statuspage (${firstLive.status.toUpperCase()})`,
            blast_radius: `${firstLive.service} — ${firstLive.title}`,
          });
        } else if (loadedAlerts.length > 0) {
          const first = loadedAlerts[0];
          setSelectedAlertId(first.id);
          setService(first.service);
          setLogText(first.log_text);
          setBusinessImpact(first.business_impact);
        }
      } catch (err) {
        if (!active) return;
        setCompareError(
          err instanceof Error
            ? `Failed to connect to RunbookDrift API: ${err.message}`
            : "Failed to connect to RunbookDrift API."
        );
      }
    }
    bootstrap();
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!bellOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setBellOpen(false);
    };
    const onDown = (e: PointerEvent) => {
      if (!(e.target as HTMLElement).closest("[data-cb-bell]")) setBellOpen(false);
    };
    window.addEventListener("keydown", onKey);
    window.addEventListener("pointerdown", onDown);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("pointerdown", onDown);
    };
  }, [bellOpen]);

  const setThemeTo = useCallback(
    (next: CorbelTheme, btn?: HTMLElement | null) => {
      if (next === theme) return;
      const flip = () => {
        if (rootRef.current) rootRef.current.dataset.theme = next;
        setTheme(next);
      };
      const doc = document as Document & {
        startViewTransition?: (cb: () => void) => { ready: Promise<void> };
      };
      if (!doc.startViewTransition || reduce || !btn) {
        flip();
        return;
      }
      const r = btn.getBoundingClientRect();
      const x = r.left + r.width / 2;
      const y = r.top + r.height / 2;
      const end = Math.hypot(
        Math.max(x, window.innerWidth - x),
        Math.max(y, window.innerHeight - y)
      );
      doc
        .startViewTransition(flip)
        .ready.then(() => {
          document.documentElement.animate(
            {
              clipPath: [
                `circle(0px at ${x}px ${y}px)`,
                `circle(${end}px at ${x}px ${y}px)`,
              ],
            },
            {
              duration: 620,
              easing: "cubic-bezier(.65,0,.35,1)",
              pseudoElement: "::view-transition-new(root)",
            }
          );
        })
        .catch(() => {
          /* decorative */
        });
    },
    [reduce, theme]
  );

  const runDriftAudit = useCallback(async () => {
    setIsDriftLoading(true);
    setDriftError(null);
    try {
      const res = await api.detectDrift(
        "checkout-api",
        runbook?.runbook_id ?? "RUNBOOK-CHK-04"
      );
      setDriftData(res);
      setAnnouncement(
        `Runbook drift analysis complete: score ${res.drift_score} out of 100.`
      );
      toast(`Drift audit complete (${res.drift_score}/100)`);
    } catch (err) {
      setDriftError(
        err instanceof Error ? err.message : "Failed to analyze runbook drift."
      );
    } finally {
      setIsDriftLoading(false);
    }
  }, [runbook?.runbook_id, toast]);

  const go = useCallback(
    (nextView: AppView) => {
      setView(nextView);
      setBellOpen(false);
      mainRef.current?.scrollTo({ top: 0 });
      if (nextView === "drift" && !driftData && !isDriftLoading) {
        void runDriftAudit();
      }
    },
    [driftData, isDriftLoading, runDriftAudit]
  );

  const handleSelectPreset = (alert: DemoAlert) => {
    setSelectedAlertId(alert.id);
    setSelectedLiveFeedId(null);
    setService(alert.service);
    setLogText(alert.log_text);
    setBusinessImpact(alert.business_impact);
    setCompareError(null);
    setAnnouncement(`Loaded preset alert ${alert.id}: ${alert.title}`);
  };

  const handleSelectLiveIncident = (inc: LiveFeedIncident) => {
    setSelectedLiveFeedId(inc.id);
    setSelectedAlertId(null);
    setService(inc.service);
    setLogText(inc.log_text);
    setBusinessImpact({
      revenue_at_risk_per_min: 0,
      affected_customers_per_min: 0,
      sla_tier: `${inc.provider} Statuspage (${inc.status.toUpperCase()})`,
      blast_radius: `${inc.service} — ${inc.title}`,
    });
    setCompareError(null);
    setAnnouncement(`Loaded live ${inc.provider} incident: ${inc.title}`);
  };

  const handleRefreshLiveFeed = async () => {
    const feed = await loadLiveFeed();
    if (feed) {
      const msg = `Refreshed ${feed.incidents.length} real-world incidents (${feed.source}).`;
      setAnnouncement(msg);
      toast(msg);
    }
  };

  const handleSyncLiveFeed = async () => {
    if (!liveFeed || liveFeed.incidents.length === 0) return;
    setIsSyncingFeed(true);
    setFeedSyncMessage(null);
    try {
      const resolved = liveFeed.incidents
        .filter((i) => i.status === "resolved")
        .slice(0, 4);
      const batch = resolved.length > 0 ? resolved : liveFeed.incidents.slice(0, 3);
      const res = await api.ingestLiveFeed(batch);
      setFeedSyncMessage(res.message);
      setCitations((prev) => [...res.new_citations, ...prev].slice(0, 12));
      setAnnouncement(res.message);
      toast(`Synced ${res.ingested_count} incidents → Hindsight`);
      await refreshStatus();
    } catch (err) {
      setFeedSyncMessage(
        err instanceof Error ? err.message : "Failed to sync feed to Hindsight."
      );
    } finally {
      setIsSyncingFeed(false);
    }
  };

  const handleLogChange = (value: string) => {
    setLogText(value);
    const matched = alerts.find((a) => a.log_text.trim() === value.trim());
    if (matched) {
      setSelectedAlertId(matched.id);
      setSelectedLiveFeedId(null);
      setBusinessImpact(matched.business_impact);
    } else {
      setSelectedAlertId(null);
    }
  };

  const handleAnalyze = async (override?: {
    service: string;
    logText: string;
    alertId?: string | null;
  }) => {
    const targetSvc = override?.service ?? service;
    const targetLog = override?.logText ?? logText;
    const targetAlert = override ? override.alertId : selectedAlertId;

    setIsAnalyzing(true);
    setCompareError(null);
    setLastOutcome(null);
    try {
      const res = await api.compareIncident({
        service: targetSvc,
        alert_id: targetAlert ?? undefined,
        runbook_id: runbook?.runbook_id ?? "RUNBOOK-CHK-04",
        log_text: targetLog,
      });
      setCompareResult(res);
      setCitations(res.memory_citations);
      setBusinessImpact(res.business_impact);
      setService(res.service);
      setAnnouncement(
        `Parallel triage completed for ${res.service}. Hindsight blocked ${res.hindsight.blocked_actions.length} actions and cited ${res.memory_citations.length} memories.`
      );
      toast(
        `Triage complete: ${res.hindsight.blocked_actions.length} blocked · ${res.memory_citations.length} cited`
      );
      await refreshStatus();
    } catch (err) {
      setCompareError(
        err instanceof Error ? err.message : "Failed to run parallel triage."
      );
    } finally {
      setIsAnalyzing(false);
    }
  };

  const handleRecordOutcome = async (
    outcome: "worked" | "worsened",
    actionTaken: string,
    notes: string
  ) => {
    setIsRecordingOutcome(true);
    try {
      const res = await api.recordOutcome({
        run_id: compareResult?.run_id ?? null,
        alert_id: selectedAlertId ?? selectedLiveFeedId ?? null,
        service,
        action_taken: actionTaken,
        outcome,
        resolution_minutes: outcome === "worked" ? 3 : null,
        notes: notes.trim() || null,
      });
      setLastOutcome(res);
      setCitations(res.memory_citations);
      setAnnouncement(res.message);
      toast(
        outcome === "worked"
          ? "Retained verified fix to Hindsight"
          : "Retained negative guardrail block"
      );
      await refreshStatus();
    } catch (err) {
      setCompareError(
        err instanceof Error ? err.message : "Failed to retain incident outcome."
      );
    } finally {
      setIsRecordingOutcome(false);
    }
  };

  const handleToggleMode = async (nextMode: DemoMode) => {
    setIsSwitchingMode(true);
    try {
      const updated = await api.setMode(nextMode);
      setStatus(updated);
      setCompareError(null);
      await loadLiveFeed();
      setAnnouncement(`Switched demo mode to ${nextMode.toUpperCase()}.`);
      toast(`Mode switched to ${nextMode.toUpperCase()}`);
    } catch (err) {
      setCompareError(
        err instanceof Error ? err.message : "Failed to switch mode."
      );
    } finally {
      setIsSwitchingMode(false);
    }
  };

  const handleOpenDrift = async () => {
    setIsDriftOpen(true);
    await runDriftAudit();
  };

  const activeMode = status?.mode ?? "cached";
  const availableServices = (status?.banks ?? [])
    .filter((b) => b.startsWith("service:"))
    .map((b) => b.slice("service:".length));
  const defaultOutcomeAction =
    compareResult?.hindsight.verified_fix.commands[0] ??
    `Apply verified mitigation on ${service}`;

  const filteredFeed = useMemo(() => {
    const items = liveFeed?.incidents ?? [];
    return items.filter((item) => {
      const matchesProvider =
        feedProviderFilter === "all" ||
        item.provider.toLowerCase() === feedProviderFilter.toLowerCase();
      const q = feedQuery.trim().toLowerCase();
      const matchesQ =
        !q ||
        `${item.provider} ${item.service} ${item.title} ${item.timeline_summary}`
          .toLowerCase()
          .includes(q);
      return matchesProvider && matchesQ;
    });
  }, [feedProviderFilter, feedQuery, liveFeed?.incidents]);

  const blockedCount = compareResult?.hindsight.blocked_actions.length ?? 0;
  const serviceCitationCount = citations.filter(
    (c) => c.bank_id !== "postmortem_playbook"
  ).length;
  const citationCoverage = citations.length
    ? serviceCitationCount / citations.length
    : 0.6;

  const dockButtons = [
    {
      id: "triage" as const,
      label: "Incident Triage",
      icon: LayoutGrid,
      onClick: () => go("triage"),
      current: view === "triage",
    },
    {
      id: "debug" as const,
      label: "Live Debug",
      icon: Terminal,
      onClick: () => go("debug"),
      current: view === "debug",
    },
    {
      id: "feed" as const,
      label: "Live Statuspage",
      icon: Globe,
      onClick: () => go("feed"),
      current: view === "feed",
      count: liveFeed?.incidents.length,
    },
    {
      id: "drift" as const,
      label: "Runbook Drift",
      icon: FileDiff,
      onClick: () => go("drift"),
      current: view === "drift",
    },
    {
      id: "banks" as const,
      label: "Memory Banks",
      icon: Database,
      onClick: () => go("banks"),
      current: view === "banks",
    },
    {
      id: "settings" as const,
      label: "Settings",
      icon: Settings,
      onClick: () => go("settings"),
      current: view === "settings",
    },
  ];

  return (
    <MotionConfig reducedMotion="user">
      <div
        ref={rootRef}
        data-theme={theme}
        data-palette={palette}
        className="cb relative isolate w-full min-w-0 overflow-x-clip lg:h-[100dvh] lg:overflow-hidden"
      >
        <style>{CORBEL_STYLE}</style>
        <div
          className="cb-mesh pointer-events-none fixed inset-0 -z-10 overflow-hidden lg:absolute"
          aria-hidden="true"
        >
          <i />
          <i />
          <i />
        </div>

        <div className="sr-only" aria-live="polite" aria-atomic="true">
          {announcement}
        </div>

        <div className="relative mx-auto flex w-full max-w-[106rem] flex-col lg:h-full">
          {/* Floating Corbel Dock (left on desktop, bottom bar on mobile) */}
          <div className="fixed inset-x-0 bottom-[max(12px,env(safe-area-inset-bottom))] z-40 flex justify-center lg:absolute lg:inset-x-auto lg:bottom-0 lg:left-5 lg:top-0 lg:items-center">
            <motion.nav
              aria-label="SRE Navigation"
              data-cb-bell=""
              className="relative flex gap-1 rounded-full bg-[var(--cb-dock)] p-1.5 text-[var(--cb-on-dock)] shadow-[0_20px_40px_-18px_rgba(10,20,30,.5)] lg:flex-col lg:p-2 [.cb[data-theme=dark]_&]:shadow-[inset_0_0_0_1px_var(--cb-line),0_20px_40px_-18px_rgba(0,0,0,.6)] [.cb[data-theme=dark]_&]:backdrop-blur-[18px]"
              initial={{ opacity: 0, scale: 0.9 }}
              animate={{ opacity: 1, scale: 1 }}
              transition={{ duration: 0.7, ease: EXPO, delay: 0.1 }}
            >
              {dockButtons.map((b) => (
                <button
                  key={b.id}
                  type="button"
                  onClick={b.onClick}
                  aria-label={b.label}
                  aria-current={b.current ? "page" : undefined}
                  className="cb-dock-btn"
                >
                  <b.icon size={18} aria-hidden="true" />
                  {b.count ? (
                    <span className="absolute right-px top-0.5 h-[18px] min-w-[18px] rounded-full bg-[var(--cb-coral)] px-[5px] text-center text-[11px] font-bold leading-[18px] text-[#14202a]">
                      {b.count}
                    </span>
                  ) : null}
                  <span className="cb-tipr">{b.label}</span>
                </button>
              ))}

              <span
                className="mx-1 my-2.5 w-px bg-white/15 lg:mx-2.5 lg:my-1 lg:h-px lg:w-auto"
                aria-hidden="true"
              />

              <button
                type="button"
                onClick={() => setBellOpen((o) => !o)}
                aria-label="System Activity"
                aria-expanded={bellOpen}
                aria-haspopup="dialog"
                className="cb-dock-btn"
              >
                <Bell size={18} aria-hidden="true" />
                {(status?.live_retains_count ?? 0) > 0 && (
                  <span
                    className="absolute right-[11px] top-[10px] h-2 w-2 rounded-full bg-[var(--cb-mint)] shadow-[0_0_0_2px_var(--cb-dock)]"
                    aria-hidden="true"
                  />
                )}
                <span className="cb-tipr">Activity</span>
              </button>

              <button
                type="button"
                onClick={(e) =>
                  setThemeTo(theme === "dark" ? "light" : "dark", e.currentTarget)
                }
                aria-label={
                  theme === "dark"
                    ? "Switch to light theme"
                    : "Switch to dark theme"
                }
                className="cb-dock-btn"
              >
                <motion.span
                  key={theme}
                  className="inline-flex"
                  initial={{ opacity: 0, scale: 0.8 }}
                  animate={{ opacity: 1, scale: 1 }}
                  transition={{ duration: 0.45, ease: BACK }}
                >
                  {theme === "dark" ? (
                    <Sun size={18} aria-hidden="true" />
                  ) : (
                    <Moon size={18} aria-hidden="true" />
                  )}
                </motion.span>
                <span className="cb-tipr">Theme</span>
              </button>

              <AnimatePresence>
                {bellOpen && (
                  <div className="absolute bottom-[calc(100%+10px)] left-1/2 w-[min(360px,calc(100vw-24px))] -translate-x-1/2 lg:bottom-auto lg:left-[calc(100%+14px)] lg:top-1/2 lg:translate-x-0 lg:-translate-y-1/2">
                    <motion.div
                      role="dialog"
                      aria-label="Hindsight System Activity"
                      className="cb-float overflow-hidden rounded-[22px] text-[var(--cb-text)]"
                      initial={{ opacity: 0, scale: 0.95, y: 8 }}
                      animate={{ opacity: 1, scale: 1, y: 0 }}
                      exit={{ opacity: 0, scale: 0.97, y: 4, transition: { duration: 0.15 } }}
                      transition={{ duration: 0.35, ease: BACK }}
                    >
                      <div className="flex items-center justify-between border-b border-[var(--cb-line)] px-4 py-3.5">
                        <b className="text-sm font-bold">Hindsight Telemetry</b>
                        <span className="rounded-full bg-[var(--cb-primary-soft)] px-2 py-0.5 font-mono text-[10.5px] font-bold text-[var(--cb-primary-ink)]">
                          {activeMode.toUpperCase()}
                        </span>
                      </div>
                      <ul className="m-0 list-none p-0 text-xs">
                        <li className="flex items-center gap-3 border-b border-[var(--cb-line)] px-4 py-3">
                          <span className="cb-well grid h-8 w-8 place-items-center rounded-full text-[var(--cb-primary)]">
                            <Activity size={15} />
                          </span>
                          <div>
                            <p className="font-semibold">
                              {status?.total_runs ?? 0} parallel triages executed
                            </p>
                            <small className="cb-faint">
                              Groq primary: {status?.groq_model ?? "openai/gpt-oss-120b"}
                            </small>
                          </div>
                        </li>
                        <li className="flex items-center gap-3 border-b border-[var(--cb-line)] px-4 py-3">
                          <span className="cb-well grid h-8 w-8 place-items-center rounded-full text-[var(--cb-up)]">
                            <Zap size={15} />
                          </span>
                          <div>
                            <p className="font-semibold">
                              {status?.live_retains_count ?? 0} live outcomes retained
                            </p>
                            <small className="cb-faint">
                              {status?.last_outcome_at ?? "No live outcomes yet"}
                            </small>
                          </div>
                        </li>
                        <li className="flex items-center gap-3 px-4 py-3">
                          <span className="cb-well grid h-8 w-8 place-items-center rounded-full text-[var(--cb-sea)]">
                            <Layers size={15} />
                          </span>
                          <div>
                            <p className="font-semibold">
                              {status?.banks.length ?? 11} Hindsight memory banks
                            </p>
                            <small className="cb-faint">
                              Offline cache: {status?.cache_ready ? "READY" : "MISSING"}
                            </small>
                          </div>
                        </li>
                      </ul>
                    </motion.div>
                  </div>
                )}
              </AnimatePresence>
            </motion.nav>
          </div>

          {/* Top Bar */}
          <motion.header
            className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3.5 px-4 pb-3 pt-4 sm:px-6 lg:grid-cols-[auto_1fr_auto] lg:gap-5 lg:pb-4 lg:pl-[104px] lg:pr-7 lg:pt-[20px]"
            initial={{ opacity: 0, y: -10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.7, ease: EXPO }}
          >
            <button
              type="button"
              onClick={() => go("triage")}
              className="inline-flex min-w-0 items-center gap-2.5 rounded-[14px] text-left"
            >
              <span className="grid h-10 w-10 flex-none place-items-center rounded-[13px] bg-[var(--cb-pill)] text-[var(--cb-on-pill)]">
                <Shield className="h-5 w-5" aria-hidden="true" />
              </span>
              <span className="grid min-w-0 leading-[1.2]">
                <b className="truncate text-[17px] font-bold tracking-[-0.02em]">
                  RunbookDrift
                </b>
                <small className="cb-muted whitespace-nowrap text-xs max-xl:hidden">
                  Hindsight Memory SRE · Read-Only
                </small>
              </span>
            </button>

            <div className="hidden min-w-0 justify-self-center lg:block">
              <PillTabs<AppView>
                variant="ink"
                label="Primary views"
                value={view}
                onSelect={go}
                items={[
                  { id: "triage", label: "Incident Triage" },
                  { id: "debug", label: "Live Debug" },
                  {
                    id: "feed",
                    label: "Live Statuspage",
                    count: liveFeed?.incidents.length,
                  },
                  { id: "drift", label: "Drift Audit" },
                  {
                    id: "banks",
                    label: "Memory Banks",
                    count: status?.banks.length,
                  },
                  { id: "settings", label: "Settings" },
                ]}
              />
            </div>

            <div className="flex flex-wrap items-center gap-2 justify-self-end">
              <div
                role="group"
                aria-label="Runtime execution mode"
                className="cb-well inline-grid grid-cols-2 rounded-full p-[3px]"
              >
                <button
                  type="button"
                  disabled={isSwitchingMode}
                  onClick={() => handleToggleMode("cached")}
                  aria-pressed={activeMode === "cached"}
                  className={`inline-flex h-7 items-center gap-1 rounded-full px-2.5 font-mono text-[11px] font-bold transition-colors ${
                    activeMode === "cached"
                      ? "bg-[var(--cb-pill)] text-[var(--cb-on-pill)]"
                      : "cb-muted hover:text-[var(--cb-text)]"
                  }`}
                >
                  <WifiOff className="h-3 w-3" aria-hidden="true" />
                  CACHED
                </button>
                <button
                  type="button"
                  disabled={isSwitchingMode}
                  onClick={() => handleToggleMode("live")}
                  aria-pressed={activeMode === "live"}
                  className={`inline-flex h-7 items-center gap-1 rounded-full px-2.5 font-mono text-[11px] font-bold transition-colors ${
                    activeMode === "live"
                      ? "bg-[var(--cb-up)] text-white"
                      : "cb-muted hover:text-[var(--cb-text)]"
                  }`}
                >
                  <Wifi className="h-3 w-3" aria-hidden="true" />
                  LIVE
                </button>
              </div>

              <button
                type="button"
                onClick={handleOpenDrift}
                className="cb-btn cb-btn-sm !bg-[var(--cb-down-soft)] !text-[var(--cb-down)] !shadow-[inset_0_0_0_1px_var(--cb-down)]"
              >
                <FileDiff className="h-3.5 w-3.5" aria-hidden="true" />
                <span className="max-sm:hidden">Detect Runbook Drift</span>
                <span className="sm:hidden">Drift Diff</span>
              </button>
            </div>
          </motion.header>

          {/* Main Scrollable Workspace */}
          <main
            ref={mainRef}
            className="cb-scroll min-w-0 flex-1 px-4 pb-[120px] sm:px-6 lg:overflow-y-auto lg:pb-10 lg:pl-[104px] lg:pr-7"
          >
            {/* Section Page Head */}
            <div className="mb-4 flex min-h-11 flex-wrap items-center gap-x-6 gap-y-2.5">
              <RiseTitle key={view} text={VIEW_TITLES[view]} />
              <p className="cb-muted text-[12.5px] max-md:hidden">
                Negative learning guardrails · Parallel Stateless vs. Hindsight · Live retain() & reflect()
              </p>
              <div
                className="ml-auto inline-flex h-[34px] items-center gap-2 rounded-full bg-[var(--cb-mint)] pl-3 pr-3.5 text-[12.5px] font-semibold text-[#14202a] [.cb[data-palette=mono][data-theme=dark]_&]:bg-[var(--cb-glass-2)] [.cb[data-palette=mono][data-theme=dark]_&]:text-[var(--cb-text)] [.cb[data-palette=mono]:not([data-theme=dark])_&]:shadow-[inset_0_0_0_1px_var(--cb-line)]"
                title="Active Hindsight mode and runs"
              >
                <span
                  className="cb-ping relative h-[7px] w-[7px] rounded-full bg-current"
                  aria-hidden="true"
                />
                <span>
                  {activeMode === "live"
                    ? status?.hindsight_configured
                      ? "Hindsight LIVE"
                      : status?.groq_configured
                        ? "Groq LIVE · Snapshot Memory"
                        : "LIVE (Keys Missing)"
                    : "Snapshot READY"}
                </span>
                <span className="opacity-70">·</span>
                <Odometer value={status?.total_runs ?? 0} />
                <span className="font-medium max-sm:hidden">runs</span>
              </div>
            </div>

            <AnimatePresence mode="wait" initial={false}>
              {/* TAB 1: INCIDENT TRIAGE */}
              {view === "triage" && (
                <motion.div
                  key="triage"
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -8, transition: { duration: 0.18 } }}
                  transition={{ duration: 0.4, ease: EXPO }}
                  className="flex flex-col gap-4"
                >
                  {/* Corbel 4-Tile KPI Strip */}
                  <section
                    aria-label="Incident Impact & Hindsight Metrics"
                    className="grid grid-cols-2 gap-3.5 xl:grid-cols-4"
                  >
                    <KpiTile
                      i={0}
                      tone="sky"
                      label="Revenue at risk"
                      tip="Estimated revenue exposed per minute for the active service."
                      value={businessImpact?.revenue_at_risk_per_min ?? 0}
                      format={(n) => `$${Math.round(n).toLocaleString("en-US")}/m`}
                      deltaLabel={businessImpact?.sla_tier ?? "Select incident"}
                      more={`Target: service:${service}`}
                    >
                      <MiniBars values={[12, 18, 24]} />
                    </KpiTile>

                    <KpiTile
                      i={1}
                      tone="mint"
                      label="Impacted users"
                      tip="Estimated affected customers per minute across blast radius."
                      value={businessImpact?.affected_customers_per_min ?? 0}
                      format={(n) => `${Math.round(n).toLocaleString("en-US")}/m`}
                      deltaLabel={
                        businessImpact?.blast_radius
                          ? businessImpact.blast_radius.slice(0, 34)
                          : "No active blast radius"
                      }
                      more="Open live Statuspage feed"
                      onMore={() => go("feed")}
                    >
                      <Equaliser
                        values={[0.35, 0.55, 0.45, 0.72, 0.64, 0.82, 0.75]}
                      />
                    </KpiTile>

                    <KpiTile
                      i={2}
                      tone="lemon"
                      label="Hindsight citations"
                      tip="Memories recalled across service:{service} and postmortem_playbook."
                      value={citations.length}
                      format={(n) => `${Math.round(n)}`}
                      deltaLabel={`${serviceCitationCount} service · ${citations.length - serviceCitationCount} playbook`}
                      more="Inspect memory banks"
                      onMore={() => go("banks")}
                    >
                      <MiniRing share={citationCoverage} />
                    </KpiTile>

                    <KpiTile
                      i={3}
                      tone="coral"
                      label="Blocked guardrails"
                      tip="Dangerous runbook or textbook commands blocked by negative learning."
                      value={blockedCount}
                      format={(n) => `${Math.round(n)}`}
                      deltaLabel={
                        compareResult
                          ? `${compareResult.hindsight.latency_ms}ms · ${compareResult.mode.toUpperCase()}`
                          : "Awaiting parallel triage"
                      }
                      more="Audit RUNBOOK-CHK-04 drift"
                      onMore={handleOpenDrift}
                    >
                      <MiniBars
                        values={[
                          Math.max(1, blockedCount),
                          Math.max(2, citations.length),
                          Math.max(1, status?.live_retains_count ?? 1),
                        ]}
                      />
                    </KpiTile>
                  </section>

                  {/* 3-Column Incident Response Grid */}
                  <div className="grid grid-cols-1 gap-3.5 lg:grid-cols-[minmax(300px,360px)_minmax(0,1fr)_minmax(290px,350px)]">
                    <div className="min-w-0">
                      <AlertInput
                        alerts={alerts}
                        liveFeed={liveFeed}
                        availableServices={availableServices}
                        selectedAlertId={selectedAlertId}
                        selectedLiveFeedId={selectedLiveFeedId}
                        service={service}
                        logText={logText}
                        runbook={runbook}
                        businessImpact={businessImpact}
                        isAnalyzing={isAnalyzing}
                        isRefreshingFeed={isRefreshingFeed}
                        isSyncingFeed={isSyncingFeed}
                        feedSyncMessage={feedSyncMessage}
                        onSelectPreset={handleSelectPreset}
                        onSelectLiveIncident={handleSelectLiveIncident}
                        onRefreshLiveFeed={handleRefreshLiveFeed}
                        onSyncLiveFeed={handleSyncLiveFeed}
                        onServiceChange={setService}
                        onLogChange={handleLogChange}
                        onAnalyze={() => handleAnalyze()}
                      />
                    </div>

                    <div className="flex min-w-0 flex-col gap-3.5">
                      <CompareView
                        result={compareResult}
                        isAnalyzing={isAnalyzing}
                        errorMessage={compareError}
                      />
                      <OutcomeBar
                        service={service}
                        defaultAction={defaultOutcomeAction}
                        disabled={isAnalyzing}
                        isSubmitting={isRecordingOutcome}
                        lastOutcome={lastOutcome}
                        onRecordOutcome={handleRecordOutcome}
                      />
                    </div>

                    <div className="min-w-0">
                      <MemoryPanel
                        citations={citations}
                        service={service}
                        banks={status?.banks ?? []}
                        lastOutcomeAt={status?.last_outcome_at}
                      />
                    </div>
                  </div>
                </motion.div>
              )}

              {/* TAB 1B: LIVE DEBUG INTELLIGENCE */}
              {view === "debug" && (
                <motion.div
                  key="debug"
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -8, transition: { duration: 0.18 } }}
                  transition={{ duration: 0.4, ease: EXPO }}
                >
                  <DebugWorkspace onToast={toast} />
                </motion.div>
              )}

              {/* TAB 2: LIVE STATUSPAGE FEED */}
              {view === "feed" && (
                <motion.div
                  key="feed"
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -8, transition: { duration: 0.18 } }}
                  transition={{ duration: 0.4, ease: EXPO }}
                  className="flex flex-col gap-4"
                >
                  <div className="flex flex-wrap items-center gap-2.5">
                    <Segmented<string>
                      small
                      label="Provider filter"
                      value={feedProviderFilter}
                      onChange={setFeedProviderFilter}
                      items={[
                        { id: "all", label: "All" },
                        { id: "GitHub", label: "GitHub" },
                        { id: "Cloudflare", label: "Cloudflare" },
                        { id: "Supabase", label: "Supabase" },
                        { id: "Vercel", label: "Vercel" },
                      ]}
                    />

                    <label className="relative min-w-[200px] flex-1 sm:max-w-[300px]">
                      <span className="sr-only">Search Statuspage incidents</span>
                      <Search
                        size={15}
                        className="cb-faint pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2"
                      />
                      <input
                        className="cb-input !rounded-full !pl-9 text-xs"
                        placeholder="Filter provider, service, or symptom..."
                        value={feedQuery}
                        onChange={(e) => setFeedQuery(e.target.value)}
                      />
                    </label>

                    <div className="ml-auto flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={handleRefreshLiveFeed}
                        disabled={isRefreshingFeed}
                        className="cb-btn cb-btn-sm"
                      >
                        <RefreshCw
                          className={`h-3.5 w-3.5 ${isRefreshingFeed ? "animate-spin" : ""}`}
                        />
                        Fetch Feeds
                      </button>
                      <button
                        type="button"
                        onClick={handleSyncLiveFeed}
                        disabled={isSyncingFeed || filteredFeed.length === 0}
                        className="cb-btn cb-btn-ink cb-btn-sm"
                      >
                        <UploadCloud className="h-3.5 w-3.5" />
                        {isSyncingFeed ? "Syncing..." : "Sync → Hindsight"}
                      </button>
                    </div>
                  </div>

                  <Land i={1} className="cb-pane overflow-hidden" label="Statuspage Incidents">
                    <div className="cb-scroll overflow-x-auto">
                      <table className="w-full border-collapse text-[13px]">
                        <thead>
                          <tr className="cb-muted bg-[var(--cb-surface-2)] text-left text-xs">
                            <th className="border-b border-[var(--cb-line)] py-3 pl-5 pr-3 font-semibold">
                              Provider
                            </th>
                            <th className="border-b border-[var(--cb-line)] px-3 py-3 font-semibold">
                              Incident & Timeline
                            </th>
                            <th className="border-b border-[var(--cb-line)] px-3 py-3 font-semibold max-md:hidden">
                              Bank
                            </th>
                            <th className="border-b border-[var(--cb-line)] px-3 py-3 font-semibold">
                              Status
                            </th>
                            <th className="border-b border-[var(--cb-line)] py-3 pl-3 pr-5 text-right font-semibold">
                              Action
                            </th>
                          </tr>
                        </thead>
                        <tbody>
                          {filteredFeed.map((inc) => (
                            <tr
                              key={inc.id}
                              className="cb-row border-b border-[var(--cb-line)] last:border-b-0"
                            >
                              <td className="whitespace-nowrap py-3 pl-5 pr-3 font-mono text-xs font-bold text-[var(--cb-primary-ink)]">
                                {inc.provider}
                              </td>
                              <td className="px-3 py-3">
                                <div className="font-semibold">{inc.title}</div>
                                <div className="cb-muted line-clamp-1 text-xs">
                                  {inc.timeline_summary}
                                </div>
                              </td>
                              <td className="whitespace-nowrap px-3 py-3 font-mono text-xs max-md:hidden">
                                service:{inc.service}
                              </td>
                              <td className="whitespace-nowrap px-3 py-3">
                                <span
                                  className={`rounded-full px-2.5 py-0.5 font-mono text-[10.5px] font-bold uppercase ${
                                    inc.status === "resolved"
                                      ? "bg-[var(--cb-up-soft)] text-[var(--cb-up)]"
                                      : "bg-[var(--cb-down-soft)] text-[var(--cb-down)]"
                                  }`}
                                >
                                  {inc.status}
                                </span>
                              </td>
                              <td className="whitespace-nowrap py-3 pl-3 pr-5 text-right">
                                <div className="inline-flex items-center gap-1.5">
                                  {inc.shortlink && (
                                    <a
                                      href={inc.shortlink}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      className="cb-btn cb-btn-sm !px-2.5"
                                      aria-label={`Open ${inc.provider} status page`}
                                    >
                                      <ExternalLink className="h-3.5 w-3.5" />
                                    </a>
                                  )}
                                  <button
                                    type="button"
                                    onClick={() => {
                                      handleSelectLiveIncident(inc);
                                      go("triage");
                                      void handleAnalyze({
                                        service: inc.service,
                                        logText: inc.log_text,
                                        alertId: null,
                                      });
                                    }}
                                    className="cb-btn cb-btn-ink cb-btn-sm"
                                  >
                                    <Play className="h-3 w-3 fill-current" />
                                    Triage
                                  </button>
                                </div>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </Land>
                </motion.div>
              )}

              {/* TAB 3: RUNBOOK DRIFT AUDIT */}
              {view === "drift" && (
                <motion.div
                  key="drift"
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -8, transition: { duration: 0.18 } }}
                  transition={{ duration: 0.4, ease: EXPO }}
                  className="flex flex-col gap-4"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2.5">
                    <p className="cb-muted text-xs">
                      Auditing <code className="font-mono font-semibold">RUNBOOK-CHK-04</code> via Hindsight{" "}
                      <code className="font-mono font-semibold">areflect()</code>
                    </p>
                    <div className="flex gap-2">
                      {driftData && (
                        <button
                          type="button"
                          onClick={async () => {
                            try {
                              await navigator.clipboard.writeText(
                                driftData.patched_markdown
                              );
                              setCopiedDriftTab(true);
                              toast("Copied patched runbook markdown");
                              setTimeout(() => setCopiedDriftTab(false), 1800);
                            } catch {
                              // ignore
                            }
                          }}
                          className="cb-btn cb-btn-sm"
                        >
                          {copiedDriftTab ? (
                            <>
                              <Check className="h-3.5 w-3.5" />
                              Copied Markdown
                            </>
                          ) : (
                            <>
                              <Copy className="h-3.5 w-3.5" />
                              Copy Patched Runbook
                            </>
                          )}
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={runDriftAudit}
                        disabled={isDriftLoading}
                        className="cb-btn cb-btn-ink cb-btn-sm"
                      >
                        <RefreshCw
                          className={`h-3.5 w-3.5 ${isDriftLoading ? "animate-spin" : ""}`}
                        />
                        Re-run reflect() Audit
                      </button>
                    </div>
                  </div>
                  <DriftReportBody
                    isLoading={isDriftLoading}
                    drift={driftData}
                    errorMessage={driftError}
                  />
                </motion.div>
              )}

              {/* TAB 4: MEMORY BANKS */}
              {view === "banks" && (
                <motion.div
                  key="banks"
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -8, transition: { duration: 0.18 } }}
                  transition={{ duration: 0.4, ease: EXPO }}
                  className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(320px,420px)]"
                >
                  <div className="flex flex-col gap-4">
                    <SetCard
                      title="Dual Memory Bank Topology"
                      sub="Episodic per-service banks paired with cross-service postmortem_playbook."
                    >
                      <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 xl:grid-cols-3">
                        {(status?.banks ?? []).map((bank) => {
                          const isPlaybook = bank === "postmortem_playbook";
                          return (
                            <div
                              key={bank}
                              className={`rounded-[16px] p-3.5 ${
                                isPlaybook
                                  ? "bg-[var(--cb-sea-soft)] text-[var(--cb-sea)]"
                                  : "bg-[var(--cb-glass-2)] shadow-[inset_0_0_0_1px_var(--cb-line)]"
                              }`}
                            >
                              <div className="flex items-center justify-between gap-2">
                                <span className="font-mono text-xs font-bold">
                                  {bank}
                                </span>
                                <span className="rounded-full bg-[var(--cb-glass-3)] px-2 py-0.5 font-mono text-[10px] font-semibold">
                                  {isPlaybook ? "PLAYBOOK" : "EPISODIC"}
                                </span>
                              </div>
                              <p className="cb-muted mt-1.5 text-[11.5px]">
                                {isPlaybook
                                  ? "Cross-service SRE guardrails & real postmortems."
                                  : "Service symptoms, blocked commands & verified fixes."}
                              </p>
                            </div>
                          );
                        })}
                      </div>
                    </SetCard>
                  </div>

                  <MemoryPanel
                    citations={citations}
                    service={service}
                    banks={status?.banks ?? []}
                    lastOutcomeAt={status?.last_outcome_at}
                  />
                </motion.div>
              )}

              {/* TAB 5: WORKSPACE SETTINGS (Theme, 4 Palettes, Runtime Mode) */}
              {view === "settings" && (
                <motion.div
                  key="settings"
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -8, transition: { duration: 0.18 } }}
                  transition={{ duration: 0.4, ease: EXPO }}
                  className="grid gap-4"
                >
                  <SetCard
                    i={0}
                    title="Appearance & Corbel Palettes"
                    sub="Applies immediately across all RunbookDrift panels."
                  >
                    <Row
                      title="Theme"
                      desc="Switch between light glassmorphism and dark NOC mode."
                    >
                      <Segmented<CorbelTheme>
                        items={[
                          { id: "light", label: "Light" },
                          { id: "dark", label: "Dark" },
                        ]}
                        value={theme}
                        label="Theme"
                        onChange={(t) =>
                          setThemeTo(
                            t,
                            document.activeElement instanceof HTMLElement
                              ? document.activeElement
                              : null
                          )
                        }
                      />
                    </Row>
                    <div className="border-t border-[var(--cb-line)] pt-4">
                      <Row
                        id="cb-set-pal"
                        title="Colour palette"
                        desc="Status colours (blocked vs verified) keep their meaning in every palette."
                      >
                        <PalettePicker value={palette} onChange={setPalette} />
                      </Row>
                    </div>
                  </SetCard>

                  <SetCard
                    i={1}
                    title="Hindsight & Groq Runtime"
                    sub="Inspect backend credential readiness and switch execution mode."
                  >
                    <Row
                      title="Execution Mode"
                      desc="CACHED uses frozen prompt hashes and Hindsight snapshots; LIVE calls Hindsight Cloud & Groq."
                    >
                      <Segmented<DemoMode>
                        items={[
                          { id: "cached", label: "CACHED" },
                          { id: "live", label: "LIVE" },
                        ]}
                        value={activeMode}
                        label="Demo mode"
                        onChange={handleToggleMode}
                      />
                    </Row>
                    <div className="grid gap-3 border-t border-[var(--cb-line)] pt-4 sm:grid-cols-2 lg:grid-cols-4">
                      <div className="cb-well rounded-[14px] p-3">
                        <div className="cb-faint text-[11px] font-semibold">
                          Hindsight Key
                        </div>
                        <div className="mt-1 font-mono text-xs font-bold">
                          {status?.hindsight_configured ? "CONFIGURED" : "MISSING (.env)"}
                        </div>
                      </div>
                      <div className="cb-well rounded-[14px] p-3">
                        <div className="cb-faint text-[11px] font-semibold">
                          Groq API Key
                        </div>
                        <div className="mt-1 font-mono text-xs font-bold">
                          {status?.groq_configured ? "CONFIGURED" : "MISSING (.env)"}
                        </div>
                      </div>
                      <div className="cb-well rounded-[14px] p-3">
                        <div className="cb-faint text-[11px] font-semibold">
                          Primary / Fallback Model
                        </div>
                        <div className="mt-1 truncate font-mono text-xs font-bold">
                          {status?.groq_model ?? "openai/gpt-oss-120b"}
                        </div>
                      </div>
                      <div className="cb-well rounded-[14px] p-3">
                        <div className="cb-faint text-[11px] font-semibold">
                          Offline Snapshot Cache
                        </div>
                        <div className="mt-1 font-mono text-xs font-bold">
                          {status?.cache_ready ? "READY (13 entries)" : "NOT READY"}
                        </div>
                      </div>
                    </div>
                  </SetCard>
                </motion.div>
              )}
            </AnimatePresence>
          </main>
        </div>

        {/* Corbel Floating Sheet for Runbook Drift Audit */}
        <DriftModal
          isOpen={isDriftOpen}
          isLoading={isDriftLoading}
          drift={driftData}
          errorMessage={driftError}
          onClose={() => setIsDriftOpen(false)}
        />

        {/* Corbel Toasts */}
        <div
          className="pointer-events-none fixed inset-x-3 bottom-[92px] z-[90] grid justify-items-center gap-2 lg:bottom-[18px]"
          role="status"
          aria-live="polite"
        >
          <AnimatePresence>
            {toasts.map((t) => (
              <motion.div
                key={t.id}
                layout
                className="pointer-events-auto flex max-w-[min(420px,calc(100vw-36px))] items-center gap-2.5 rounded-full bg-[var(--cb-pill)] py-2.5 pl-2.5 pr-4 text-[13px] font-semibold text-[var(--cb-on-pill)] shadow-[var(--cb-shadow-pop)]"
                initial={{ opacity: 0, y: 16, scale: 0.96 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: 8, scale: 0.98, transition: { duration: 0.2 } }}
                transition={{ duration: 0.45, ease: BACK }}
              >
                <span className="grid h-[26px] w-[26px] flex-none place-items-center rounded-full bg-[var(--cb-mint)] text-[#14202a] shadow-[inset_0_0_0_1px_rgba(0,0,0,.08)]">
                  <Check size={14} strokeWidth={2.4} aria-hidden="true" />
                </span>
                {t.text}
              </motion.div>
            ))}
          </AnimatePresence>
        </div>
      </div>
    </MotionConfig>
  );
}
