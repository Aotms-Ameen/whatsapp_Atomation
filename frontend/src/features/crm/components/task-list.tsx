"use client";

import * as React from "react";
import Link from "next/link";
import {
  AlertCircle,
  ArrowUpRight,
  CalendarClock,
  Check,
  Loader2,
  MessageCircle,
} from "lucide-react";

import { useToast } from "@/components/ui/toast";
import { cn } from "@/lib/utils";

import { ApiError, taskWhatsApp, updateTask, type FollowUpTask } from "../api";
import { shortDate } from "../format";

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Actionable glassmorphic My Follow-ups queue with overdue indicators,
 * direct Inbox links, and molded tactile action buttons.
 */
export function TaskList({
  tasks,
  onChanged,
}: {
  tasks: FollowUpTask[];
  onChanged: () => void;
}) {
  const toast = useToast();
  const [busy, setBusy] = React.useState<string | null>(null);

  function failed(title: string, caught: unknown) {
    toast.push({
      tone: "error",
      title,
      description:
        caught instanceof ApiError ? caught.message : "The request failed.",
      duration: 0,
    });
  }

  async function done(task: FollowUpTask) {
    setBusy(task.id);

    try {
      const { task: next } = await updateTask(task.id, { status: "DONE" });
      onChanged();
      toast.push({
        tone: "success",
        title: "Follow-up closed",
        description: next.title,
      });
    } catch (caught) {
      failed("Could not close the follow-up", caught);
    } finally {
      setBusy(null);
    }
  }

  async function tomorrow(task: FollowUpTask) {
    setBusy(task.id);

    try {
      const dueAt = new Date(Date.now() + DAY_MS).toISOString();
      const { task: next } = await updateTask(task.id, { dueAt });
      onChanged();
      toast.push({
        tone: "success",
        title: "Pushed to tomorrow",
        description: next.title,
      });
    } catch (caught) {
      failed("Could not move the deadline", caught);
    } finally {
      setBusy(null);
    }
  }

  async function send(task: FollowUpTask) {
    setBusy(task.id);

    try {
      const { url, text } = await taskWhatsApp(task.id);
      await navigator.clipboard.writeText(text).catch(() => undefined);
      window.open(url, "_blank", "noopener,noreferrer");

      toast.push({
        tone: "success",
        title: "Message copied",
        description: "Paste it into the chat and send.",
      });
    } catch (caught) {
      failed("Could not open WhatsApp", caught);
    } finally {
      setBusy(null);
    }
  }

  return (
    <ul className="grid grid-cols-1 gap-3 lg:grid-cols-2">
      {tasks.map((task) => (
        <li
          key={task.id}
          className={cn(
            "dash-glass-card relative overflow-hidden rounded-2xl p-4 pl-5 transition hover:-translate-y-0.5",
            task.overdue && "ring-1 ring-red-200",
          )}
        >
          {/* Status accent bar */}
          <span
            aria-hidden="true"
            className={cn(
              "absolute bottom-3 left-1.5 top-3 w-1 rounded-full",
              task.overdue ? "bg-red-500" : "bg-[#3b69c7]",
            )}
          />

          <div className="flex flex-wrap items-start justify-between gap-2">
            <div className="min-w-0 flex-1">
              <p className="text-[14px] font-semibold tracking-[-0.01em] text-slate-900">
                {task.title}
              </p>
              <div className="mt-1 flex flex-wrap items-center gap-2 text-[12px] text-slate-500">
                <span className="font-medium text-slate-700">
                  {task.contact
                    ? (task.contact.name ?? `+${task.contact.waId}`)
                    : "The contact is gone"}
                </span>
                <span aria-hidden="true" className="text-slate-300">
                  ·
                </span>
                <Link
                  className="inline-flex items-center gap-0.5 font-medium text-[#3b69c7] hover:underline"
                  href={`/workspace/inbox?conversation=${encodeURIComponent(task.conversationId)}`}
                >
                  Open chat
                  <ArrowUpRight className="size-3" />
                </Link>
              </div>
            </div>

            <span
              className={cn(
                "inline-flex shrink-0 items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-semibold tabular-nums",
                task.overdue
                  ? "bg-red-50 text-red-600 ring-1 ring-red-200/80"
                  : "bg-blue-50 text-[#3b69c7]",
              )}
            >
              {task.overdue ? (
                <AlertCircle className="size-3" aria-hidden="true" />
              ) : (
                <CalendarClock className="size-3" aria-hidden="true" />
              )}
              {task.overdue ? "Overdue · " : "Due "}
              {shortDate(task.dueAt)}
            </span>
          </div>

          <div className="mt-3.5 flex flex-wrap items-center gap-2">
            <button
              disabled={busy === task.id}
              onClick={() => void send(task)}
              type="button"
              className="dash-glass-btn-orange inline-flex h-8 items-center gap-1.5 rounded-lg px-3.5 text-[12px] font-semibold disabled:opacity-50"
            >
              <MessageCircle className="size-3.5" aria-hidden="true" />
              Send from my WhatsApp
            </button>

            <button
              disabled={busy === task.id}
              onClick={() => void done(task)}
              type="button"
              className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-linear-to-b from-[#4a7cde] to-[#3662c2] px-3.5 text-[12px] font-semibold text-white shadow-xs transition hover:-translate-y-0.5 hover:brightness-105 active:scale-95 disabled:opacity-50"
            >
              {busy === task.id ? (
                <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
              ) : (
                <Check className="size-3.5" aria-hidden="true" />
              )}
              Done
            </button>

            <button
              disabled={busy === task.id}
              onClick={() => void tomorrow(task)}
              type="button"
              className="dash-glass-btn inline-flex h-8 items-center gap-1.5 rounded-lg px-3 text-[12px] font-medium text-slate-700 disabled:opacity-50"
            >
              <CalendarClock className="size-3.5" aria-hidden="true" />
              Tomorrow
            </button>
          </div>
        </li>
      ))}
    </ul>
  );
}
