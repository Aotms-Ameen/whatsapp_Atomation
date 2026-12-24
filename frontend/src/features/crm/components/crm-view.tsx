"use client";

import * as React from "react";
import {
  CalendarClock,
  GitBranch,
  Inbox,
  Kanban,
  Sparkles,
} from "lucide-react";
import { motion } from "motion/react";

import { useAccess, useModule } from "@/components/workspace/access-provider";
import { EmptyState } from "@/components/workspace/empty-state";
import { cn } from "@/lib/utils";

import {
  ApiError,
  createTask,
  fetchCrmSettings,
  fetchPipeline,
  fetchTasks,
  setInterest,
  type CrmSettings,
  type FollowUpTask,
  type LeadInterest,
  type PipelineView,
} from "../api";
import { AlertDeliveryLog } from "./alert-delivery-log";
import { PipelineBoard } from "./pipeline-board";
import { RoutingSettings } from "./routing-settings";
import { TaskList } from "./task-list";

type Tab = "pipeline" | "tasks" | "routing";

const TABS: { key: Tab; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
  { key: "pipeline", label: "Pipeline", icon: Kanban },
  { key: "tasks", label: "My follow-ups", icon: CalendarClock },
  { key: "routing", label: "Routing", icon: GitBranch },
];

function tabId(key: Tab): string {
  return `crm-tab-${key}`;
}

function panelId(key: Tab): string {
  return `crm-panel-${key}`;
}

/**
 * Unique CRM Command Hub for Leads:
 * - Light-blue frosted glass summary bar with live counts & Framer Motion tabs
 * - 4-column Kanban Pipeline Board
 * - Actionable My Follow-ups queue
 * - Two-panel Routing & Personal WhatsApp Alert Studio
 */
