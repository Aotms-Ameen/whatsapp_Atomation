"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowUpRight,
  BarChart3,
  Calendar,
  FileText,
  Inbox,
  Megaphone,
  PlugZap,
  RefreshCw,
  Sparkles,
  Target,
  Workflow,
} from "lucide-react";

import {
  AiOrchestrationOrbit,
  type OrbitName,
} from "@/components/ui/ai-orchestration-orbit";
import { useAccess } from "@/components/workspace/access-provider";
import {
  fetchOverview,
  fetchReport,
  syncAnalytics,
  type AnalyticsOverview,
  type AnalyticsPoint,
  type AnalyticsReport,
} from "@/features/analytics/api";
import {
  fetchPipeline,
  fetchTasks,
  type FollowUpTask,
  type Lead,
} from "@/features/crm/api";
import { fetchTemplates, type TemplateFacts } from "@/features/templates/api";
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

type PeriodTab = "28d" | "period1" | "period2";

const POLL_INTERVAL_MS = 60_000;

/**
 * Flagship WhatsApp Automation Overview:
 * - Zero duplicate pill clutter
 * - Deep midnight-navy Hero Command Banner matching the Aurora left navbar,
 *   paired with a custom 3D glassmorphic automation visual
 * - Clean pure-white minimal glass Asymmetric Bento layout below
 * - 100% real-time Meta & CRM data, skeleton loaders, and lazy-loaded charts
 */
