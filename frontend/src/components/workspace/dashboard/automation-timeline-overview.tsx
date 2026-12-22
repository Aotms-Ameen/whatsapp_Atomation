"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import {
  Activity,
  BarChart3,
  Calendar,
  ChevronDown,
  ChevronUp,
  FileText,
  Inbox,
  Megaphone,
  MessageSquare,
  PlugZap,
  Plus,
  RefreshCw,
  Send,
  SlidersHorizontal,
  Sparkles,
  Target,
  Workflow,
  Zap,
} from "lucide-react";

import { useAccess } from "@/components/workspace/access-provider";
import {
  fetchOverview,
  fetchReport,
  syncAnalytics,
  type AnalyticsOverview,
  type AnalyticsReport,
} from "@/features/analytics/api";
import { fetchTasks, type FollowUpTask } from "@/features/crm/api";
import { useOnboardingProgress } from "@/hooks/use-onboarding-progress";
import { useWhatsAppStatus } from "@/hooks/use-whatsapp-status";
import { cn } from "@/lib/utils";
import { AnalyticsSectionsSkeleton } from "./overview-analytics-sections";
import { money } from "./spend-card";

/** Code-split & lazy-loaded analytics graphs, flowchart, and tables. */
const LazyOverviewAnalyticsSections = dynamic(
  () =>
    import("./overview-analytics-sections").then(
      (mod) => mod.OverviewAnalyticsSections,
    ),
  {
    ssr: false,
    loading: () => <AnalyticsSectionsSkeleton />,
  },
);

type FilterCategory =
  | "all"
  | "broadcasts"
  | "automations"
  | "templates"
  | "leads"
  | "webhooks"
  | "ai";

const FILTER_PILLS: { key: FilterCategory; label: string }[] = [
  { key: "broadcasts", label: "Broadcasts" },
  { key: "automations", label: "Automations" },
  { key: "templates", label: "Templates" },
  { key: "leads", label: "Leads" },
  { key: "webhooks", label: "Webhooks" },
  { key: "ai", label: "AI Replies" },
];

const TOP_TABS = [
  { key: "dynamics", label: "Live Dynamics", icon: Activity, href: null },
  { key: "inbox", label: "Inbox", icon: Inbox, href: "/workspace/inbox" },
  {
    key: "campaigns",
    label: "Campaigns",
    icon: Megaphone,
    href: "/workspace/campaigns",
  },
  {
    key: "templates",
    label: "Templates",
    icon: FileText,
    href: "/workspace/templates",
  },
  { key: "leads", label: "Leads", icon: Target, href: "/workspace/crm" },
  {
    key: "analytics",
    label: "Analytics",
    icon: BarChart3,
    href: "/workspace/analytics",
  },
] as const;

const POLL_INTERVAL_MS = 60_000;

/**
 * Full-screen WhatsApp Automation Timeline Overview powered by 100% real-time
 * Meta & CRM data, shimmer skeleton loaders, and IntersectionObserver + dynamic
 * lazy loading for below-the-fold charts and tables.
 */
