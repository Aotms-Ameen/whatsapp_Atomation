"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import {
  AlertCircle,
  ArrowRight,
  BarChart3,
  Bot,
  CalendarClock,
  CheckCircle2,
  Clock,
  FileText,
  Inbox,
  Megaphone,
  MousePointerClick,
  QrCode,
  RefreshCw,
  Send,
  Sparkles,
  Target,
  Upload,
  Wallet,
} from "lucide-react";

import type {
  AnalyticsHour,
  AnalyticsOverview,
  AnalyticsPoint,
  AnalyticsPricing,
  AnalyticsReport,
} from "@/features/analytics/api";
import type { FollowUpTask } from "@/features/crm/api";
import { shortDate } from "@/features/crm/format";
import type { ConnectionStatus } from "@/lib/api/whatsapp-status";
import { cn } from "@/lib/utils";
import { money } from "./spend-card";

const DONUT_COLORS = [
  "#2563eb", // Cobalt
  "#f97316", // Brand Orange (10% accent)
  "#10b981", // Emerald
  "#8b5cf6", // Violet
  "#06b6d4", // Cyan
] as const;

export function OverviewAnalyticsSections({
  overview,
  report,
  tasks,
  whatsapp,
  loading = false,
  syncing,
  onSync,
}: {
  overview: AnalyticsOverview | null;
  report: AnalyticsReport | null;
  tasks: FollowUpTask[];
  whatsapp: ConnectionStatus;
  loading?: boolean;
  syncing: boolean;
  onSync: () => void;
}) {
  if (loading && !overview && !report) {
    return <AnalyticsSectionsSkeleton />;
  }

  return (
    <div className="space-y-5 px-5 pb-6 lg:px-7">
      {/* 1. Quick Actions Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2.5 rounded-2xl border border-slate-200/80 bg-slate-50/75 px-3.5 py-2.5">
        <div className="flex flex-wrap items-center gap-2">
          <Link
            href="/workspace/campaigns"
            className="inline-flex h-8 items-center gap-1.5 rounded-full bg-linear-to-r from-[#f97316] to-[#ea580c] px-3.5 text-[12px] font-semibold text-white shadow-[0_6px_14px_-6px_rgba(249,115,22,0.7)] transition hover:brightness-110"
          >
            <Megaphone className="size-3.5" />
            New Campaign
          </Link>
          <Link
            href="/workspace/contacts"
            className="inline-flex h-8 items-center gap-1.5 rounded-full border border-slate-200 bg-white px-3.5 text-[12px] font-medium text-slate-700 transition hover:border-blue-300 hover:text-blue-700"
          >
            <Upload className="size-3.5" />
            Import Contacts
          </Link>
          <Link
            href="/workspace/qr-codes"
            className="inline-flex h-8 items-center gap-1.5 rounded-full border border-slate-200 bg-white px-3.5 text-[12px] font-medium text-slate-700 transition hover:border-blue-300 hover:text-blue-700"
          >
            <QrCode className="size-3.5" />
            Create QR Code
          </Link>
          <Link
            href="/workspace/chatbot"
            className="inline-flex h-8 items-center gap-1.5 rounded-full border border-slate-200 bg-white px-3.5 text-[12px] font-medium text-slate-700 transition hover:border-blue-300 hover:text-blue-700"
          >
            <Bot className="size-3.5" />
            Bot Flows
          </Link>
        </div>

        <button
          type="button"
          onClick={onSync}
          disabled={syncing}
          className="inline-flex h-8 items-center gap-1.5 rounded-full border border-slate-200 bg-white px-3.5 text-[12px] font-semibold text-slate-700 shadow-2xs transition hover:border-blue-300 hover:bg-blue-50 hover:text-blue-700 disabled:opacity-60"
        >
          <RefreshCw className={cn("size-3.5", syncing && "animate-spin")} />
          {syncing ? "Syncing Meta…" : "Sync Meta Data"}
        </button>
      </div>

      {/* 2. Interactive Visual WhatsApp Automation Flowchart */}
      <AutomationFlowchartCard
        overview={overview}
        report={report}
        tasksCount={tasks.length}
        whatsapp={whatsapp}
      />

      {/* 3. Conversion Funnel + 24-Hour Inbound vs Outbound */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <MessageFunnelCard overview={overview} report={report} />
        <HourlyFlowChartCard hours={overview?.hourly ?? []} />
      </div>

      {/* 4. Daily Trend Line Graph + Meta Spend Donut */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        <div className="lg:col-span-7">
          <DailyTrendChartCard
            daily={overview?.daily ?? []}
            days={overview?.window?.days ?? 28}
          />
        </div>
        <div className="lg:col-span-5">
          <SpendDonutCard
            pricing={overview?.pricing ?? []}
            currency={overview?.currency ?? report?.currency ?? "USD"}
          />
        </div>
      </div>

      {/* 5. Top Performing Templates + Urgent Follow-Ups */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        <div className="lg:col-span-7">
          <TopTemplatesCard
            templates={report?.templates ?? []}
            currency={report?.currency ?? overview?.currency ?? "USD"}
          />
        </div>
        <div className="lg:col-span-5">
          <UrgentFollowUpsCard tasks={tasks} />
        </div>
      </div>
    </div>
  );
}

/** 5-Stage Connected Visual WhatsApp Automation Pipeline Flowchart */
function AutomationFlowchartCard({
  overview,
  report,
  tasksCount,
  whatsapp,
}: {
  overview: AnalyticsOverview | null;
  report: AnalyticsReport | null;
  tasksCount: number;
  whatsapp: ConnectionStatus;
}) {
  const inbound = overview?.totals?.inbound ?? 0;
  const templatesCount = report?.totals?.templates ?? report?.templates.length ?? 0;
  const deliveryRate =
    overview?.totals?.deliveryRate != null
      ? `${Math.round(overview.totals.deliveryRate * 100)}%`
      : whatsapp.state === "live"
        ? "Live"
        : "Setup";

  const nodes = [
    {
      step: "01",
      title: "Incoming Chat",
      metric: `${fmt(inbound)} inbound`,
      href: "/workspace/inbox",
      icon: Inbox,
      accent: "bg-blue-50 text-blue-700 ring-blue-200",
    },
    {
      step: "02",
      title: "AI & Bot Trigger",
      metric: whatsapp.state === "live" ? "Auto active" : "Ready",
      href: "/workspace/chatbot",
      icon: Bot,
      accent: "bg-indigo-50 text-indigo-700 ring-indigo-200",
    },
    {
      step: "03",
      title: "Meta Templates",
      metric: `${templatesCount} active`,
      href: "/workspace/templates",
      icon: FileText,
      accent: "bg-orange-50 text-orange-600 ring-orange-200",
    },
    {
      step: "04",
      title: "CRM Follow-up",
      metric: `${tasksCount} open`,
      href: "/workspace/crm",
      icon: Target,
      accent: "bg-pink-50 text-pink-700 ring-pink-200",
    },
    {
      step: "05",
      title: "Delivery Rate",
      metric: deliveryRate,
      href: "/workspace/analytics",
      icon: CheckCircle2,
      accent: "bg-emerald-50 text-emerald-700 ring-emerald-200",
    },
  ];

  return (
    <div className="rounded-[1.5rem] border border-slate-200/80 bg-white/90 p-4 shadow-[0_6px_24px_-14px_rgba(15,23,42,0.12)] sm:p-5">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-[15px] font-semibold text-slate-900">
            WhatsApp Automation Workflow Pipeline
          </h2>
          <p className="text-[12px] text-slate-500">
            Click any stage to jump straight into that module
          </p>
        </div>
        <span className="inline-flex items-center gap-1.5 rounded-full bg-orange-50 px-3 py-1 text-[11px] font-semibold text-orange-600 ring-1 ring-orange-200/80">
          <Sparkles className="size-3" />
          End-to-End Flow
        </span>
      </div>

      <div className="grid grid-cols-1 gap-3 md:grid-cols-5">
        {nodes.map((node, index) => {
          const Icon = node.icon;
          return (
            <div key={node.step} className="relative flex items-center">
              <Link
                href={node.href}
                className="group flex w-full flex-col gap-2.5 rounded-2xl border border-slate-200/85 bg-slate-50/70 p-3.5 transition hover:-translate-y-0.5 hover:border-blue-300 hover:bg-white hover:shadow-md"
              >
                <div className="flex items-center justify-between">
                  <span
                    className={cn(
                      "grid size-9 place-items-center rounded-xl ring-1",
                      node.accent,
                    )}
                  >
                    <Icon className="size-4" />
                  </span>
                  <span className="text-[10.5px] font-bold tracking-wider text-slate-400">
                    STEP {node.step}
                  </span>
                </div>
                <div>
                  <p className="text-[13px] font-semibold text-slate-900 group-hover:text-blue-700">
                    {node.title}
                  </p>
                  <p className="mt-0.5 text-[11.5px] font-medium text-slate-500 tabular-nums">
                    {node.metric}
                  </p>
                </div>
              </Link>

              {index < nodes.length - 1 ? (
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute -right-3 z-10 hidden size-6 place-items-center rounded-full border border-slate-200 bg-white text-slate-400 shadow-2xs md:grid"
                >
                  <ArrowRight className="size-3" />
                </span>
              ) : null}
            </div>
          );
        })}
      </div>
    </div>
  );
}

/** Conversion Funnel: Sent -> Delivered -> Read -> Clicked */
function MessageFunnelCard({
  overview,
  report,
}: {
  overview: AnalyticsOverview | null;
  report: AnalyticsReport | null;
}) {
  const sent = report?.totals?.sent ?? overview?.totals?.sent ?? 0;
  const delivered =
    report?.totals?.delivered ?? overview?.totals?.delivered ?? 0;
  const read = report?.totals?.read ?? 0;
  const clicked = report?.totals?.clicked ?? 0;

  const base = Math.max(sent, 1);
  const stages = [
    {
      label: "Sent",
      value: sent,
      pct: sent > 0 ? 100 : 0,
      color: "from-[#1e3a8a] to-[#2563eb]",
      icon: Send,
    },
    {
      label: "Delivered",
      value: delivered,
      pct: sent > 0 ? Math.round((delivered / base) * 100) : 0,
      color: "from-[#2563eb] to-[#38bdf8]",
      icon: CheckCircle2,
    },
    {
      label: "Read",
      value: read,
      pct: sent > 0 ? Math.round((read / base) * 100) : 0,
      color: "from-[#059669] to-[#34d399]",
      icon: Inbox,
    },
    {
      label: "Link Clicks",
      value: clicked,
      pct: sent > 0 ? Math.round((clicked / base) * 100) : 0,
      color: "from-[#ea580c] to-[#fb923c]",
      icon: MousePointerClick,
    },
  ];

  return (
    <div className="rounded-[1.5rem] border border-slate-200/80 bg-white/90 p-5 shadow-[0_6px_24px_-14px_rgba(15,23,42,0.12)]">
      <div className="mb-4 flex items-center justify-between gap-2">
        <div>
          <h3 className="text-[15px] font-semibold text-slate-900">
            Message Conversion Funnel
          </h3>
          <p className="text-[12px] text-slate-500">
            Sent → Delivered → Read → Clicked
          </p>
        </div>
        <Link
          href="/workspace/analytics"
          className="text-[12px] font-semibold text-blue-600 hover:underline"
        >
          Full report
        </Link>
      </div>

      <div className="space-y-3.5">
        {stages.map((stage) => {
          const Icon = stage.icon;
          return (
            <div key={stage.label} className="space-y-1.5">
              <div className="flex items-center justify-between text-[12.5px]">
                <span className="inline-flex items-center gap-2 font-medium text-slate-700">
                  <Icon className="size-3.5 text-slate-500" />
                  {stage.label}
                </span>
                <span className="font-semibold text-slate-900 tabular-nums">
                  {fmt(stage.value)}{" "}
                  <span className="ml-1 text-[11px] font-medium text-slate-400">
                    ({stage.pct}%)
                  </span>
                </span>
              </div>
              <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-100">
                <div
                  className={cn(
                    "h-full rounded-full bg-linear-to-r transition-all duration-500",
                    stage.color,
                  )}
                  style={{
                    width: `${stage.value > 0 ? Math.max(6, Math.min(100, stage.pct)) : 0}%`,
                  }}
                />
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

/** 24-Hour Inbound vs Outbound Peak Traffic Bar Graph */
function HourlyFlowChartCard({ hours }: { hours: AnalyticsHour[] }) {
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);

  const buckets = useMemo(() => {
    const map = new Map<
      number,
      { label: string; inbound: number; outbound: number }
    >();
    for (const h of hours) {
      const dt = new Date(h.start);
      const key = Date.UTC(
        dt.getUTCFullYear(),
        dt.getUTCMonth(),
        dt.getUTCDate(),
        dt.getUTCHours(),
      );
      const existing = map.get(key) ?? {
        label: dt.toLocaleTimeString(undefined, { hour: "2-digit" }),
        inbound: 0,
        outbound: 0,
      };
      existing.inbound += h.inbound;
      existing.outbound += Math.max(0, h.sent - h.inbound);
      map.set(key, existing);
    }
    return [...map.entries()]
      .sort(([a], [b]) => a - b)
      .slice(-16)
      .map(([, v]) => v);
  }, [hours]);

  const maxVal = Math.max(
    1,
    ...buckets.map((b) => Math.max(b.inbound, b.outbound)),
  );
  const active = hoveredIdx !== null ? buckets[hoveredIdx] : null;

  return (
    <div className="flex flex-col justify-between rounded-[1.5rem] border border-slate-200/80 bg-white/90 p-5 shadow-[0_6px_24px_-14px_rgba(15,23,42,0.12)]">
      <div className="mb-3 flex items-start justify-between gap-2">
        <div>
          <h3 className="text-[15px] font-semibold text-slate-900">
            24-Hour Inbound vs Outbound
          </h3>
          <p className="text-[12px] text-slate-500">
            {active
              ? `${active.label}: ${fmt(active.outbound)} outbound · ${fmt(active.inbound)} inbound`
              : "Peak customer reply hours from Meta"}
          </p>
        </div>
        <div className="flex items-center gap-3 text-[11px] font-medium text-slate-600">
          <span className="inline-flex items-center gap-1">
            <span className="size-2 rounded-full bg-[#2563eb]" />
            Outbound
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="size-2 rounded-full bg-[#10b981]" />
            Inbound
          </span>
        </div>
      </div>

      {buckets.length === 0 ? (
        <div className="grid h-40 place-items-center rounded-2xl border border-dashed border-slate-200 bg-slate-50/70 text-[12.5px] text-slate-500">
          <div className="flex items-center gap-2">
            <Clock className="size-4 text-slate-400" />
            Waiting for hourly Meta traffic data
          </div>
        </div>
      ) : (
        <div className="flex h-40 items-end gap-1.5 pt-4">
          {buckets.map((bucket, idx) => {
            const outH = Math.max(
              6,
              Math.round((bucket.outbound / maxVal) * 100),
            );
            const inH = Math.max(
              6,
              Math.round((bucket.inbound / maxVal) * 100),
            );
            return (
              <div
                key={`${bucket.label}-${idx}`}
                onMouseEnter={() => setHoveredIdx(idx)}
                onMouseLeave={() => setHoveredIdx(null)}
                className="group flex h-full flex-1 flex-col items-center justify-end gap-1"
              >
                <div className="flex h-full w-full items-end justify-center gap-0.5">
                  <span
                    style={{ height: `${outH}%` }}
                    className="w-2 rounded-t-full bg-[#2563eb]/85 transition group-hover:bg-[#1d4ed8]"
                  />
                  <span
                    style={{ height: `${inH}%` }}
                    className="w-2 rounded-t-full bg-[#10b981]/85 transition group-hover:bg-[#059669]"
                  />
                </div>
                <span className="text-[9.5px] text-slate-400 tabular-nums">
                  {idx % 3 === 0 ? bucket.label : ""}
                </span>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

/** Interactive Daily Sent vs Delivered Area/Line Trend Graph */
function DailyTrendChartCard({
  daily,
  days,
}: {
  daily: AnalyticsPoint[];
  days: number;
}) {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);
  const points = daily.slice(-28);

  const width = 560;
  const height = 165;
  const padX = 14;
  const padY = 16;
  const maxVal = Math.max(
    1,
    ...points.map((p) => Math.max(p.sent, p.delivered)),
  );

  const coords = points.map((p, i) => {
    const x =
      points.length <= 1
        ? width / 2
        : padX + (i / (points.length - 1)) * (width - padX * 2);
    const ySent = height - padY - (p.sent / maxVal) * (height - padY * 2);
    const yDel = height - padY - (p.delivered / maxVal) * (height - padY * 2);
    return { x, ySent, yDel, point: p };
  });

  const sentLine = coords.map((c, i) => `${i === 0 ? "M" : "L"}${c.x},${c.ySent}`).join(" ");
  const delLine = coords.map((c, i) => `${i === 0 ? "M" : "L"}${c.x},${c.yDel}`).join(" ");
  const areaPath =
    coords.length > 1
      ? `${sentLine} L${coords[coords.length - 1].x},${height - padY} L${coords[0].x},${height - padY} Z`
      : "";

  const active = hoverIdx !== null ? coords[hoverIdx] : null;

  return (
    <div className="flex h-full flex-col justify-between rounded-[1.5rem] border border-slate-200/80 bg-white/90 p-5 shadow-[0_6px_24px_-14px_rgba(15,23,42,0.12)]">
      <div className="mb-3 flex flex-wrap items-start justify-between gap-2">
        <div>
          <h3 className="text-[15px] font-semibold text-slate-900">
            Daily Delivery Trend
          </h3>
          <p className="text-[12px] text-slate-500">
            {active
              ? `${dayLabel(active.point.start)} — ${fmt(active.point.sent)} sent · ${fmt(active.point.delivered)} delivered`
              : `Last ${days} days sent vs delivered volume`}
          </p>
        </div>
        <div className="flex items-center gap-3 text-[11px] font-medium text-slate-600">
          <span className="inline-flex items-center gap-1">
            <span className="size-2 rounded-full bg-[#2563eb]" />
            Sent
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="size-2 rounded-full bg-[#10b981]" />
            Delivered
          </span>
        </div>
      </div>

      {points.length < 2 ? (
        <div className="grid h-44 place-items-center rounded-2xl border border-dashed border-slate-200 bg-slate-50/70 text-[12.5px] text-slate-500">
          <div className="flex items-center gap-2">
            <BarChart3 className="size-4 text-slate-400" />
            Trend curve appears once Meta reports 2+ days of traffic
          </div>
        </div>
      ) : (
        <div className="relative h-44 w-full">
          <svg
            viewBox={`0 0 ${width} ${height}`}
            className="size-full overflow-visible"
          >
            <defs>
              <linearGradient id="dailyAreaGrad" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#2563eb" stopOpacity="0.24" />
                <stop offset="100%" stopColor="#2563eb" stopOpacity="0.01" />
              </linearGradient>
            </defs>
            <path d={areaPath} fill="url(#dailyAreaGrad)" />
            <path
              d={sentLine}
              fill="none"
              stroke="#2563eb"
              strokeWidth="2.5"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            <path
              d={delLine}
              fill="none"
              stroke="#10b981"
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
                  fill={hoverIdx === idx ? "#1d4ed8" : "#ffffff"}
                  stroke="#2563eb"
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
      )}
    </div>
  );
}

/** Meta Pricing & Spend Breakdown SVG Donut Chart */
function SpendDonutCard({
  pricing,
  currency,
}: {
  pricing: AnalyticsPricing[];
  currency: string;
}) {
  const totalCost = pricing.reduce((acc, r) => acc + (r.cost ?? 0), 0);
  const totalVolume = pricing.reduce((acc, r) => acc + r.volume, 0);
  const base = Math.max(totalVolume, 1);

  const radius = 44;
  const circumference = 2 * Math.PI * radius;

  const segments = useMemo(() => {
    let offsetAcc = 0;
    return pricing.slice(0, 5).map((row, idx) => {
      const share = row.volume / base;
      const length = share * circumference;
      const dashOffset = -offsetAcc;
      offsetAcc += length;
      return {
        ...row,
        color: DONUT_COLORS[idx % DONUT_COLORS.length],
        length,
        dashOffset,
        pct: Math.round(share * 100),
      };
    });
  }, [pricing, base, circumference]);

  return (
    <div className="flex h-full flex-col justify-between rounded-[1.5rem] border border-slate-200/80 bg-white/90 p-5 shadow-[0_6px_24px_-14px_rgba(15,23,42,0.12)]">
      <div className="mb-3 flex items-center justify-between gap-2">
        <div>
          <h3 className="text-[15px] font-semibold text-slate-900">
            Meta Spend Breakdown
          </h3>
          <p className="text-[12px] text-slate-500">
            By WhatsApp pricing category
          </p>
        </div>
        <Wallet className="size-4 text-slate-400" />
      </div>

      {segments.length === 0 ? (
        <div className="grid h-44 place-items-center rounded-2xl border border-dashed border-slate-200 bg-slate-50/70 text-[12.5px] text-slate-500">
          No Meta billing breakdown reported yet
        </div>
      ) : (
        <div className="flex flex-col items-center gap-4 sm:flex-row">
          <div className="relative grid size-32 shrink-0 place-items-center">
            <svg viewBox="0 0 112 112" className="size-full -rotate-90">
              <circle
                cx="56"
                cy="56"
                r={radius}
                fill="none"
                stroke="#f1f5f9"
                strokeWidth="12"
              />
              {segments.map((seg) => (
                <circle
                  key={seg.category}
                  cx="56"
                  cy="56"
                  r={radius}
                  fill="none"
                  stroke={seg.color}
                  strokeWidth="12"
                  strokeDasharray={`${seg.length} ${circumference}`}
                  strokeDashoffset={seg.dashOffset}
                />
              ))}
            </svg>
            <div className="absolute text-center">
              <p className="text-[10px] font-medium text-slate-400">TOTAL</p>
              <p className="text-[14px] font-bold text-slate-900 tabular-nums">
                {money(totalCost, currency)}
              </p>
            </div>
          </div>

          <ul className="w-full flex-1 space-y-2 text-[12px]">
            {segments.map((seg) => (
              <li
                key={seg.category}
                className="flex items-center justify-between gap-2"
              >
                <span className="inline-flex min-w-0 items-center gap-2 font-medium text-slate-700">
                  <span
                    className="size-2.5 shrink-0 rounded-full"
                    style={{ backgroundColor: seg.color }}
                  />
                  <span className="truncate capitalize">
                    {seg.category.toLowerCase()}
                  </span>
                </span>
                <span className="shrink-0 font-semibold text-slate-900 tabular-nums">
                  {seg.cost !== null
                    ? money(seg.cost, currency)
                    : `${fmt(seg.volume)}`}
                  <span className="ml-1 text-[10.5px] font-normal text-slate-400">
                    {seg.pct}%
                  </span>
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

/** Top Performing Meta Templates Leaderboard */
function TopTemplatesCard({
  templates,
  currency,
}: {
  templates: AnalyticsReport["templates"];
  currency: string;
}) {
  const top = useMemo(
    () => [...templates].sort((a, b) => b.sent - a.sent).slice(0, 5),
    [templates],
  );

  return (
    <div className="flex h-full flex-col rounded-[1.5rem] border border-slate-200/80 bg-white/90 p-5 shadow-[0_6px_24px_-14px_rgba(15,23,42,0.12)]">
      <div className="mb-3 flex items-center justify-between gap-2">
        <div>
          <h3 className="text-[15px] font-semibold text-slate-900">
            Top Performing Templates
          </h3>
          <p className="text-[12px] text-slate-500">
            Highest sent &amp; read performance
          </p>
        </div>
        <Link
          href="/workspace/templates"
          className="text-[12px] font-semibold text-blue-600 hover:underline"
        >
          View all
        </Link>
      </div>

      {top.length === 0 ? (
        <div className="grid flex-1 place-items-center rounded-2xl border border-dashed border-slate-200 bg-slate-50/70 py-8 text-[12.5px] text-slate-500">
          Sync Meta analytics or send a template campaign to see rankings here.
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-[12.5px]">
            <thead>
              <tr className="border-b border-slate-100 text-[11px] font-semibold text-slate-400 uppercase">
                <th className="pb-2">Template</th>
                <th className="pb-2 text-right">Sent</th>
                <th className="pb-2 text-right">Read %</th>
                <th className="pb-2 text-right">Clicks</th>
                <th className="pb-2 text-right">Spend</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {top.map((tpl) => {
                const readPct =
                  tpl.sent > 0 ? Math.round((tpl.read / tpl.sent) * 100) : 0;
                return (
                  <tr
                    key={tpl.templateId}
                    className="transition hover:bg-slate-50/80"
                  >
                    <td className="py-2.5 pr-3">
                      <p className="max-w-[190px] truncate font-semibold text-slate-900">
                        {tpl.name}
                      </p>
                      {tpl.category ? (
                        <span className="text-[10.5px] text-slate-400 uppercase">
                          {tpl.category}
                        </span>
                      ) : null}
                    </td>
                    <td className="py-2.5 text-right font-medium text-slate-700 tabular-nums">
                      {fmt(tpl.sent)}
                    </td>
                    <td className="py-2.5 text-right font-semibold text-emerald-600 tabular-nums">
                      {readPct}%
                    </td>
                    <td className="py-2.5 text-right text-slate-700 tabular-nums">
                      {fmt(tpl.clicked)}
                    </td>
                    <td className="py-2.5 text-right font-medium text-slate-900 tabular-nums">
                      {tpl.spent !== null ? money(tpl.spent, currency) : "—"}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

/** Urgent / Overdue Follow-ups & Live Inbox Queue */
function UrgentFollowUpsCard({ tasks }: { tasks: FollowUpTask[] }) {
  const sorted = useMemo(
    () =>
      [...tasks]
        .sort((a, b) => Number(b.overdue) - Number(a.overdue))
        .slice(0, 5),
    [tasks],
  );

  return (
    <div className="flex h-full flex-col rounded-[1.5rem] border border-slate-200/80 bg-white/90 p-5 shadow-[0_6px_24px_-14px_rgba(15,23,42,0.12)]">
      <div className="mb-3 flex items-center justify-between gap-2">
        <div>
          <h3 className="text-[15px] font-semibold text-slate-900">
            Urgent Follow-ups &amp; Queue
          </h3>
          <p className="text-[12px] text-slate-500">
            {tasks.length} open lead follow-ups
          </p>
        </div>
        <Link
          href="/workspace/inbox"
          className="text-[12px] font-semibold text-blue-600 hover:underline"
        >
          Open inbox
        </Link>
      </div>

      {sorted.length === 0 ? (
        <div className="grid flex-1 place-items-center rounded-2xl border border-dashed border-slate-200 bg-slate-50/70 py-8 text-[12.5px] text-slate-500">
          All caught up! Interested leads appear here automatically.
        </div>
      ) : (
        <ul className="divide-y divide-slate-100">
          {sorted.map((task) => (
            <li key={task.id}>
              <Link
                href={`/workspace/inbox?conversation=${encodeURIComponent(task.conversationId)}`}
                className="flex items-center gap-3 py-2.5 transition hover:bg-slate-50/80"
              >
                <span
                  className={cn(
                    "grid size-8 shrink-0 place-items-center rounded-full",
                    task.overdue
                      ? "bg-red-50 text-red-600"
                      : "bg-blue-50 text-blue-600",
                  )}
                >
                  {task.overdue ? (
                    <AlertCircle className="size-4" />
                  ) : (
                    <CalendarClock className="size-4" />
                  )}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[13px] font-semibold text-slate-900">
                    {task.title}
                  </p>
                  <p className="truncate text-[11.5px] text-slate-500">
                    {task.contact
                      ? task.contact.name ?? `+${task.contact.waId}`
                      : "WhatsApp lead"}
                  </p>
                </div>
                <span
                  className={cn(
                    "shrink-0 rounded-full px-2.5 py-0.5 text-[10.5px] font-semibold tabular-nums",
                    task.overdue
                      ? "bg-red-50 text-red-600"
                      : "bg-slate-100 text-slate-600",
                  )}
                >
                  {shortDate(task.dueAt)}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function fmt(value: number): string {
  return Math.round(value).toLocaleString("en-US");
}

function dayLabel(iso: string): string {
  return new Date(iso).toLocaleDateString(undefined, {
    day: "numeric",
    month: "short",
  });
}

/** Matching shimmer skeleton shown during lazy chunk load or initial API fetch. */
export function AnalyticsSectionsSkeleton() {
  return (
    <div aria-hidden="true" className="space-y-5 px-5 pb-6 lg:px-7">
      <div className="h-12 animate-pulse rounded-2xl border border-slate-200/70 bg-slate-100/80" />
      <div className="rounded-[1.5rem] border border-slate-200/70 bg-white/90 p-5">
        <div className="mb-4 h-4 w-56 animate-pulse rounded bg-slate-200/80" />
        <div className="grid grid-cols-1 gap-3 md:grid-cols-5">
          {[0, 1, 2, 3, 4].map((i) => (
            <div
              key={i}
              className="h-24 animate-pulse rounded-2xl bg-slate-100"
            />
          ))}
        </div>
      </div>
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <div className="h-56 animate-pulse rounded-[1.5rem] border border-slate-200/70 bg-slate-100/80" />
        <div className="h-56 animate-pulse rounded-[1.5rem] border border-slate-200/70 bg-slate-100/80" />
      </div>
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        <div className="h-56 animate-pulse rounded-[1.5rem] border border-slate-200/70 bg-slate-100/80 lg:col-span-7" />
        <div className="h-56 animate-pulse rounded-[1.5rem] border border-slate-200/70 bg-slate-100/80 lg:col-span-5" />
      </div>
    </div>
  );
}