export function AutomationTimelineOverview({
  firstName,
  userEmail,
}: {
  firstName: string;
  userEmail: string;
}) {
  const router = useRouter();
  const { modules } = useAccess();
  const whatsapp = useWhatsAppStatus();
  const onboarding = useOnboardingProgress();

  const [overview, setOverview] = useState<AnalyticsOverview | null>(null);
  const [report, setReport] = useState<AnalyticsReport | null>(null);
  const [tasks, setTasks] = useState<FollowUpTask[]>([]);
  const [leads, setLeads] = useState<Lead[]>([]);
  const [workspaceTemplates, setWorkspaceTemplates] = useState<TemplateFacts[]>(
    [],
  );
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [periodTab, setPeriodTab] = useState<PeriodTab>("28d");
  const [selectedMonthKey, setSelectedMonthKey] = useState<string | null>(null);

  const analyticsAnchorRef = useRef<HTMLDivElement | null>(null);
  const [analyticsVisible, setAnalyticsVisible] = useState(false);

  const canAnalytics = modules?.includes("analytics") ?? false;
  const canInbox = modules?.includes("inbox") ?? false;
  const canTemplates = modules?.includes("templates") ?? false;
  const canCrm = modules?.includes("crm") ?? false;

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
      { rootMargin: "240px" },
    );

    observer.observe(el);
    return () => observer.disconnect();
  }, [analyticsVisible]);

  // Initial fetch + 60s background refresh of database-backed data only.
  // The Meta-backed overview and template list are fetched once on mount (and
  // on explicit Refresh / Sync actions), never on every poll tick — repeating
  // them each minute is what drove the WABA into Meta error #80008.
  useEffect(() => {
    if (modules === null) return;
    let active = true;

    const loadAll = async (isInitial: boolean) => {
      if (isInitial) setLoading(true);
      try {
        const [ov, rep, tsk, tpl, pipe] = await Promise.all([
          isInitial && canAnalytics
            ? fetchOverview().catch(() => null)
            : Promise.resolve(null),
          canAnalytics ? fetchReport({}).catch(() => null) : Promise.resolve(null),
          canInbox ? fetchTasks("mine").catch(() => null) : Promise.resolve(null),
          isInitial && canTemplates
            ? fetchTemplates().catch(() => null)
            : Promise.resolve(null),
          canCrm ? fetchPipeline().catch(() => null) : Promise.resolve(null),
        ]);
        if (!active) return;
        if (ov) setOverview(ov);
        if (rep) setReport(rep);
        if (tsk) setTasks(tsk.tasks ?? []);
        if (tpl) setWorkspaceTemplates(tpl.templates ?? []);
        if (pipe) {
          const allLeads = pipe.columns.flatMap((col) => col.rows);
          setLeads(allLeads);
        }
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
  }, [modules, canAnalytics, canInbox, canTemplates, canCrm]);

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

  // Live metrics
  const sent = overview?.totals?.sent ?? 0;
  const delivered = overview?.totals?.delivered ?? 0;
  const inbound = overview?.totals?.inbound ?? 0;
  const deliveryRate =
    overview?.totals?.deliveryRate != null
      ? Math.round(overview.totals.deliveryRate * 100)
      : null;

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

  const daily = overview?.daily ?? [];
  const midpoint = Math.floor(daily.length / 2);
  const firstHalf = daily.slice(0, midpoint);
  const secondHalf = daily.slice(midpoint);

  const activeSeries: AnalyticsPoint[] =
    periodTab === "period1"
      ? firstHalf
      : periodTab === "period2"
        ? secondHalf
        : daily;

  const period1Sent = firstHalf.reduce((acc, d) => acc + d.sent, 0);
  const period2Sent = secondHalf.reduce((acc, d) => acc + d.sent, 0);

  const activeTemplatesCount =
    workspaceTemplates.length ||
    report?.totals?.templates ||
    report?.templates.length ||
    0;

  const billingCurrency = overview?.currency ?? report?.currency ?? "INR";

  // Real-time monthly scrubber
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

  const businessLabel =
    whatsapp.number?.verifiedName ||
    whatsapp.number?.businessName ||
    firstName;

  const businessSub = whatsapp.number?.display || userEmail;

  const statusText =
    whatsapp.state === "live"
      ? "WhatsApp Live"
      : whatsapp.state === "pending"
        ? "Awaiting Meta Webhook"
        : whatsapp.state === "error"
          ? "Needs Attention"
          : "Not Connected";

  const syncedClock = overview?.syncedAt
    ? new Date(overview.syncedAt).toLocaleTimeString(undefined, {
        hour: "2-digit",
        minute: "2-digit",
      })
    : null;

  return (
    <div className="dash-glass-backdrop flex min-h-[calc(100dvh-5.75rem)] flex-col gap-6 rounded-[1.5rem] px-1 py-1 text-slate-900 sm:px-2">
      {/* ================= 1. CLEAN MINIMAL HEADER (ZERO DUPLICATE PILLS) ================= */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-[22px] font-semibold tracking-[-0.02em] text-slate-900 sm:text-[25px]">
            Welcome back, {firstName}
          </h1>
          <p className="mt-0.5 text-[13px] text-slate-500">
            {syncedClock
              ? `Live WhatsApp automation metrics · Synced at ${syncedClock}`
              : "Monitor live WhatsApp delivery, automations, and customer replies."}
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={handleSyncMeta}
            disabled={syncing || refreshing}
            className="dash-glass-btn inline-flex h-9.5 items-center gap-2 rounded-full px-4 text-[12.5px] font-medium text-slate-700 transition hover:-translate-y-0.5 hover:text-slate-950 active:scale-95 disabled:opacity-60"
          >
            <RefreshCw
              className={cn(
                "size-3.5",
                (syncing || refreshing) && "animate-spin",
              )}
            />
            {syncing ? "Syncing…" : "Sync Meta"}
          </button>

          <Link
            href="/workspace/campaigns"
            className="dash-glass-btn-orange inline-flex h-9.5 items-center gap-2 rounded-full px-4 text-[12.5px] font-semibold transition hover:-translate-y-0.5 hover:brightness-105 active:scale-95"
          >
            <Megaphone className="size-3.5" />
            New Campaign
          </Link>
        </div>
      </div>

      {/* ================= 2. HERO COMMAND BANNER (MATCHING AURORA NAVBAR + 3D VISUAL) ================= */}
      <section className="aurora-sidebar-shell relative overflow-hidden rounded-[1.75rem] border border-white/15 p-6 text-white shadow-[0_20px_50px_-24px_rgba(15,23,42,0.45)] sm:p-7">
        <div className="relative z-10 grid grid-cols-1 items-center gap-6 lg:grid-cols-12">
          {/* Left: Command Summary + Direct CTA + Inline KPI Strip */}
          <div className="space-y-5 lg:col-span-7">
            <div className="flex flex-wrap items-center gap-2.5">
              <span
                className={cn(
                  "inline-flex items-center gap-2 rounded-full px-3 py-1 text-[11.5px] font-semibold ring-1 backdrop-blur-md",
                  whatsapp.state === "live"
                    ? "bg-emerald-500/15 text-emerald-300 ring-emerald-400/30"
                    : whatsapp.state === "error"
                      ? "bg-red-500/20 text-red-200 ring-red-400/35"
                      : "bg-white/10 text-sky-100 ring-white/20",
                )}
              >
                <span
                  className={cn(
                    "size-2 rounded-full",
                    whatsapp.state === "live"
                      ? "bg-emerald-400"
                      : whatsapp.state === "error"
                        ? "bg-red-400 animate-pulse"
                        : "bg-amber-400",
                  )}
                />
                {statusText}
              </span>

              <span className="text-[12px] text-white/60">
                {businessLabel} · {businessSub}
              </span>
            </div>

            <div>
              <h2 className="text-[24px] font-semibold leading-tight tracking-[-0.02em] text-white sm:text-[28px]">
                WhatsApp Automation Command Center
              </h2>
              <p className="mt-1.5 max-w-xl text-[13.5px] leading-relaxed text-white/65">
                {whatsapp.state === "live"
                  ? "Your WhatsApp Business Cloud API is connected and streaming live delivery, replies, and Meta billing."
                  : "Connect or verify your WhatsApp Business API to unlock live delivery curves, instant AI replies, and automated lead follow-ups."}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <Link
                href={
                  whatsapp.state === "live"
                    ? "/workspace/inbox"
                    : "/workspace/whatsapp"
                }
                className="inline-flex h-10 items-center gap-2 rounded-full bg-white px-5 text-[13px] font-semibold text-slate-950 shadow-sm transition hover:-translate-y-0.5 hover:bg-slate-100 active:scale-95"
              >
                {whatsapp.state === "live" ? (
                  <>
                    <Inbox className="size-4" />
                    Open Live Inbox
                  </>
                ) : (
                  <>
                    <PlugZap className="size-4 text-orange-400" />
                    Fix WhatsApp Connection
                  </>
                )}
                <ArrowUpRight className="size-3.5 opacity-70" />
              </Link>

              <Link
                href="/workspace/automations"
                className="inline-flex h-10 items-center gap-2 rounded-full bg-white/10 px-4 text-[13px] font-medium text-white ring-1 ring-white/20 backdrop-blur-md transition hover:bg-white/18"
              >
                <Workflow className="size-4 text-sky-200" />
                Manage Flows
              </Link>
            </div>

            {/* Clean Inline Hero KPI Bar */}
            {loading && !overview ? (
              <div
                aria-hidden="true"
                className="grid grid-cols-2 gap-3 pt-1 sm:grid-cols-4"
              >
                {[0, 1, 2, 3].map((i) => (
                  <div
                    key={i}
                    className="h-16 animate-pulse rounded-2xl bg-white/10"
                  />
                ))}
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-3 pt-1 sm:grid-cols-4">
                <HeroMetric
                  label="Messages Sent"
                  value={overview?.totals ? fmt(sent) : "—"}
                  sub={overview?.window ? `${overview.window.days}d window` : "Not synced"}
                />
                <HeroMetric
                  label="Delivered / In"
                  value={
                    overview?.totals
                      ? `${fmt(delivered)} / ${fmt(inbound)}`
                      : "—"
                  }
                  sub="Outbound vs replies"
                />
                <HeroMetric
                  label="Delivery Rate"
                  value={deliveryRate !== null ? `${deliveryRate}%` : "—"}
                  sub="Meta health"
                />
                <HeroMetric
                  label="Meta Spend (₹)"
                  value={
                    spendTotal !== null
                      ? money(spendTotal, billingCurrency)
                      : "₹0.00"
                  }
                  sub={
                    spendTotal !== null
                      ? `${billingCurrency} billed`
                      : "INR (₹) · Ready"
                  }
                  highlight
                />
              </div>
            )}
          </div>

          {/* Right: Interactive AI & WhatsApp Orchestration Orbit with AOTMS Core */}
          <div className="relative flex items-center justify-center lg:col-span-5">
            <div className="w-full max-w-[360px] rounded-2xl bg-white/12 p-2 ring-1 ring-white/25 backdrop-blur-md">
              <AiOrchestrationOrbit
                accent="#fb923c"
                speed={1}
                showConnections
                showLabels
                icons={{
                  Core: (
                    <img
                      src="/aotms-symbol.svg"
                      alt="AOTMS Hub"
                      className="size-full rounded-full object-contain"
                    />
                  ),
                  DeepSeek: <WhatsAppOrbitMark />,
                  Database: <GoogleSheetsOrbitMark />,
                }}
                labels={{
                  DeepSeek: "WhatsApp",
                  Database: "Google Sheets",
                  Marketing: "Campaigns",
                  Documents: "Templates",
                  Workflows: "Automations",
                  Partnerships: "CRM Leads",
                  Settings: "Integrations",
                }}
                onSelect={(name) => handleOrbitSelect(name, router)}
              />
            </div>
          </div>
        </div>
      </section>

      {/* ================= 3. MINIMAL WHITE + LIGHT-BLUE + 10% LIGHT-ORANGE BENTO GRID ================= */}
      <section className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        {/* Left (8 cols): Primary Delivery & Replies Performance Graph */}
        <div className="dash-glass-card flex flex-col gap-4 rounded-[1.5rem] p-5 lg:col-span-8">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-blue-50/80 text-[#3b69c7]">
                <BarChart3 className="size-4.5" />
              </span>
              <div>
                <h3 className="text-[16px] font-semibold text-slate-900">
                  Delivery &amp; Traffic Curve
                </h3>
                <p className="text-[12px] text-slate-500">
                  Real-time Meta Cloud API sent vs delivered messages
                </p>
              </div>
            </div>

            {/* Minimal Segmented Period Switcher */}
            <div className="inline-flex items-center rounded-full border border-slate-200/80 bg-slate-50/90 p-1 text-[11.5px] font-medium">
              {(
                [
                  { key: "28d", label: "28 Days" },
                  { key: "period1", label: `Period I (${compactNum(period1Sent)})` },
                  { key: "period2", label: `Period II (${compactNum(period2Sent)})` },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.key}
                  type="button"
                  onClick={() => setPeriodTab(tab.key)}
                  className={cn(
                    "rounded-full px-3 py-1 transition",
                    periodTab === tab.key
                      ? "bg-[#3b69c7] font-semibold text-white shadow-xs"
                      : "text-slate-500 hover:text-slate-900",
                  )}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          <div className="flex flex-1 flex-col justify-center">
            {loading && !overview ? (
              <div className="h-56 w-full animate-pulse rounded-2xl bg-slate-100" />
            ) : (
              <PrimaryGlassCurve
                points={activeSeries}
                onRefresh={handleRefresh}
                refreshing={refreshing}
              />
            )}
          </div>
        </div>

        {/* Right (4 cols): Minimal Live Health & Module Snapshot */}
        <div className="flex flex-col gap-4 lg:col-span-4">
          {/* Webhook Pulse Card */}
          <Link
            href="/workspace/whatsapp"
            className="dash-glass-card group block rounded-[1.5rem] p-5 transition hover:-translate-y-0.5 hover:border-slate-300"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <span className="grid size-8 place-items-center rounded-xl bg-slate-100/90 text-slate-700">
                  <PlugZap className="size-4" />
                </span>
                <p className="text-[14.5px] font-semibold text-slate-900">
                  Webhook Pulse
                </p>
                <span
                  className={cn(
                    "rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase",
                    whatsapp.state === "live"
                      ? "bg-blue-50 text-[#3b69c7]"
                      : "bg-slate-100 text-slate-500",
                  )}
                >
                  {whatsapp.state === "live" ? "Live" : "Idle"}
                </span>
              </div>
              <ArrowUpRight className="size-4 text-slate-400 transition group-hover:text-slate-900" />
            </div>

            <div className="mt-3 h-12 w-full rounded-xl bg-slate-50/70 px-2 py-1">
              <WebhookPulseSvg live={whatsapp.state === "live"} />
            </div>
            <p className="mt-2 text-[11.5px] text-slate-500">
              {whatsapp.state === "live"
                ? "Receiving Meta webhook events normally."
                : "Configure your Meta webhook to stream real-time events."}
            </p>
          </Link>

          {/* Compact Module Snapshot Grid */}
          <div className="grid flex-1 grid-cols-2 gap-3">
            <Link
              href="/workspace/templates"
              className="dash-glass-card group flex flex-col justify-between rounded-2xl p-4 transition hover:-translate-y-0.5 hover:border-slate-300"
            >
              <div className="flex items-center justify-between">
                <span className="grid size-8 place-items-center rounded-xl bg-slate-100/90 text-slate-700">
                  <FileText className="size-4" />
                </span>
                <ArrowUpRight className="size-3.5 text-slate-300 group-hover:text-slate-700" />
              </div>
              <div className="mt-3">
                <p className="text-[22px] font-bold text-slate-900 tabular-nums">
                  {activeTemplatesCount}
                </p>
                <p className="text-[11.5px] font-medium text-slate-500">
                  Templates
                </p>
              </div>
            </Link>

            <Link
              href="/workspace/crm"
              className="dash-glass-card group flex flex-col justify-between rounded-2xl p-4 transition hover:-translate-y-0.5 hover:border-slate-300"
            >
              <div className="flex items-center justify-between">
                <span className="grid size-8 place-items-center rounded-xl bg-slate-100/90 text-slate-700">
                  <Target className="size-4" />
                </span>
                <ArrowUpRight className="size-3.5 text-slate-300 group-hover:text-slate-700" />
              </div>
              <div className="mt-3">
                <p className="text-[22px] font-bold text-slate-900 tabular-nums">
                  {tasks.length || leads.length}
                </p>
                <p className="text-[11.5px] font-medium text-slate-500">
                  {tasks.length > 0 ? "Open Follow-ups" : "CRM Leads"}
                </p>
              </div>
            </Link>

            {/* Light-Blue Feature Tile matching Left Navbar */}
            <Link
              href="/workspace/whatsapp"
              className="group col-span-2 flex items-center justify-between rounded-2xl bg-linear-to-r from-[#4a7cde] to-[#3662c2] p-4 text-white shadow-[0_8px_20px_-12px_rgba(59,105,199,0.5)] transition hover:-translate-y-0.5 hover:brightness-105"
            >
              <div>
                <p className="text-[13.5px] font-semibold text-white">
                  Setup Checklist
                </p>
                <p className="text-[11.5px] text-blue-100/85">
                  {onboarding.done} of {onboarding.total} steps completed
                </p>
              </div>
              <span className="rounded-full bg-[#fdba74] px-3 py-1 text-[11.5px] font-bold text-slate-950 tabular-nums">
                {Math.round(
                  (onboarding.done / Math.max(1, onboarding.total)) * 100,
                )}
                %
              </span>
            </Link>
          </div>
        </div>
      </section>

      {/* ================= 4. LAZY-LOADED CHARTS, FLOWCHART & LEADERBOARD ================= */}
      <div ref={analyticsAnchorRef}>
        {analyticsVisible ? (
          <LazyOverviewAnalyticsSections
            overview={overview}
            report={report}
            tasks={tasks}
            leads={leads}
            workspaceTemplates={workspaceTemplates}
            whatsapp={whatsapp}
            loading={loading}
            syncing={syncing}
            onSync={handleSyncMeta}
          />
        ) : (
          <AnalyticsSectionsSkeleton />
        )}
      </div>

      {/* ================= 5. MINIMAL REAL-TIME MONTHLY LOG BAR ================= */}
      <div className="pb-2">
        {loading && !overview ? (
          <div className="h-12 w-full animate-pulse rounded-full bg-slate-100" />
        ) : (
          <div className="dash-glass-card flex flex-wrap items-center justify-between gap-2 rounded-full border-blue-200/70 p-1.5">
            <div className="flex items-center gap-2.5 pl-1">
              <span className="grid size-8 shrink-0 place-items-center rounded-full bg-[#3b69c7] text-white shadow-xs">
                <Calendar className="size-3.5" aria-hidden="true" />
              </span>
              <span className="text-[11.5px] font-semibold text-slate-700">
                {logYear} Activity
              </span>
            </div>

            <div className="hidden flex-1 items-center justify-around px-4 md:flex">
              {liveMonths.map((m) => {
                const isSelected = selectedMonthKey === m.key;
                return (
                  <button
                    key={m.key}
                    type="button"
                    onClick={() =>
                      setSelectedMonthKey(isSelected ? null : m.key)
                    }
                    title={`${m.label} ${m.year}: ${fmt(m.sent)} sent`}
                    className={cn(
                      "relative flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11.5px] transition",
                      isSelected
                        ? "bg-slate-900 font-semibold text-white"
                        : "text-slate-500 hover:bg-slate-100 hover:text-slate-900",
                    )}
                  >
                    <span>{m.label}</span>
                    {m.sent > 0 ? (
                      <span className="rounded-full bg-[#fdba74] px-1.5 py-0.5 text-[9px] font-bold text-slate-950 tabular-nums">
                        {compactNum(m.sent)}
                      </span>
                    ) : null}
                  </button>
                );
              })}
            </div>

            <Link
              href="/workspace/ai"
              className="inline-flex h-8 items-center gap-1.5 rounded-full bg-[#3b69c7] px-3.5 text-[11.5px] font-semibold text-white shadow-xs transition hover:bg-[#2f5ab5]"
            >
              <Sparkles className="size-3.5 text-[#fdba74]" />
              AI Assistant
            </Link>
          </div>
        )}
      </div>
    </div>
  );
}

function HeroMetric({
  label,
  value,
  sub,
  highlight = false,
}: {
  label: string;
  value: string;
  sub: string;
  highlight?: boolean;
}) {
  return (
    <div className="rounded-2xl border border-white/12 bg-white/[0.06] px-3.5 py-3 backdrop-blur-md">
      <p className="text-[10.5px] font-medium tracking-wide text-white/55 uppercase">
        {label}
      </p>
      <p
        className={cn(
          "mt-1 truncate text-[19px] font-bold tracking-tight tabular-nums",
          highlight ? "text-orange-200" : "text-white",
        )}
      >
        {value}
      </p>
      <p className="mt-0.5 truncate text-[10.5px] text-white/45">{sub}</p>
    </div>
  );
}

function PrimaryGlassCurve({
  points,
  onRefresh,
  refreshing,
}: {
  points: AnalyticsPoint[];
  onRefresh: () => void;
  refreshing: boolean;
}) {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);
  const width = 620;
  const height = 190;
  const padX = 14;
  const padY = 18;

  const hasData = points.length >= 2 && points.some((p) => p.sent > 0);
  const maxVal = Math.max(
    1,
    ...points.map((p) => Math.max(p.sent, p.delivered)),
  );

  const coords = hasData
    ? points.map((p, i) => ({
        x: padX + (i / (points.length - 1)) * (width - padX * 2),
        ySent: height - padY - (p.sent / maxVal) * (height - padY * 2),
        yDel: height - padY - (p.delivered / maxVal) * (height - padY * 2),
        point: p,
      }))
    : [];

  const sentPath = coords
    .map((c, i) => `${i === 0 ? "M" : "L"}${c.x},${c.ySent}`)
    .join(" ");
  const delPath = coords
    .map((c, i) => `${i === 0 ? "M" : "L"}${c.x},${c.yDel}`)
    .join(" ");
  const areaPath =
    coords.length > 1
      ? `${sentPath} L${coords[coords.length - 1].x},${height - padY} L${coords[0].x},${height - padY} Z`
      : "";

  const active = hoverIdx !== null ? coords[hoverIdx] : null;

  if (!hasData) {
    return (
      <div className="flex h-60 flex-col items-center justify-center gap-3 rounded-2xl border border-slate-200/80 bg-slate-50/50 px-6 text-center">
        <div className="grid size-11 place-items-center rounded-2xl bg-white text-[#3b69c7] shadow-2xs ring-1 ring-slate-200/80">
          <BarChart3 className="size-5" />
        </div>
        <div>
          <p className="text-[13.5px] font-semibold text-slate-900">
            No Meta traffic recorded in this window yet
          </p>
          <p className="mt-0.5 text-[12px] text-slate-500">
            Once your WhatsApp number sends or receives messages, your live curve appears here.
          </p>
        </div>
        <button
          type="button"
          onClick={onRefresh}
          disabled={refreshing}
          className="dash-glass-btn inline-flex h-8.5 items-center gap-1.5 rounded-full px-4 text-[12px] font-medium text-slate-700 hover:text-slate-950"
        >
          <RefreshCw className={cn("size-3.5", refreshing && "animate-spin")} />
          Check again
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between text-[12px] text-slate-500">
        <span>
          {active
            ? `${new Date(active.point.start).toLocaleDateString(undefined, { day: "numeric", month: "short" })} — ${fmt(active.point.sent)} sent · ${fmt(active.point.delivered)} delivered`
            : "Hover any point for daily breakdown"}
        </span>
        <div className="flex items-center gap-3 text-[11px] font-medium">
          <span className="inline-flex items-center gap-1 text-slate-700">
            <span className="size-2 rounded-full bg-slate-900" />
            Sent
          </span>
          <span className="inline-flex items-center gap-1 text-slate-700">
            <span className="size-2 rounded-full bg-[#fb923c]" />
            Delivered
          </span>
        </div>
      </div>

      <div className="relative h-48 w-full">
        <svg viewBox={`0 0 ${width} ${height}`} className="size-full overflow-visible">
          <defs>
            <linearGradient id="heroCurveFill" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#0f172a" stopOpacity="0.12" />
              <stop offset="100%" stopColor="#0f172a" stopOpacity="0.01" />
            </linearGradient>
          </defs>
          {[45, 95, 145].map((y) => (
            <line
              key={y}
              x1="0"
              y1={y}
              x2={width}
              y2={y}
              stroke="#e2e8f0"
              strokeDasharray="3 4"
            />
          ))}
          <path d={areaPath} fill="url(#heroCurveFill)" />
          <path
            d={sentPath}
            fill="none"
            stroke="#0f172a"
            strokeWidth="2.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <path
            d={delPath}
            fill="none"
            stroke="#fb923c"
            strokeWidth="2"
            strokeDasharray="4 3"
            strokeLinecap="round"
          />
          {coords.map((c, idx) => (
            <g key={c.point.start}>
              <circle
                cx={c.x}
                cy={c.ySent}
                r={hoverIdx === idx ? 5 : 3}
                fill={hoverIdx === idx ? "#fb923c" : "#ffffff"}
                stroke="#0f172a"
                strokeWidth="2"
              />
              <rect
                x={c.x - 10}
                y={0}
                width={20}
                height={height}
                fill="transparent"
                className="cursor-pointer"
                onMouseEnter={() => setHoverIdx(idx)}
                onMouseLeave={() => setHoverIdx(null)}
              />
            </g>
          ))}
        </svg>
      </div>
    </div>
  );
}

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
        stroke={live ? "#0f172a" : "#cbd5e1"}
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle cx="126" cy="8" r="3.5" fill={live ? "#10b981" : "#cbd5e1"} />
      <circle cx="226" cy="12" r="3.5" fill={live ? "#fb923c" : "#cbd5e1"} />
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

function handleOrbitSelect(
  name: OrbitName | null,
  router: ReturnType<typeof useRouter>,
) {
  if (!name) return;
  const routes: Partial<Record<OrbitName, string>> = {
    DeepSeek: "/workspace/whatsapp",
    Meta: "/workspace/whatsapp",
    OpenAI: "/workspace/ai",
    Claude: "/workspace/ai",
    Gemini: "/workspace/ai",
    Marketing: "/workspace/campaigns",
    Documents: "/workspace/templates",
    Workflows: "/workspace/automations",
    Analytics: "/workspace/analytics",
    Partnerships: "/workspace/crm",
    Database: "/workspace/contacts",
    Settings: "/workspace/whatsapp",
  };
  const target = routes[name];
  if (target) router.push(target);
}

/** Crisp WhatsApp brand mark for the orchestration orbit. */
function WhatsAppOrbitMark() {
  return (
    <svg viewBox="0 0 64 64" fill="none">
      <circle cx="32" cy="32" r="30" fill="#25D366" />
      <path
        d="M32 15C22.6 15 15 22.4 15 31.6C15 34.9 16 38 17.7 40.6L15.6 48.4L23.7 46.3C26.2 47.7 29 48.5 32 48.5C41.4 48.5 49 41.1 49 31.9C49 22.6 41.4 15 32 15ZM41.5 38.6C41.1 39.7 39.2 40.7 38.2 40.8C37.2 40.9 36.1 41.2 31.5 39.4C25.8 37.1 22.2 31.2 21.9 30.8C21.6 30.4 19.6 27.8 19.6 25C19.6 22.2 21.1 20.9 21.6 20.3C22.1 19.8 22.8 19.6 23.2 19.6H24.3C24.7 19.6 25.2 19.5 25.7 20.7C26.2 21.9 27.4 24.9 27.5 25.2C27.7 25.5 27.8 25.9 27.6 26.3C27.4 26.7 27.2 27 26.9 27.4C26.5 27.8 26.1 28.3 25.8 28.6C25.5 28.9 25.1 29.3 25.5 30C25.9 30.7 27.3 32.9 29.3 34.7C31.9 37 34.1 37.7 34.8 38.1C35.5 38.4 35.9 38.3 36.3 37.9C36.7 37.4 38 35.9 38.5 35.2C38.9 34.5 39.4 34.6 40 34.9C40.6 35.1 43.7 36.7 44.4 37C45.1 37.3 45.5 37.5 45.7 37.8C45.9 38.1 45.9 39.4 45.5 40.5L41.5 38.6Z"
        fill="#FFFFFF"
      />
    </svg>
  );
}

/** Crisp Google Sheets mark for the orchestration orbit. */
function GoogleSheetsOrbitMark() {
  return (
    <svg viewBox="0 0 64 64" fill="none">
      <rect x="12" y="6" width="40" height="52" rx="6" fill="#0F9D58" />
      <path d="M38 6L52 20H42C39.8 20 38 18.2 38 16V6Z" fill="#87CEAC" />
      <rect
        x="20"
        y="28"
        width="24"
        height="18"
        rx="2"
        stroke="#FFFFFF"
        strokeWidth="2.6"
      />
      <line x1="20" y1="34" x2="44" y2="34" stroke="#FFFFFF" strokeWidth="2.4" />
      <line x1="20" y1="40" x2="44" y2="40" stroke="#FFFFFF" strokeWidth="2.4" />
      <line x1="30" y1="28" x2="30" y2="46" stroke="#FFFFFF" strokeWidth="2.4" />
    </svg>
  );
}
