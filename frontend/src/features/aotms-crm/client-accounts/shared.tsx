"use client";

import * as React from "react";
import { X } from "lucide-react";

import { cn } from "@/lib/utils";

/**
 * Names, badges and helpers shared by the Client Accounts screens. The labels
 * match the CRM's own Client Accounts (crm.aotms.com) word for word, so the
 * two never describe the same client differently.
 */

export const PLAN_NAMES: Record<string, string> = {
  basic: "Free",
  messaging: "Standard",
  voice: "Premium",
  standard: "Custom · CRM + WhatsApp",
  premium: "Custom · All products",
};
export const PLAN_GROUPS: Record<string, string> = {
  free: "Free",
  standard: "Standard",
  premium: "Premium",
  custom: "Custom",
};
export const TRIAL_STATES: Record<string, string> = {
  pending: "Not signed in yet",
  running: "Trial running",
  expired: "Trial ended",
  suspended: "Paused",
  converted: "Became paid client",
};
export const STATUS_NAMES: Record<string, string> = {
  trial: "Trial",
  active: "Active",
  grace: "Due — grace",
  expired: "Expired",
  suspended: "Suspended",
  inactive: "Inactive",
};
export const ROLE_NAMES: Record<string, string> = {
  client_admin: "Client Admin",
  manager: "Manager",
  caller: "Caller",
};

export interface Subscription {
  seats?: number;
  cycle?: "monthly" | "quarterly";
  renewalDate?: string;
  startDate?: string;
  pricePerUser?: number;
  setupFee?: number;
  setupFeePaid?: boolean;
  scheduledPlan?: string;
}

export interface Trial {
  state?: string;
  startedAt?: string;
  endsAt?: string;
}

export interface Client {
  _id: string;
  name: string;
  ownerName?: string;
  phone?: string;
  email?: string;
  city?: string;
  industry?: string;
  gstNo?: string;
  address?: string;
  leadSources?: string[];
  plan: string;
  planGroup?: string;
  status: string;
  seatsUsed: number;
  mrr?: number;
  isInternal?: boolean;
  starterTrial?: boolean;
  trial?: Trial | null;
  subscription?: Subscription;
  createdAt?: string;
}

export interface Employee {
  _id: string;
  name: string;
  email: string;
  phone?: string;
  clientRole?: string;
  designation?: string;
  employeeId?: string;
  effectivePlan?: string;
  planSource?: "override" | "inherited";
  isActive: boolean;
  isAdmin?: boolean;
  manageClients?: boolean;
  canCreateTrials?: boolean;
  lastActiveAt?: string;
}

export interface ActivityLog {
  _id: string;
  action: string;
  actorName?: string;
  targetType?: string;
  targetName?: string;
  oldValue?: unknown;
  newValue?: unknown;
  note?: string;
  createdAt: string;
}

export const inr = (n: unknown) => `₹${Math.round(Number(n) || 0).toLocaleString("en-IN")}`;
export const fmtDate = (d?: string | null) =>
  d ? new Date(d).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" }) : "—";
export const fmtDateTime = (d?: string | null) =>
  d
    ? new Date(d).toLocaleString("en-IN", {
        day: "2-digit",
        month: "short",
        year: "numeric",
        hour: "numeric",
        minute: "2-digit",
      })
    : "—";
export const errMsg = (e: unknown, fallback = "Something went wrong.") =>
  e instanceof Error && e.message ? e.message : fallback;

/** Badge colours, as in the CRM. */
const BADGE: Record<string, string> = {
  free: "bg-emerald-100 text-emerald-700",
  basic: "bg-emerald-100 text-emerald-700",
  running: "bg-emerald-100 text-emerald-700",
  standard: "bg-sky-100 text-sky-800",
  messaging: "bg-sky-100 text-sky-800",
  converted: "bg-sky-100 text-sky-800",
  premium: "bg-gradient-to-r from-orange-100 to-amber-100 text-orange-800",
  voice: "bg-gradient-to-r from-orange-100 to-amber-100 text-orange-800",
  custom: "bg-violet-100 text-violet-700",
  trial: "bg-violet-100 text-violet-700",
  active: "bg-green-100 text-green-700",
  grace: "bg-amber-100 text-amber-700",
  suspended: "bg-red-100 text-red-700",
  expired: "bg-slate-100 text-slate-500",
  inactive: "bg-slate-100 text-slate-500",
  pending: "bg-slate-100 text-slate-600",
  website: "bg-orange-100 text-orange-800",
  aotms: "bg-slate-100 text-slate-600",
  override: "bg-orange-100 text-orange-800",
  inherited: "bg-slate-100 text-slate-500",
  internal: "border border-dashed border-sky-300 bg-sky-50 text-sky-900",
};
const PLAN_BADGE: Record<string, string> = {
  basic: "free",
  messaging: "standard",
  voice: "premium",
  standard: "custom",
  premium: "custom",
};