export function CrmView() {
  const { role } = useAccess();
  const owner = role === "OWNER";
  const canOverride = owner || role === "ADMIN" || role === "MANAGER";
  const tasksEnabled = useModule("inbox");

  const [tab, setTab] = React.useState<Tab>("pipeline");
  const [pipeline, setPipeline] = React.useState<PipelineView | null>(null);
  const [pipelineError, setPipelineError] = React.useState<string | null>(null);
  const [pipelineAttempt, setPipelineAttempt] = React.useState(0);
  const [tasks, setTasks] = React.useState<FollowUpTask[] | null>(null);
  const [tasksError, setTasksError] = React.useState<string | null>(null);
  const [tasksAttempt, setTasksAttempt] = React.useState(0);
  const [settings, setSettings] = React.useState<CrmSettings | null>(null);
  const [settingsError, setSettingsError] = React.useState<string | null>(null);
  const [settingsAttempt, setSettingsAttempt] = React.useState(0);
  const [busyId, setBusyId] = React.useState<string | null>(null);

  React.useEffect(() => {
    let active = true;

    fetchPipeline()
      .then((board) => {
        if (!active) return;
        setPipeline(board);
        setPipelineError(null);
      })
      .catch((caught: unknown) => {
        if (active) {
          setPipelineError(readError(caught, "The leads could not be read."));
        }
      });

    return () => {
      active = false;
    };
  }, [pipelineAttempt]);

  React.useEffect(() => {
    if (!owner) return;

    let active = true;

    fetchCrmSettings()
      .then((next) => {
        if (!active) return;
        setSettings(next);
        setSettingsError(null);
      })
      .catch((caught: unknown) => {
        if (active) {
          setSettingsError(
            readError(caught, "The routing settings could not be read."),
          );
        }
      });

    return () => {
      active = false;
    };
  }, [settingsAttempt, owner]);

  React.useEffect(() => {
    if (!tasksEnabled) return;

    let active = true;

    fetchTasks("mine")
      .then((list) => {
        if (!active) return;
        setTasks(list.tasks);
        setTasksError(null);
      })
      .catch((caught: unknown) => {
        if (active) {
          setTasksError(readError(caught, "Your follow-ups could not be read."));
        }
      });

    return () => {
      active = false;
    };
  }, [tasksAttempt, tasksEnabled]);

  async function override(conversationId: string, interest: LeadInterest) {
    setBusyId(conversationId);

    try {
      await setInterest(conversationId, interest);
      setPipelineAttempt((value) => value + 1);
      setTasksAttempt((value) => value + 1);
    } catch (caught) {
      setPipelineError(readError(caught, "The stage could not be changed."));
    } finally {
      setBusyId(null);
    }
  }

  async function createFollowUp(conversationId: string) {
    setBusyId(conversationId);

    try {
      await createTask(conversationId);
      setPipelineAttempt((value) => value + 1);
      setTasksAttempt((value) => value + 1);
    } catch (caught) {
      setPipelineError(
        readError(caught, "The follow-up could not be created."),
      );
    } finally {
      setBusyId(null);
    }
  }

  function taskChanged() {
    setTasksAttempt((value) => value + 1);
    setPipelineAttempt((value) => value + 1);
  }

  const available = TABS.filter(
    (row) =>
      (row.key !== "routing" || owner) && (row.key !== "tasks" || tasksEnabled),
  );
  const active = available.some((row) => row.key === tab) ? tab : "pipeline";

  const tabRefs = React.useRef<Record<string, HTMLButtonElement | null>>({});

  function moveTab(
    event: React.KeyboardEvent<HTMLButtonElement>,
    index: number,
  ) {
    let next: number;

    if (event.key === "ArrowRight") next = (index + 1) % available.length;
    else if (event.key === "ArrowLeft")
      next = (index - 1 + available.length) % available.length;
    else if (event.key === "Home") next = 0;
    else if (event.key === "End") next = available.length - 1;
    else return;

    event.preventDefault();
    const row = available[next];
    setTab(row.key);
    tabRefs.current[row.key]?.focus();
  }

  const totalLeads = pipeline?.total ?? 0;
  const interestedCount = pipeline?.counts.INTERESTED ?? 0;
  const followUpCount = pipeline?.counts.FOLLOW_UP ?? 0;
  const myTasksCount = tasks?.length ?? 0;

  return (
    <div className="space-y-5">
      {/* Unified Light-Blue Glass Command Strip with Live Counts & Animated Tabs */}
      <div className="aurora-sidebar-shell flex flex-col gap-4 rounded-[1.5rem] p-4 text-white shadow-[0_14px_34px_-22px_rgba(59,105,199,0.45)] sm:p-5 lg:flex-row lg:items-center lg:justify-between">
        {/* Animated Segmented Tabs */}
        <div
          aria-label="Leads views"
          className="inline-flex flex-wrap items-center gap-1 self-start rounded-xl bg-white/12 p-1 ring-1 ring-white/20 backdrop-blur-md"
          role="tablist"
        >
          {available.map((row, index) => {
            const isSelected = active === row.key;
            const Icon = row.icon;
            const badge =
              row.key === "pipeline"
                ? totalLeads
                : row.key === "tasks"
                  ? myTasksCount
                  : null;

            return (
              <button
                key={row.key}
                aria-controls={panelId(row.key)}
                aria-selected={isSelected}
                className={cn(
                  "relative inline-flex h-9 items-center gap-2 rounded-lg px-3.5 text-[12.5px] font-semibold transition-colors outline-none focus-visible:ring-2 focus-visible:ring-white/60",
                  isSelected
                    ? "text-slate-900"
                    : "text-white/80 hover:text-white",
                )}
                id={tabId(row.key)}
                onClick={() => setTab(row.key)}
                onKeyDown={(event) => moveTab(event, index)}
                ref={(node) => {
                  tabRefs.current[row.key] = node;
                }}
                role="tab"
                tabIndex={isSelected ? 0 : -1}
                type="button"
              >
                {isSelected ? (
                  <motion.span
                    layoutId="crm-active-tab"
                    transition={{ type: "spring", stiffness: 440, damping: 32 }}
                    aria-hidden="true"
                    className="absolute inset-0 z-0 rounded-lg bg-white shadow-sm"
                  />
                ) : null}
                <Icon className="relative z-10 size-3.5" aria-hidden="true" />
                <span className="relative z-10">{row.label}</span>
                {badge !== null ? (
                  <span
                    className={cn(
                      "relative z-10 rounded-full px-1.5 py-px text-[10px] font-bold tabular-nums",
                      isSelected
                        ? row.key === "tasks" && badge > 0
                          ? "bg-[#fdba74] text-slate-950"
                          : "bg-blue-50 text-[#3b69c7]"
                        : "bg-white/15 text-white",
                    )}
                  >
                    {badge}
                  </span>
                ) : null}
              </button>
            );
          })}
        </div>

        {/* Live Mini Stat Strip */}
        <div className="grid grid-cols-3 gap-2.5 sm:flex sm:items-center sm:gap-3">
          <MiniStat label="Total" value={totalLeads} />
          <MiniStat label="Interested" value={interestedCount} />
          <MiniStat label="Follow-ups" value={followUpCount} highlight />
        </div>
      </div>

      {/* PANEL 1: PIPELINE */}
      <section
        aria-labelledby={tabId("pipeline")}
        hidden={active !== "pipeline"}
        id={panelId("pipeline")}
        role="tabpanel"
      >
        {pipelineError ? (
          <ErrorNote
            message={pipelineError}
            onRetry={() => {
              setPipelineError(null);
              setPipelineAttempt((value) => value + 1);
            }}
          />
        ) : null}

        {pipeline === null ? (
          pipelineError ? null : (
            <PipelineSkeleton />
          )
        ) : pipeline.total === 0 ? (
          <EmptyState
            description="A conversation lands here as soon as a customer writes in."
            icon={Inbox}
            title="No leads yet"
          />
        ) : (
          <PipelineBoard
            busyId={busyId}
            canOverride={canOverride}
            columns={pipeline.columns}
            onCreateTask={(id) => void createFollowUp(id)}
            onOverride={(id, next) => void override(id, next)}
          />
        )}
      </section>

      {/* PANEL 2: MY FOLLOW-UPS */}
      {tasksEnabled ? (
        <section
          aria-labelledby={tabId("tasks")}
          hidden={active !== "tasks"}
          id={panelId("tasks")}
          role="tabpanel"
        >
          {tasksError ? (
            <ErrorNote
              message={tasksError}
              onRetry={() => {
                setTasksError(null);
                setTasksAttempt((value) => value + 1);
              }}
            />
          ) : null}

          <div className="mb-4 flex items-center gap-2 rounded-xl border border-slate-200/80 bg-slate-50/70 px-3.5 py-2.5 text-[12px] text-slate-600">
            <Sparkles className="size-3.5 shrink-0 text-[#3b69c7]" />
            <span>
              Sending opens your personal WhatsApp with the message pre-filled.
              Replies arrive on your personal WhatsApp, not this workspace inbox.
            </span>
          </div>

          {tasks === null ? (
            tasksError ? null : (
              <ListSkeleton />
            )
          ) : tasks.length === 0 ? (
            <EmptyState
              description="Every interested lead opens one. Nothing is waiting on you."
              icon={CalendarClock}
              title="No follow-ups"
            />
          ) : (
            <TaskList onChanged={taskChanged} tasks={tasks} />
          )}
        </section>
      ) : null}

      {/* PANEL 3: ROUTING */}
      {owner ? (
        <section
          aria-labelledby={tabId("routing")}
          hidden={active !== "routing"}
          id={panelId("routing")}
          role="tabpanel"
        >
          {settingsError ? (
            <ErrorNote
              message={settingsError}
              onRetry={() => {
                setSettingsError(null);
                setSettingsAttempt((value) => value + 1);
              }}
            />
          ) : null}

          {settings ? (
            <RoutingSettings onSaved={setSettings} settings={settings} />
          ) : settingsError ? null : (
            <ListSkeleton />
          )}

          {active === "routing" ? (
            <div className="mt-5">
              <AlertDeliveryLog />
            </div>
          ) : null}
        </section>
      ) : null}
    </div>
  );
}

