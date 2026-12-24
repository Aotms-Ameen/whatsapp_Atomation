"use client";

import * as React from "react";
import Link from "next/link";
import { ArrowUpRight, CalendarClock, UserRound } from "lucide-react";

import { cn } from "@/lib/utils";
import {
  INTEREST_LABELS,
  INTEREST_VALUES,
  type BoardColumn,
  type LeadInterest,
  type PipelineView,
} from "../api";
import { shortDate } from "../format";

const SELECT =
  "h-7 max-w-[8.75rem] rounded-lg border border-slate-200 bg-white px-2 text-[11px] font-medium text-slate-700 outline-none transition hover:border-blue-300 focus-visible:border-[#3b69c7] focus-visible:ring-2 focus-visible:ring-[#3b69c7]/15 disabled:cursor-not-allowed disabled:opacity-60";

const COLUMN_ACCENT: Record<BoardColumn, { dot: string; pill: string }> = {
  NEW: { dot: "bg-slate-400", pill: "bg-slate-100 text-slate-600" },
  INTERESTED: { dot: "bg-[#3b69c7]", pill: "bg-blue-50 text-[#3b69c7]" },
  FOLLOW_UP: { dot: "bg-[#fb923c]", pill: "bg-orange-50 text-orange-600" },
  NOT_INTERESTED: { dot: "bg-slate-300", pill: "bg-slate-100 text-slate-500" },
};

function leadInitials(name: string | null, waId: string): string {
  const src = name?.trim() || waId;
  const parts = src.split(/[\s._-]+/).filter(Boolean);
  if (parts.length === 0) return "?";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
}

/**
 * 4-column responsive glassmorphic Kanban board for WhatsApp Leads.
 * Each card links directly into the Inbox thread while letting managers adjust
 * stages or create follow-ups right from the board.
 */