export function Badge({ tone, children }: { tone: string; children: React.ReactNode }) {
  return (
    <span
      className={cn(
        "inline-flex items-center whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-semibold",
        BADGE[tone] ?? "bg-secondary text-foreground",
      )}
    >
      {children}
    </span>
  );
}

export function PlanBadge({ plan, trial }: { plan?: string; trial?: boolean }) {
  if (!plan && !trial) return null;
  if (trial) return <Badge tone="free">Free trial</Badge>;
  return (
    <Badge tone={PLAN_BADGE[plan!] ?? plan!}>
      {plan === "voice" ? "★ " : ""}
      {PLAN_NAMES[plan!] ?? plan}
    </Badge>
  );
}

export function StatusBadge({ status }: { status: string }) {
  return <Badge tone={status}>{STATUS_NAMES[status] ?? status}</Badge>;
}

export function InternalBadge() {
  return <Badge tone="internal">AOTMS · Internal</Badge>;
}

export const FIELD = "flex flex-col gap-1 text-xs font-medium text-muted-foreground";
export const INPUT =
  "h-9 w-full rounded-md border border-input bg-background px-3 text-sm text-foreground outline-none focus-visible:ring-[3px] focus-visible:ring-ring/40 disabled:opacity-60";
export const CARD = "rounded-xl border border-border bg-card shadow-xs";
export const NOTE = "rounded-lg border border-sky-200 bg-sky-50 px-3 py-2 text-sm text-sky-900";
export const ERROR = "rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700";

export function Modal({
  title,
  onClose,
  children,
  footer,
  wide,
}: {
  title: string;
  onClose: () => void;
  children: React.ReactNode;
  footer?: React.ReactNode;
  wide?: boolean;
}) {
  React.useEffect(() => {
    const onKey = (event: KeyboardEvent) => event.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/40 p-4 sm:items-center"
      onMouseDown={(event) => event.target === event.currentTarget && onClose()}
    >
      <div
        aria-label={title}
        aria-modal="true"
        className={cn("w-full rounded-xl bg-card shadow-xl", wide ? "max-w-3xl" : "max-w-lg")}
        role="dialog"
      >
        <div className="flex items-center justify-between border-b border-border px-5 py-3">
          <h2 className="text-base font-semibold">{title}</h2>
          <button aria-label="Close" className="rounded-md p-1 text-muted-foreground hover:bg-secondary" onClick={onClose} type="button">
            <X aria-hidden className="size-4" />
          </button>
        </div>
        <div className="space-y-4 px-5 py-4">{children}</div>
        {footer ? <div className="flex justify-end gap-2 border-t border-border px-5 py-3">{footer}</div> : null}
      </div>
    </div>
  );
}

const LOG_TEXT: Record<string, string> = {
  trial_access_given: "allowed trial clients for",
  trial_access_removed: "stopped trial clients for",
  client_created: "created the client",
  details_updated: "updated client details",
  employee_added: "added employee",
  employee_updated: "updated employee",
  employee_deactivated: "deactivated",
  employee_reactivated: "reactivated",
  password_reset: "reset the password for",
  override_set: "gave an account plan to",
  override_removed: "removed the account plan from",
  package_change: "changed the package",
  suspend: "suspended the client",
  reactivate: "reactivated the client",
  renew: "renewed the subscription",
};

export function describeLog(l: ActivityLog) {
  const verb = LOG_TEXT[l.action] ?? l.action.replace(/_/g, " ");
  const who = l.targetType === "user" ? ` ${l.targetName ?? ""}` : "";
  let detail = "";
  if (l.action === "override_set") {
    detail = `: ${PLAN_NAMES[String(l.oldValue)] ?? "client plan"} → ${PLAN_NAMES[String(l.newValue)] ?? l.newValue}`;
  }
  const oldPkg = l.oldValue as { plan?: string } | null;
  const newPkg = l.newValue as { plan?: string; seats?: number; cycle?: string } | null;
  if (l.action === "package_change" && oldPkg && newPkg) {
    detail = `: ${PLAN_NAMES[oldPkg.plan ?? ""] ?? oldPkg.plan} → ${PLAN_NAMES[newPkg.plan ?? ""] ?? newPkg.plan}, ${newPkg.seats} seats, ${newPkg.cycle}`;
  }
  if (l.note) detail += ` (${l.note})`;
  return `${l.actorName || "Someone"} ${verb}${who}${detail}`;
}

/** A CSV file the browser downloads; every cell quoted. */
export function downloadCsv(filename: string, rows: unknown[][]) {
  const csv = rows.map((r) => r.map((v) => `"${String(v ?? "").replace(/"/g, '""')}"`).join(",")).join("\n");
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));
  a.download = filename;
  a.click();
  URL.revokeObjectURL(a.href);
}