function MiniStat({
  label,
  value,
  highlight = false,
}: {
  label: string;
  value: number;
  highlight?: boolean;
}) {
  return (
    <div className="rounded-xl border border-white/18 bg-white/10 px-3.5 py-2 text-center backdrop-blur-md sm:min-w-[88px] sm:text-left">
      <p className="text-[10px] font-semibold tracking-wider text-blue-100/75 uppercase">
        {label}
      </p>
      <p
        className={cn(
          "mt-0.5 text-[17px] font-bold leading-none tabular-nums",
          highlight ? "text-[#fed7aa]" : "text-white",
        )}
      >
        {value}
      </p>
    </div>
  );
}

function ErrorNote({
  message,
  onRetry,
}: {
  message: string;
  onRetry: () => void;
}) {
  return (
    <div className="mb-3 flex items-start justify-between gap-3 rounded-xl border border-destructive/20 bg-destructive/10 px-3.5 py-2.5">
      <p className="text-[12px] leading-relaxed text-destructive">{message}</p>
      <button
        className="shrink-0 text-[12px] font-semibold text-destructive underline underline-offset-2 outline-none focus-visible:ring-[3px] focus-visible:ring-ring/40"
        onClick={onRetry}
        type="button"
      >
        Try again
      </button>
    </div>
  );
}

function PipelineSkeleton() {
  return (
    <div
      aria-hidden="true"
      className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-4"
    >
      {[0, 1, 2, 3].map((col) => (
        <div
          key={col}
          className="h-64 animate-pulse rounded-2xl border border-slate-200/70 bg-slate-100/70"
        />
      ))}
    </div>
  );
}

function ListSkeleton() {
  return (
    <div aria-hidden="true" className="space-y-3">
      {[0, 1, 2].map((i) => (
        <div
          key={i}
          className="h-24 animate-pulse rounded-2xl border border-slate-200/70 bg-slate-100/70"
        />
      ))}
    </div>
  );
}

function readError(caught: unknown, fallback: string): string {
  return caught instanceof ApiError ? caught.message : fallback;
}