export function AutomationTimelineOverview({
  firstName,
  userEmail,
}: {
  firstName: string;
  userEmail: string;
}) {
  const { modules } = useAccess();
  const whatsapp = useWhatsAppStatus();
  const onboarding = useOnboardingProgress();

  const [overview, setOverview] = useState<AnalyticsOverview | null>(null);
  const [report, setReport] = useState<AnalyticsReport | null>(null);
  const [tasks, setTasks] = useState<FollowUpTask[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [activeFilters, setActiveFilters] = useState<FilterCategory[]>([
    "broadcasts",
    "automations",
    "templates",
  ]);
  const [activeWindow, setActiveWindow] = useState<"recent" | "current">(
    "current",
  );
  const [selectedMonthKey, setSelectedMonthKey] = useState<string | null>(null);

  // Lazy-mount trigger for below-the-fold analytics sections
  const analyticsAnchorRef = useRef<HTMLDivElement | null>(null);
  const [analyticsVisible, setAnalyticsVisible] = useState(false);

  const canAnalytics = modules?.includes("analytics") ?? false;
  const canInbox = modules?.includes("inbox") ?? false;

  useEffect(() => {
    const el = analyticsAnchorRef.current;
    if (!el || analyticsVisible) return;

    if (typeof IntersectionObserver === "undefined") {
      setAnalyticsVisible(true);
      return;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setAnalyticsVisible(true);
          observer.disconnect();
        }
      },
      { rootMargin: "220px" },
    );

    observer.observe(el);
    return () => observer.disconnect();
  }, [analyticsVisible]);

  // Initial fetch + real-time 60s background refresh while tab is visible
  useEffect(() => {
    if (modules === null) return;
    let active = true;

    const loadAll = async (isInitial: boolean) => {
      if (isInitial) setLoading(true);
      try {
        const [ov, rep, tsk] = await Promise.all([
          canAnalytics ? fetchOverview().catch(() => null) : Promise.resolve(null),
          canAnalytics ? fetchReport({}).catch(() => null) : Promise.resolve(null),
          canInbox ? fetchTasks("mine").catch(() => null) : Promise.resolve(null),
        ]);
        if (!active) return;
        if (ov) setOverview(ov);
        if (rep) setReport(rep);
        if (tsk) setTasks(tsk.tasks ?? []);
      } finally {
        if (active && isInitial) setLoading(false);
      }
    };

    void loadAll(true);

    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") {
        void loadAll(false);
      }
    }, POLL_INTERVAL_MS);

    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [modules, canAnalytics, canInbox]);

  const handleRefresh = async () => {
    if (!canAnalytics || refreshing) return;
    setRefreshing(true);
    try {
      const [nextOverview, nextReport, nextTasks] = await Promise.all([
        fetchOverview(true),
        fetchReport({}).catch(() => null),
        canInbox ? fetchTasks("mine").catch(() => null) : Promise.resolve(null),
      ]);
      setOverview(nextOverview);
      if (nextReport) setReport(nextReport);
      if (nextTasks) setTasks(nextTasks.tasks ?? []);
    } catch {
      // Keep last good reading
    } finally {
      setRefreshing(false);
    }
  };

  const handleSyncMeta = async () => {
    if (!canAnalytics || syncing) return;
    setSyncing(true);
    try {
      await syncAnalytics();
      const [nextOverview, nextReport] = await Promise.all([
        fetchOverview(true),
        fetchReport({}).catch(() => null),
      ]);
      setOverview(nextOverview);
      if (nextReport) setReport(nextReport);
    } catch {
      // Keep last good reading
    } finally {
      setSyncing(false);
    }
  };

  const toggleFilter = (key: FilterCategory) => {
    setActiveFilters((prev) =>
      prev.includes(key) ? prev.filter((item) => item !== key) : [...prev, key],
    );
  };

  // Live metrics from Meta / Supabase
  const sent = overview?.totals?.sent ?? 0;
  const delivered = overview?.totals?.delivered ?? 0;
  const inbound = overview?.totals?.inbound ?? 0;
  const deliveryRate =
    overview?.totals?.deliveryRate != null
      ? Math.round(overview.totals.deliveryRate * 100)
      : 0;

  const spendTotal = useMemo(() => {
    if (!overview?.pricing) return null;
    let sum = 0;
    let priced = false;
    for (const row of overview.pricing) {
      if (row.cost !== null) {
        sum += row.cost;
        priced = true;
      }
    }
    return priced ? sum : null;
  }, [overview]);

  // Real-time monthly scrubber derived from overview.monthly or report.months
  const liveMonths = useMemo(() => {
    if (overview?.monthly && overview.monthly.length > 0) {
      return overview.monthly.slice(-7).map((pt) => {
        const dt = new Date(pt.start);
        return {
          key: pt.start,
          label: dt.toLocaleDateString(undefined, { month: "short" }),
          year: dt.getFullYear(),
          sent: pt.sent,
          delivered: pt.delivered,
        };
      });
    }

    if (report?.months && report.months.length > 0) {
      return report.months.slice(-7).map((m) => {
        const [yr, mo] = m.month.split("-").map(Number);
        const dt = new Date(yr || new Date().getFullYear(), (mo || 1) - 1, 1);
        return {
          key: m.month,
          label: dt.toLocaleDateString(undefined, { month: "short" }),
          year: dt.getFullYear(),
          sent: m.sent,
          delivered: m.delivered,
        };
      });
    }

    // Fallback to the actual last 7 calendar months with 0 count until Meta responds
    const now = new Date();
    return Array.from({ length: 7 }, (_, i) => {
      const dt = new Date(now.getFullYear(), now.getMonth() - (6 - i), 1);
      return {
        key: `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, "0")}`,
        label: dt.toLocaleDateString(undefined, { month: "short" }),
        year: dt.getFullYear(),
        sent: 0,
        delivered: 0,
      };
    });
  }, [overview, report]);

  const logYear =
    liveMonths[liveMonths.length - 1]?.year ?? new Date().getFullYear();

  const selectedMonth = selectedMonthKey
    ? liveMonths.find((m) => m.key === selectedMonthKey) ?? null
    : null;

  const statusText =
    whatsapp.state === "live"
      ? "Live & Active"
      : whatsapp.state === "pending"
        ? "Awaiting Meta"
        : whatsapp.state === "error"
          ? "Needs Attention"
          : "Not Connected";

  const businessLabel =
    whatsapp.number?.verifiedName ||
    whatsapp.number?.businessName ||
    firstName;

  const businessSub = whatsapp.number?.display || userEmail;

  const initials = businessLabel
    .split(/[\s@._-]+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() ?? "")
    .join("");

  // Split real daily series into Period I & Period II
  const daily = overview?.daily ?? [];
  const midpoint = Math.floor(daily.length / 2);
  const firstHalf = daily.slice(0, midpoint);
  const secondHalf = daily.slice(midpoint);

  const period1Sent = firstHalf.reduce((acc, d) => acc + d.sent, 0);
  const period1Delivered = firstHalf.reduce((acc, d) => acc + d.delivered, 0);
  const period2Sent = selectedMonth
    ? selectedMonth.sent
    : secondHalf.reduce((acc, d) => acc + d.sent, 0);
  const period2Delivered = selectedMonth
    ? selectedMonth.delivered
    : secondHalf.reduce((acc, d) => acc + d.delivered, 0);

  const period1Rate =
    period1Sent > 0 ? Math.round((period1Delivered / period1Sent) * 100) : 0;
  const period2Rate =
    period2Sent > 0 ? Math.round((period2Delivered / period2Sent) * 100) : 0;
  const rateDelta = period2Rate - period1Rate;

  const activeTemplatesCount =
    report?.totals?.templates ?? report?.templates.length ?? 0;

  const showBroadcasts =
    activeFilters.length === 0 || activeFilters.includes("broadcasts");
  const showAutomations =
    activeFilters.length === 0 || activeFilters.includes("automations");
  const showTemplates =
    activeFilters.length === 0 || activeFilters.includes("templates");
  const showLeads =
    activeFilters.length === 0 || activeFilters.includes("leads");
  const showWebhooks =
    activeFilters.length === 0 || activeFilters.includes("webhooks");

  const leadChips =
    tasks.length > 0
      ? tasks.slice(0, 3).map((t) => ({
          id: t.id,
          label: t.title,
          href: `/workspace/inbox?conversation=${encodeURIComponent(t.conversationId)}`,
        }))
      : onboarding.steps.map((s) => ({
          id: s.title,
          label: s.title,
          href: s.href,
        }));

  const syncedClock = overview?.syncedAt
    ? new Date(overview.syncedAt).toLocaleTimeString(undefined, {
        hour: "2-digit",
        minute: "2-digit",
      })
    : null;

  return (
    <div className="flex min-h-[calc(100dvh-5.75rem)] flex-col overflow-hidden rounded-[1.85rem] border border-slate-200/80 bg-white/80 text-slate-900 shadow-[0_14px_40px_-24px_rgba(15,23,42,0.16)] backdrop-blur-xl">
      {/* ================= TOP WHITE-TRANSPARENT HEADER & CURVED TAB ================= */}
      <div className="relative flex flex-wrap items-center justify-between gap-3 border-b border-slate-200/70 bg-slate-50/75 pt-1.5 backdrop-blur-md">
        <div className="relative flex items-center gap-3 rounded-t-[1.5rem] bg-white px-4 py-3 pr-8 text-slate-900 sm:px-5">
          <button
            type="button"
            onClick={handleRefresh}
            disabled={refreshing}
            title={syncedClock ? `Last synced ${syncedClock} — click to refresh` : "Refresh live Meta data"}
            aria-label="Refresh live Meta data"
            className="grid size-9 shrink-0 place-items-center rounded-full border border-slate-200/80 bg-slate-50 text-slate-800 shadow-2xs transition hover:border-orange-300 hover:bg-orange-50 hover:text-orange-600"
          >
            <RefreshCw
              className={cn("size-4", refreshing && "animate-spin")}
            />
          </button>
          <div>
            <h1 className="text-[19px] font-semibold tracking-[-0.02em] text-slate-900 sm:text-[22px]">
              WhatsApp Automation
            </h1>
            {syncedClock ? (
              <p className="text-[10.5px] font-medium text-slate-400">
                Live · synced {syncedClock}
              </p>
            ) : null}
          </div>

          <span
            aria-hidden="true"
            className="pointer-events-none absolute -right-6 bottom-0 hidden size-6 sm:block"
            style={{
              background:
                "radial-gradient(circle at 100% 0, transparent 23.5px, #ffffff 24px)",
            }}
          />
        </div>

        {/* Right pill navigation tabs */}
        <div className="flex flex-wrap items-center gap-1.5 px-3 pb-2.5">
          {TOP_TABS.map((tab) => {
            const isCurrent = tab.href === null;
            const PillIcon = tab.icon;

            if (isCurrent) {
              return (
                <span
                  key={tab.key}
                  className="inline-flex h-9 items-center gap-2 rounded-full bg-linear-to-r from-[#f97316] to-[#ea580c] px-4 text-[12.5px] font-semibold text-white shadow-[0_6px_16px_-6px_rgba(249,115,22,0.65)]"
                >
                  <PillIcon className="size-3.5" aria-hidden="true" />
                  {tab.label}
                </span>
              );
            }

            return (
              <Link
                key={tab.key}
                href={tab.href}
                className="inline-flex h-9 items-center gap-1.5 rounded-full border border-slate-200/80 bg-white/80 px-3.5 text-[12.5px] font-medium text-slate-700 transition hover:border-blue-300/80 hover:bg-white hover:text-blue-700"
              >
                <PillIcon className="size-3.5 opacity-75" aria-hidden="true" />
                {tab.label}
              </Link>
            );
          })}
        </div>
      </div>

      {/* ================= MAIN WHITE / WHITE-TRANSPARENT CANVAS ================= */}
      <div className="flex flex-1 flex-col justify-between bg-white/90">
        {/* ----- HERO PROFILE + LIVE KPI STRIP + FILTER PILLS ----- */}
        <div className="grid grid-cols-1 gap-5 px-5 pt-5 pb-6 lg:grid-cols-12 lg:items-center lg:px-7">
          <Link
            href="/workspace/whatsapp"
            className="group flex items-center gap-4 rounded-[1.5rem] border border-slate-200/80 bg-slate-50/75 p-3.5 pr-5 transition hover:border-blue-300/70 hover:bg-white hover:shadow-sm lg:col-span-4"
          >
            <div className="relative grid size-15 shrink-0 place-items-center rounded-2xl bg-linear-to-br from-[#2f6fed] to-[#1a3365] text-[18px] font-bold text-white shadow-sm">
              {initials || "WA"}
              <span
                aria-hidden="true"
                className={cn(
                  "absolute -bottom-1 -right-1 size-3.5 rounded-full ring-2 ring-white",
                  whatsapp.state === "live"
                    ? "bg-emerald-500"
                    : whatsapp.state === "pending"
                      ? "bg-amber-400"
                      : "bg-slate-400",
                )}
              />
            </div>
            <div className="min-w-0 flex-1">
              <p className="text-[11px] font-medium text-slate-500">
                WhatsApp Business · {onboarding.done}/{onboarding.total} ready
              </p>
              <p className="mt-0.5 truncate text-[16px] font-semibold text-slate-900 group-hover:text-blue-700">
                {businessLabel}
              </p>
              <p className="truncate text-[12px] text-slate-500">
                {businessSub}
              </p>
            </div>
          </Link>

          {/* Right: 5 KPI Readouts (with Shimmer Skeletons while loading) */}
          <div className="space-y-4 lg:col-span-8">
            {loading && !overview ? (
              <div
                aria-hidden="true"
                className="grid grid-cols-2 gap-4 sm:grid-cols-5"
              >
                {[0, 1, 2, 3, 4].map((i) => (
                  <div key={i} className="space-y-2">
                    <div className="h-3 w-16 animate-pulse rounded bg-slate-200/80" />
                    <div className="h-6 w-20 animate-pulse rounded-md bg-slate-200" />
                  </div>
                ))}
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-4 sm:grid-cols-5">
                <div>
                  <p className="text-[11px] font-medium text-slate-500">
                    Connection
                  </p>
                  <p className="mt-0.5 truncate text-[18px] font-semibold tracking-tight text-slate-900">
                    {statusText}
                  </p>
                </div>
                <div>
                  <p className="text-[11px] font-medium text-slate-500">
                    Messages Sent
                  </p>
                  <p className="mt-0.5 text-[21px] font-semibold tracking-tight text-slate-900 tabular-nums">
                    {overview?.totals ? fmt(sent) : "—"}
                    <span className="ml-1 text-[12px] font-normal text-slate-500">
                      msg
                    </span>
                  </p>
                </div>
                <div>
                  <p className="text-[11px] font-medium text-slate-500">
                    Delivered / In
                  </p>
                  <p className="mt-0.5 text-[21px] font-semibold tracking-tight text-slate-900 tabular-nums">
                    {overview?.totals ? fmt(delivered) : "—"}
                    <span className="text-[13px] font-normal text-slate-500">
                      /{overview?.totals ? fmt(inbound) : "—"}
                    </span>
                  </p>
                </div>
                <div>
                  <p className="text-[11px] font-medium text-slate-500">
                    Delivery Rate
                  </p>
                  <p className="mt-0.5 text-[21px] font-semibold tracking-tight text-slate-900 tabular-nums">
                    {overview?.totals?.deliveryRate != null ? deliveryRate : "—"}
                    <span className="ml-0.5 text-[12px] font-normal text-slate-500">
                      %
                    </span>
                  </p>
                </div>
                <div>
                  <p className="text-[11px] font-medium text-slate-500">
                    Meta Spend
                  </p>
                  <p className="mt-0.5 text-[21px] font-semibold tracking-tight text-[#ea580c] tabular-nums">
                    {spendTotal !== null
                      ? money(spendTotal, overview?.currency ?? "USD")
                      : "—"}
                  </p>
                </div>
              </div>
            )}

            {/* Filter Pills Row */}
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setActiveFilters([]);
                  setSelectedMonthKey(null);
                }}
                title="Show all workflow streams"
                aria-label="Reset workflow filters"
                className="grid size-8 shrink-0 place-items-center rounded-full border border-slate-200 bg-white text-slate-700 shadow-2xs transition hover:border-orange-300 hover:bg-orange-50 hover:text-orange-600"
              >
                <SlidersHorizontal className="size-3.5" />
              </button>

              {FILTER_PILLS.map((pill) => {
                const active = activeFilters.includes(pill.key);
                return (
                  <button
                    key={pill.key}
                    type="button"
                    onClick={() => toggleFilter(pill.key)}
                    className={cn(
                      "h-8 rounded-full px-3.5 text-[12px] font-medium transition",
                      active
                        ? "bg-[#1d3566] text-white shadow-xs"
                        : "border border-slate-200/80 bg-slate-50/80 text-slate-600 hover:border-blue-300/70 hover:bg-white hover:text-slate-900",
                    )}
                  >
                    {pill.label}
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* ----- HORIZONTAL COBALT & ORANGE TIMELINE AXIS ----- */}
        <div className="relative px-5 py-2 lg:px-7">
          <div
            aria-hidden="true"
            className="absolute inset-x-0 top-1/2 h-[2px] -translate-y-1/2"
            style={{
              background:
                "linear-gradient(90deg, #bfdbfe 0%, #3b82f6 28%, #f97316 64%, #fb923c 88%, #cbd5e1 100%)",
            }}
          />

          <div className="relative flex items-center justify-between">
            <div className="grid w-full grid-cols-1 gap-6 lg:grid-cols-2">
              <div className="flex items-center">
                <button
                  type="button"
                  onClick={() => {
                    setActiveWindow("recent");
                    setSelectedMonthKey(null);
                  }}
                  aria-label="Focus Period I"
                  className={cn(
                    "grid size-10 place-items-center rounded-full bg-linear-to-b from-[#2f6fed] to-[#1a50c8] text-white shadow-[0_8px_18px_-6px_rgba(37,99,235,0.65)] transition-transform hover:scale-105",
                    activeWindow === "recent" && "ring-4 ring-blue-200",
                  )}
                >
                  <Send className="size-4" />
                </button>
              </div>
              <div className="hidden items-center justify-between lg:flex">
                <button
                  type="button"
                  onClick={() => {
                    setActiveWindow("current");
                    setSelectedMonthKey(null);
                  }}
                  aria-label="Focus Period II"
                  className={cn(
                    "grid size-10 place-items-center rounded-full bg-linear-to-r from-[#fb923c] via-[#f97316] to-[#ea580c] text-white shadow-[0_8px_18px_-6px_rgba(249,115,22,0.7)] transition-transform hover:scale-105",
                    activeWindow === "current" && "ring-4 ring-orange-200",
                  )}
                >
                  <Zap className="size-4" />
                </button>

                <Link
                  href="/workspace/campaigns"
                  title="New WhatsApp Campaign"
                  aria-label="Create new campaign"
                  className="grid size-10 place-items-center rounded-full bg-[#121c33] text-white shadow-md transition hover:scale-105 hover:bg-[#1d3566]"
                >
                  <Plus className="size-4.5" />
                </Link>
              </div>
            </div>
          </div>
        </div>

        {/* ----- 2-COLUMN WORKFLOW TIMELINE STAGE (WITH SKELETON LOADER) ----- */}
        {loading && !overview ? (
          <div
            aria-hidden="true"
            className="grid grid-cols-1 gap-6 px-5 pt-4 pb-6 lg:grid-cols-2 lg:px-7"
          >
            {[0, 1].map((col) => (
              <div key={col} className="space-y-4 pl-6">
                <div className="h-5 w-28 animate-pulse rounded bg-slate-200" />
                <div className="h-44 animate-pulse rounded-[1.5rem] bg-slate-100" />
                <div className="h-28 animate-pulse rounded-[1.5rem] bg-slate-100" />
              </div>
            ))}
          </div>
        ) : (
          <div className="grid flex-1 grid-cols-1 gap-6 px-5 pt-3 pb-6 lg:grid-cols-2 lg:px-7">
            {/* === COLUMN 1: PERIOD I === */}
            <div className="relative pl-6 sm:pl-8">
              <div
                aria-hidden="true"
                className="absolute bottom-2 left-5 top-0 w-px bg-slate-200"
              />

              <div className="mb-4 pl-4">
                <p className="text-[15px] font-semibold text-slate-900">
                  Period I
                </p>
                <p className="text-[11.5px] text-slate-500">
                  First {firstHalf.length || 14} days · Outbound Broadcasts
                </p>
              </div>

              <div className="relative mb-5 grid grid-cols-1 items-start gap-3 sm:grid-cols-[auto_1fr]">
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute -left-3 top-5 hidden h-px w-5 bg-slate-300 sm:block"
                />

                {showBroadcasts ? (
                  <Link
                    href="/workspace/campaigns"
                    className="inline-flex h-11 items-center gap-2.5 self-start rounded-full bg-[#1e3361] p-1 pr-4 text-[12.5px] font-medium text-white shadow-xs transition hover:bg-[#2563eb]"
                  >
                    <span className="grid size-9 place-items-center rounded-full bg-white text-slate-900">
                      <Megaphone className="size-4" />
                    </span>
                    <span>Broadcasts</span>
                    <span className="text-sky-200 tabular-nums">
                      {compactNum(period1Sent)}
                    </span>
                  </Link>
                ) : null}

                <Link
                  href="/workspace/analytics"
                  className="group block rounded-[1.5rem] border border-slate-200/80 bg-white/85 p-4 shadow-[0_6px_24px_-14px_rgba(15,23,42,0.14)] backdrop-blur-md transition hover:border-blue-300/80 hover:bg-white"
                >
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-[15px] font-semibold text-slate-900">
                      Delivery Flow
                    </p>
                    <span className="grid size-8 place-items-center rounded-full bg-blue-50 text-blue-600">
                      <BarChart3 className="size-3.5" />
                    </span>
                  </div>

                  <div className="relative my-3 h-22 w-full">
                    <WaveBandSvg variant="first" />
                    <div className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 rounded-full bg-[#121c33] px-3.5 py-1 text-[11.5px] font-bold text-white shadow-md tabular-nums">
                      {fmt(period1Delivered)} / {fmt(period1Sent)}
                    </div>
                  </div>

                  <div className="flex items-baseline justify-between text-[12px]">
                    <span className="text-slate-500">
                      Average:{" "}
                      <strong className="text-[15px] font-semibold text-slate-900 tabular-nums">
                        {period1Rate}%
                      </strong>
                    </span>
                    <span className="font-semibold text-emerald-600 tabular-nums">
                      {firstHalf.length}d window
                    </span>
                  </div>
                </Link>
              </div>

              <div className="relative flex items-start gap-4">
                <div className="flex shrink-0 flex-col items-center gap-1 rounded-full border border-slate-200 bg-white px-1.5 py-2 text-slate-500 shadow-2xs">
                  <ChevronUp className="size-3.5" />
                  <ChevronDown className="size-3.5" />
                </div>

                {showLeads ? (
                  <div className="flex-1 rounded-[1.5rem] border border-slate-200/80 bg-white/85 p-4 shadow-[0_6px_24px_-14px_rgba(15,23,42,0.14)] backdrop-blur-md">
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-[15px] font-semibold text-slate-900">
                        Active Follow-ups
                      </p>
                      <Link
                        href="/workspace/crm"
                        className="grid size-8 place-items-center rounded-full bg-slate-100 text-slate-600 transition hover:bg-blue-600 hover:text-white"
                        aria-label="Open leads"
                      >
                        <Target className="size-3.5" />
                      </Link>
                    </div>

                    <div className="mt-3 flex flex-wrap gap-2">
                      {leadChips.map((chip, idx) => (
                        <Link
                          key={chip.id}
                          href={chip.href}
                          className="inline-flex items-center gap-2 rounded-full border border-slate-200/90 bg-slate-50/80 px-3 py-1.5 text-[12px] font-medium text-slate-800 transition hover:border-blue-300 hover:bg-blue-50/60 hover:text-blue-800"
                        >
                          <span
                            className={cn(
                              "size-2 rounded-full",
                              idx % 3 === 0
                                ? "bg-orange-500"
                                : idx % 3 === 1
                                  ? "bg-emerald-500"
                                  : "bg-blue-500",
                            )}
                          />
                          <span className="max-w-[175px] truncate">
                            {chip.label}
                          </span>
                        </Link>
                      ))}
                    </div>
                  </div>
                ) : null}
              </div>
            </div>

            {/* === COLUMN 2: PERIOD II / SELECTED MONTH === */}
            <div className="relative pl-6 sm:pl-8">
              <div
                aria-hidden="true"
                className="absolute bottom-2 left-5 top-0 w-px bg-slate-200"
              />

              <div className="mb-4 pl-4">
                <p className="text-[15px] font-semibold text-slate-900">
                  {selectedMonth
                    ? `${selectedMonth.label} ${selectedMonth.year}`
                    : "Period II"}
                </p>
                <p className="text-[11.5px] text-slate-500">
                  {selectedMonth
                    ? "Selected month live Meta metrics"
                    : `Latest ${secondHalf.length || 14} days · Automations & Webhook`}
                </p>
              </div>

              <div className="relative mb-5 grid grid-cols-1 items-start gap-3 sm:grid-cols-[auto_1fr]">
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute -left-3 top-5 hidden h-px w-5 bg-slate-300 sm:block"
                />

                <div className="flex flex-col gap-2.5">
                  {showAutomations ? (
                    <Link
                      href="/workspace/automations"
                      className="inline-flex h-11 items-center gap-2.5 rounded-full bg-[#1e3361] p-1 pr-4 text-[12.5px] font-medium text-white shadow-xs transition hover:bg-[#2563eb]"
                    >
                      <span className="grid size-9 place-items-center rounded-full bg-white text-slate-900">
                        <Workflow className="size-4" />
                      </span>
                      <span>Auto Flows</span>
                      <span className="text-sky-200 tabular-nums">
                        {tasks.length}
                      </span>
                    </Link>
                  ) : null}

                  {showTemplates ? (
                    <Link
                      href="/workspace/templates"
                      className="inline-flex h-11 items-center gap-2.5 rounded-full bg-[#1e3361] p-1 pr-4 text-[12.5px] font-medium text-white shadow-xs transition hover:bg-[#2563eb]"
                    >
                      <span className="grid size-9 place-items-center rounded-full bg-white text-slate-900">
                        <FileText className="size-4" />
                      </span>
                      <span>Templates</span>
                      <span className="text-sky-200 tabular-nums">
                        {activeTemplatesCount}
                      </span>
                    </Link>
                  ) : null}
                </div>

                <Link
                  href="/workspace/inbox"
                  className="group block rounded-[1.5rem] border border-slate-200/80 bg-white/85 p-4 shadow-[0_6px_24px_-14px_rgba(15,23,42,0.14)] backdrop-blur-md transition hover:border-orange-300/80 hover:bg-white"
                >
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-[15px] font-semibold text-slate-900">
                      Live Replies
                    </p>
                    <span className="grid size-8 place-items-center rounded-full bg-orange-50 text-orange-600">
                      <MessageSquare className="size-3.5" />
                    </span>
                  </div>

                  <div className="relative my-3 h-22 w-full">
                    <WaveBandSvg variant="second" />
                    <div className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 rounded-full bg-[#121c33] px-3.5 py-1 text-[11.5px] font-bold text-white shadow-md tabular-nums">
                      {fmt(period2Delivered)} / {fmt(inbound)}
                    </div>
                  </div>

                  <div className="flex items-baseline justify-between text-[12px]">
                    <span className="text-slate-500">
                      Average:{" "}
                      <strong className="text-[15px] font-semibold text-slate-900 tabular-nums">
                        {period2Rate}%
                      </strong>
                    </span>
                    <span className="font-semibold text-blue-600 tabular-nums">
                      {rateDelta >= 0 ? `+${rateDelta}%` : `${rateDelta}%`} ◆
                    </span>
                  </div>
                </Link>
              </div>

              <div className="relative flex items-start gap-4">
                <div className="flex shrink-0 flex-col items-center gap-1 rounded-full border border-slate-200 bg-white px-1.5 py-2 text-slate-500 shadow-2xs">
                  <ChevronUp className="size-3.5" />
                  <ChevronDown className="size-3.5" />
                </div>

                {showWebhooks ? (
                  <Link
                    href="/workspace/whatsapp"
                    className="group flex-1 rounded-[1.5rem] border border-slate-200/80 bg-white/85 p-4 shadow-[0_6px_24px_-14px_rgba(15,23,42,0.14)] backdrop-blur-md transition hover:border-blue-300/80 hover:bg-white"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <p className="text-[15px] font-semibold text-slate-900">
                          Webhook Pulse
                        </p>
                        <span
                          className={cn(
                            "rounded-full px-2.5 py-0.5 text-[10px] font-semibold uppercase",
                            whatsapp.state === "live"
                              ? "bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200"
                              : "bg-slate-100 text-slate-500",
                          )}
                        >
                          {whatsapp.state === "live" ? "Live" : "Idle"}
                        </span>
                      </div>
                      <span className="grid size-8 place-items-center rounded-full bg-emerald-50 text-emerald-600">
                        <PlugZap className="size-3.5" />
                      </span>
                    </div>

                    <div className="mt-3 h-12 w-full">
                      <WebhookPulseSvg live={whatsapp.state === "live"} />
                    </div>
                  </Link>
                ) : null}
              </div>
            </div>
          </div>
        )}

        {/* ----- LAZY-LOADED LIVE CHARTS, FLOWCHART & ACTIONABLE TABLES ----- */}
        <div ref={analyticsAnchorRef}>
          {analyticsVisible ? (
            <LazyOverviewAnalyticsSections
              overview={overview}
              report={report}
              tasks={tasks}
              whatsapp={whatsapp}
              loading={loading}
              syncing={syncing}
              onSync={handleSyncMeta}
            />
          ) : (
            <AnalyticsSectionsSkeleton />
          )}
        </div>

        {/* ----- BOTTOM REAL-TIME INTERACTIVE TIMELINE SCRUBBER BAR ----- */}
        <div className="px-4 pb-4 pt-1 sm:px-6">
          {loading && !overview ? (
            <div
              aria-hidden="true"
              className="h-12 w-full animate-pulse rounded-full bg-slate-100"
            />
          ) : (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-full border border-slate-200/85 bg-slate-50/85 p-1.5 shadow-2xs backdrop-blur-md">
              <div className="flex items-center gap-2.5">
                <span className="grid size-9 shrink-0 place-items-center rounded-full bg-[#121c33] text-white shadow-xs">
                  <Calendar className="size-4" aria-hidden="true" />
                </span>
                <span className="hidden text-[11px] font-medium leading-tight text-slate-500 sm:block">
                  {logYear}
                  <br />
                  Log
                </span>
              </div>

              {/* Real-Time Monthly Scrubber from Meta Analytics */}
              <div className="hidden flex-1 items-center justify-around px-3 md:flex">
                {liveMonths.map((m) => {
                  const isSelected = selectedMonthKey === m.key;
                  return (
                    <button
                      key={m.key}
                      type="button"
                      onClick={() =>
                        setSelectedMonthKey(isSelected ? null : m.key)
                      }
                      title={`${m.label} ${m.year}: ${fmt(m.sent)} sent · ${fmt(m.delivered)} delivered`}
                      className={cn(
                        "relative flex items-center gap-1.5 rounded-full px-2 py-1 text-[11px] transition",
                        isSelected
                          ? "bg-orange-50 font-semibold text-orange-700 ring-1 ring-orange-200"
                          : "text-slate-500 hover:bg-white hover:text-slate-900",
                      )}
                    >
                      <span>{m.label}</span>
                      <span className="relative grid size-6 place-items-center rounded-full border border-slate-200/80 bg-white text-slate-600">
                        <BarChart3 className="size-3" />
                        {m.sent > 0 ? (
                          <span className="absolute -right-1.5 -top-1.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-[#f97316] px-1 text-[8px] font-bold text-white tabular-nums">
                            {compactNum(m.sent)}
                          </span>
                        ) : null}
                      </span>
                    </button>
                  );
                })}
              </div>

              {/* Right Active Dark-Navy Period Selector Pill with Live Counts */}
              <div className="flex items-center gap-1.5 rounded-full bg-[#121c33] p-1 text-[11.5px] font-semibold text-white shadow-sm">
                <button
                  type="button"
                  onClick={() => {
                    setActiveWindow("recent");
                    setSelectedMonthKey(null);
                  }}
                  className={cn(
                    "flex items-center gap-1.5 rounded-full px-2.5 py-1 transition",
                    activeWindow === "recent" && !selectedMonthKey
                      ? "bg-white/15 text-white"
                      : "text-white/65 hover:text-white",
                  )}
                >
                  <span>Period I</span>
                  <span className="flex h-4 min-w-4 items-center justify-center rounded-full bg-[#f97316] px-1 text-[9px] font-bold text-white tabular-nums">
                    {compactNum(period1Sent)}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setActiveWindow("current");
                    setSelectedMonthKey(null);
                  }}
                  className={cn(
                    "flex items-center gap-1.5 rounded-full px-2.5 py-1 transition",
                    activeWindow === "current" && !selectedMonthKey
                      ? "bg-white/15 text-white"
                      : "text-white/65 hover:text-white",
                  )}
                >
                  <span>Period II</span>
                  <span className="flex h-4 min-w-4 items-center justify-center rounded-full bg-[#f97316] px-1 text-[9px] font-bold text-white tabular-nums">
                    {compactNum(period2Sent)}
                  </span>
                </button>

                <Link
                  href="/workspace/ai"
                  title="AI Assistant"
                  aria-label="Open AI assistant"
                  className="grid size-7 place-items-center rounded-full bg-linear-to-b from-[#2f6fed] to-[#1a50c8] text-white transition hover:brightness-110"
                >
                  <Sparkles className="size-3.5" />
                </Link>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

/** Dual-wave cobalt & orange band chart on clean white surface. */
function WaveBandSvg({ variant }: { variant: "first" | "second" }) {
  const topPath =
    variant === "first"
      ? "M0 24 Q 35 14, 70 22 T 140 18 T 210 12 T 280 20"
      : "M0 26 Q 40 16, 80 24 T 160 14 T 230 20 T 280 16";

  const bottomPath =
    variant === "first"
      ? "M0 54 Q 40 60, 80 50 T 160 56 T 230 48 T 280 54"
      : "M0 52 Q 35 46, 75 54 T 155 48 T 225 56 T 280 50";

  return (
    <svg
      viewBox="0 0 280 76"
      preserveAspectRatio="none"
      className="size-full overflow-visible"
      aria-hidden="true"
    >
      <defs>
        <linearGradient
          id={`whiteWave-${variant}`}
          x1="0"
          y1="0"
          x2="0"
          y2="1"
        >
          <stop
            offset="0%"
            stopColor={variant === "first" ? "#3b82f6" : "#f97316"}
            stopOpacity="0.28"
          />
          <stop
            offset="65%"
            stopColor={variant === "first" ? "#93c5fd" : "#fdba74"}
            stopOpacity="0.1"
          />
          <stop offset="100%" stopColor="#ffffff" stopOpacity="0.02" />
        </linearGradient>
      </defs>
      <path
        d={`${topPath} L 280 54 L 0 54 Z`}
        fill={`url(#whiteWave-${variant})`}
      />
      <path
        d={topPath}
        fill="none"
        stroke={variant === "first" ? "#2563eb" : "#f97316"}
        strokeWidth="3"
        strokeLinecap="round"
      />
      <path
        d={bottomPath}
        fill="none"
        stroke="#cbd5e1"
        strokeWidth="2"
        strokeLinecap="round"
      />
    </svg>
  );
}

/** Crisp ECG-style webhook pulse waveform on clean white surface. */
function WebhookPulseSvg({ live }: { live: boolean }) {
  return (
    <svg
      viewBox="0 0 320 48"
      preserveAspectRatio="none"
      className="size-full"
      aria-hidden="true"
    >
      <path
        d="M0 32 L 24 32 L 32 10 L 40 42 L 48 32 L 74 32 L 82 26 L 90 32 L 118 32 L 126 8 L 134 42 L 142 32 L 170 32 L 180 24 L 190 32 L 218 32 L 226 12 L 234 40 L 242 32 L 272 32 L 280 26 L 288 32 L 320 32"
        fill="none"
        stroke={live ? "#1e3a8a" : "#94a3b8"}
        strokeWidth="2.2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle cx="126" cy="8" r="3.5" fill={live ? "#10b981" : "#94a3b8"} />
      <circle
        cx="226"
        cy="12"
        r="3.5"
        fill={live ? "#f97316" : "#94a3b8"}
        stroke="#121c33"
        strokeWidth="1.2"
      />
    </svg>
  );
}

function fmt(value: number): string {
  return Math.round(value).toLocaleString("en-US");
}

function compactNum(value: number): string {
  if (value >= 1_000_000) return `${(value / 1_000_000).toFixed(1)}M`;
  if (value >= 1_000) return `${(value / 1_000).toFixed(1)}k`;
  return String(Math.round(value));
}