export function PipelineBoard({
  columns,
  canOverride,
  busyId,
  onOverride,
  onCreateTask,
}: {
  columns: PipelineView["columns"];
  canOverride: boolean;
  busyId: string | null;
  onOverride: (conversationId: string, interest: LeadInterest) => void;
  onCreateTask: (conversationId: string) => void;
}) {
  return (
    <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-4">
      {columns.map((column) => {
        const accent = COLUMN_ACCENT[column.key];
        return (
          <section
            key={column.key}
            aria-label={`${column.label} — ${column.rows.length}`}
            className="flex min-w-0 flex-col rounded-2xl border border-slate-200/80 bg-slate-50/75 p-2.5"
          >
            <header className="flex items-center justify-between gap-2 px-1.5 pb-2.5 pt-1">
              <div className="flex items-center gap-2">
                <span
                  aria-hidden="true"
                  className={cn("size-2 rounded-full", accent.dot)}
                />
                <h2 className="text-[13px] font-semibold tracking-[-0.01em] text-slate-900">
                  {column.label}
                </h2>
              </div>
              <span
                className={cn(
                  "rounded-full px-2 py-0.5 text-[10.5px] font-bold tabular-nums",
                  accent.pill,
                )}
              >
                {column.rows.length}
              </span>
            </header>

            <ul className="flex flex-1 flex-col gap-2.5">
              {column.rows.length === 0 ? (
                <li className="grid flex-1 place-items-center rounded-xl border border-dashed border-slate-200/80 bg-white/50 px-3 py-8 text-center text-[11.5px] text-slate-400">
                  No leads in {column.label.toLowerCase()}
                </li>
              ) : null}

              {column.rows.map((lead) => {
                const name = lead.contact.name ?? `+${lead.contact.waId}`;

                return (
                  <li
                    key={lead.id}
                    className="dash-glass-card group rounded-2xl p-3.5 transition-all duration-150 hover:-translate-y-0.5 hover:border-blue-200/90"
                  >
                    <Link
                      className="block min-w-0 outline-none focus-visible:ring-2 focus-visible:ring-[#3b69c7]/40"
                      href={`/workspace/inbox?conversation=${encodeURIComponent(lead.id)}`}
                    >
                      <div className="flex items-center gap-2.5">
                        <span className="grid size-8 shrink-0 place-items-center rounded-full bg-linear-to-br from-[#4a7cde] to-[#3662c2] text-[10.5px] font-bold text-white shadow-2xs">
                          {leadInitials(lead.contact.name, lead.contact.waId)}
                        </span>
                        <div className="min-w-0 flex-1">
                          <p className="flex items-center gap-1.5">
                            <span className="truncate text-[13px] font-semibold text-slate-900 group-hover:text-[#3b69c7]">
                              {name}
                            </span>
                            {lead.unreadCount > 0 ? (
                              <span className="ml-auto grid h-4.5 min-w-4.5 shrink-0 place-items-center rounded-full bg-[#fdba74] px-1.5 text-[10px] font-bold text-slate-950 tabular-nums">
                                {lead.unreadCount > 99
                                  ? "99+"
                                  : lead.unreadCount}
                              </span>
                            ) : (
                              <ArrowUpRight className="ml-auto size-3.5 shrink-0 text-slate-300 transition group-hover:text-[#3b69c7]" />
                            )}
                          </p>
                          <p className="text-[10.5px] text-slate-400 tabular-nums">
                            {shortDate(lead.lastMessageAt)}
                          </p>
                        </div>
                      </div>

                      <p className="mt-2.5 line-clamp-2 text-[12px] leading-relaxed text-slate-600">
                        {lead.lastMessagePreview ?? "No messages yet"}
                      </p>

                      <div className="mt-2 flex items-center gap-1.5 text-[10.5px] text-slate-500">
                        <UserRound className="size-3 text-slate-400" />
                        <span className="truncate">
                          {lead.assignedTo
                            ? (lead.assignedTo.name ?? "Assigned")
                            : "Unassigned"}
                        </span>
                      </div>
                    </Link>

                    <div className="mt-3 flex items-center justify-between gap-2 border-t border-slate-100 pt-2.5">
                      <span
                        className="min-w-0 flex-1 truncate text-[10.5px] text-slate-400"
                        title={lead.interestReason ?? undefined}
                      >
                        {lead.interestReason ?? "Manual stage"}
                      </span>

                      {canOverride ? (
                        <select
                          aria-label={`Stage for ${name}`}
                          className={SELECT}
                          disabled={busyId === lead.id}
                          onChange={(event) =>
                            onOverride(
                              lead.id,
                              event.target.value as LeadInterest,
                            )
                          }
                          value={lead.interest}
                        >
                          {INTEREST_VALUES.map((value) => (
                            <option key={value} value={value}>
                              {INTEREST_LABELS[value]}
                            </option>
                          ))}
                        </select>
                      ) : null}
                    </div>

                    {lead.openTask ? (
                      <div className="mt-2 flex items-center gap-1.5 rounded-lg bg-orange-50/80 px-2.5 py-1 text-[10.5px] font-semibold text-orange-700">
                        <CalendarClock
                          aria-hidden="true"
                          className="size-3 shrink-0"
                        />
                        <span className="truncate">{lead.openTask.title}</span>
                        <span className="ml-auto shrink-0 tabular-nums">
                          {shortDate(lead.openTask.dueAt)}
                        </span>
                      </div>
                    ) : canOverride ? (
                      <button
                        aria-label={`Create a follow-up for ${name}`}
                        className="mt-2 inline-flex h-7 items-center gap-1.5 rounded-lg bg-blue-50/80 px-2.5 text-[11px] font-semibold text-[#3b69c7] transition hover:bg-[#3b69c7] hover:text-white disabled:cursor-not-allowed disabled:opacity-60"
                        disabled={busyId === lead.id}
                        onClick={() => onCreateTask(lead.id)}
                        type="button"
                      >
                        <CalendarClock aria-hidden="true" className="size-3" />
                        Add follow-up
                      </button>
                    ) : null}
                  </li>
                );
              })}
            </ul>
          </section>
        );
      })}
    </div>
  );
}
