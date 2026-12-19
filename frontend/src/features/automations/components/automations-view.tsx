"use client";

import { useRef, useState, type KeyboardEvent } from "react";
import { Workflow } from "lucide-react";

import { Button } from "@/components/ui/button";
import { DataTable } from "@/components/workspace/data-table";
import { EmptyState } from "@/components/workspace/empty-state";
import { PlannedCapabilities } from "@/components/workspace/planned-capabilities";
import { cn } from "@/lib/utils";

import {
  automationIntegrations,
  type AutomationIntegration,
} from "../integrations-catalog";
import { IntegrationMark } from "./integration-icons";

const COLUMNS = [
  { key: "name", label: "Rule" },
  { key: "trigger", label: "Trigger" },
  { key: "action", label: "Action" },
  { key: "runs", label: "Runs", className: "text-right" },
  { key: "status", label: "Status", className: "text-right" },
];

const TABS = [
  { id: "rules", label: "Rules" },
  { id: "integrations", label: "Integrations" },
] as const;

type TabId = (typeof TABS)[number]["id"];

/**
 * The two halves of the Automations module: rules the engine runs, and the
 * outside apps those rules will be able to hand data to. Both live on this
 * route so switching between them never leaves the module.
 */
export function AutomationsView() {
  const [tab, setTab] = useState<TabId>("rules");
  const tabRefs = useRef<Partial<Record<TabId, HTMLButtonElement | null>>>({});

  function onTabListKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key !== "ArrowRight" && event.key !== "ArrowLeft") return;
    event.preventDefault();
    const index = TABS.findIndex((entry) => entry.id === tab);
    const step = event.key === "ArrowRight" ? 1 : TABS.length - 1;
    const next = TABS[(index + step) % TABS.length];
    setTab(next.id);
    tabRefs.current[next.id]?.focus();
  }

  return (
    <div className="space-y-5">
      <div
        role="tablist"
        aria-label="Automations sections"
        onKeyDown={onTabListKeyDown}
        className="inline-flex rounded-xl border border-border bg-secondary/70 p-1"
      >
        {TABS.map((entry) => {
          const selected = entry.id === tab;
          return (
            <button
              key={entry.id}
              ref={(node) => {
                tabRefs.current[entry.id] = node;
              }}
              id={`automations-tab-${entry.id}`}
              type="button"
              role="tab"
              aria-selected={selected}
              aria-controls={`automations-panel-${entry.id}`}
              tabIndex={selected ? 0 : -1}
              onClick={() => setTab(entry.id)}
              className={cn(
                "rounded-lg px-4 py-1.5 text-sm font-medium transition-[background-color,background-image,color,box-shadow] duration-200 ease-out motion-reduce:transition-none",
                "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/40",
                selected
                  ? "nav-active text-brand"
                  : "text-muted-foreground hover:bg-white/60 hover:text-foreground",
              )}
            >
              {entry.label}
            </button>
          );
        })}
      </div>

      {tab === "rules" ? (
        <div
          key="rules"
          id="automations-panel-rules"
          role="tabpanel"
          aria-labelledby="automations-tab-rules"
          className="space-y-6"
        >
          <DataTable
            columns={COLUMNS}
            empty={
              <EmptyState
                className="border-0 bg-transparent py-10"
                description="A rule pairs a trigger with an action and a retry policy. Rules appear here once the automation engine and its queue are running."
                icon={Workflow}
                title="No automation rules yet"
              />
            }
          />

          <PlannedCapabilities
            items={[
              "Event-based triggers",
              "Scheduled jobs and timed follow-ups",
              "Conditional rules with branches",
              "Lead notifications to your team",
              "Appointment and order reminders",
              "Retry handling with backoff",
              "Execution logs per run",
              "Job cancellation before dispatch",
              "Per-workspace rate limiting",
            ]}
          />
        </div>
      ) : (
        <div
          key="integrations"
          id="automations-panel-integrations"
          role="tabpanel"
          aria-labelledby="automations-tab-integrations"
          className="space-y-4"
        >
          <p className="max-w-2xl text-sm leading-relaxed text-muted-foreground">
            Connect the tools your team already uses and let automation rules
            push data to them — or read from them to decide what happens next
            in a chat.
          </p>

          <ul className="grid gap-4 sm:grid-cols-2">
            {automationIntegrations.map((app) => (
              <li key={app.id}>
                <IntegrationCard app={app} />
              </li>
            ))}
          </ul>

          <p className="text-xs leading-relaxed text-muted-foreground">
            Connections will be per workspace — your team signs in its own
            accounts, and rules only ever run with the active workspace&apos;s
            credentials.
          </p>
        </div>
      )}
    </div>
  );
}

function IntegrationCard({ app }: { app: AutomationIntegration }) {
  return (
    <article className="group flex h-full flex-col rounded-xl border border-border bg-card p-5 shadow-sm transition-[border-color,box-shadow,translate] duration-200 ease-out hover:-translate-y-0.5 hover:border-brand/25 hover:shadow-[0_16px_32px_-24px_var(--brand)] motion-reduce:transition-none motion-reduce:hover:translate-y-0">
      <div className="flex items-start gap-3">
        <IntegrationMark id={app.id} />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-[15px] leading-tight font-semibold text-foreground">
              {app.name}
            </h3>
            <span className="rounded-full bg-brand-soft px-2 py-0.5 text-[11px] font-medium text-brand">
              {app.category}
            </span>
          </div>
          <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">
            {app.description}
          </p>
        </div>
      </div>

      <div className="mt-4 flex-1">
        <p className="text-[11px] font-semibold tracking-[0.12em] text-muted-foreground/85 uppercase">
          Works with
        </p>
        <ul className="mt-2 space-y-1.5">
          {app.actions.map((action) => (
            <li
              key={action}
              className="flex items-start gap-2 text-[13.5px] leading-snug text-muted-foreground"
            >
              <span
                aria-hidden="true"
                className="mt-[7px] size-1.5 shrink-0 rounded-full bg-brand/45"
              />
              <span>{action}</span>
            </li>
          ))}
        </ul>
      </div>

      <div className="mt-5 flex items-center justify-between gap-3 border-t border-border pt-4">
        <span className="text-xs text-muted-foreground">Coming soon</span>
        <Button type="button" variant="outline" size="sm" disabled>
          Connect
        </Button>
      </div>
    </article>
  );
}
