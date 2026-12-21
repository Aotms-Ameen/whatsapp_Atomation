"use client";

import * as React from "react";
import Link from "next/link";
import { FileSpreadsheet, Loader2, Send } from "lucide-react";

import { Button } from "@/components/ui/button";
import { DataTable } from "@/components/workspace/data-table";
import { EmptyState } from "@/components/workspace/empty-state";
import { CrmSignInNeeded, crmRequest } from "@/lib/crm/client";
import { cn } from "@/lib/utils";

/**
 * AOTMS's Meta ad campaigns, as they arrive through Integrations → Google
 * Sheets. The CRM looks at every connected sheet each 10 seconds, for new leads and new
 * tabs; this list re-reads the CRM as often, so it follows without a page refresh.
 *
 * Nothing is stored here, and only AOTMS's own workspace mounts it: a client
 * must never see AOTMS's campaigns. The CRM also checks each request.
 */

const REFRESH_MS = 10_000;
/** The CRM reads every tab in full each 10 minutes; two missed reads mean it cannot. */
const SYNCED_MS = 25 * 60_000;

interface SheetCampaign {
  campaign: string;
  count: number;
  newCount: number;
  lastSynced: string | null;
}

const COLUMNS = [
  { key: "name", label: "Campaign" },
  { key: "leads", label: "Leads", className: "text-right" },
  { key: "new", label: "New", className: "text-right" },
  { key: "updated", label: "Updated" },
  { key: "send", label: "", className: "text-right" },
];

/** The key and name Blasting gives the same campaign. */
const labelOf = (name: string) => name.trim().replace(/[_\s]+/g, " ");
const blastingHref = (name: string) =>
  `/workspace/aotms/blasting?campaign=${encodeURIComponent(`meta:${labelOf(name).toLowerCase()}`)}`;

export function SheetCampaigns({ attempt }: { attempt: number }) {
  const [rows, setRows] = React.useState<SheetCampaign[] | null>(null);
  const [readAt, setReadAt] = React.useState(0);
  const [error, setError] = React.useState<string | null>(null);

  React.useEffect(() => {
    let active = true;

    const read = () =>
      crmRequest<{ campaigns?: SheetCampaign[] }>("/meta-leads/campaigns").then(
        (data) => {
          if (!active) return;
          setRows((data.campaigns ?? []).filter((row) => row.campaign));
          setReadAt(Date.now());
          setError(null);
        },
        (caught: unknown) => {
          if (!active) return;
          setError(
            caught instanceof CrmSignInNeeded
              ? "Sign out, then sign in with your CRM email and password to see these campaigns."
              : caught instanceof Error
                ? caught.message
                : "The Google Sheet campaigns could not be read.",
          );
        },
      );

    void read();
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") void read();
    }, REFRESH_MS);

    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [attempt]);

  const total = (rows ?? []).reduce((sum, row) => sum + row.count, 0);

  return (
    <section aria-labelledby="sheet-campaigns" className="space-y-3">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <h2 className="text-base font-semibold" id="sheet-campaigns">
            Meta ad campaigns from Google Sheets
          </h2>
          <p className="text-[12.5px] leading-relaxed text-muted-foreground">
            {rows
              ? `${rows.length} campaigns · ${total.toLocaleString("en-IN")} leads. New leads and new tabs in your Google Sheets appear by themselves.`
              : "From Integrations → Google Sheets."}
          </p>
        </div>
        <Button asChild size="sm" variant="outline">
          <Link href="/workspace/aotms/integrations">
            <FileSpreadsheet aria-hidden /> Connect a sheet
          </Link>
        </Button>
      </div>

      {error ? (
        <p
          className="rounded-lg border border-destructive/35 bg-destructive/5 px-3 py-2.5 text-[12.5px] text-foreground"
          role="alert"
        >
          {error}
        </p>
      ) : null}

      {rows === null ? (
        error ? null : (
          <div className="grid h-32 place-items-center rounded-xl border border-border bg-card">
            <Loader2 className="size-5 animate-spin text-muted-foreground" />
          </div>
        )
      ) : (
        <div className="max-h-[34rem] overflow-y-auto rounded-xl">
          <DataTable
            columns={COLUMNS}
            empty={
              <EmptyState
                className="border-0 bg-transparent py-6"
                description="Connect a Google Sheet in Integrations and each connected tab becomes a campaign here."
                icon={FileSpreadsheet}
                title="No sheet campaigns yet"
              />
            }
            rows={rows.map((row) => {
              const synced = row.lastSynced ? new Date(row.lastSynced).getTime() : 0;
              const current = synced > 0 && readAt - synced < SYNCED_MS;
              return [
                <span className="text-[13.5px] font-medium text-foreground" key="name">
                  {labelOf(row.campaign)}
                </span>,
                <span className="block text-right text-[13px] tabular-nums" key="leads">
                  {row.count}
                </span>,
                <span className="block text-right text-[13px] tabular-nums" key="new">
                  {row.newCount}
                </span>,
                <span
                  className="flex items-center gap-1.5 text-[12px] whitespace-nowrap text-muted-foreground"
                  key="updated"
                >
                  <span
                    aria-hidden
                    className={cn("size-1.5 rounded-full", current ? "bg-emerald-500" : "bg-amber-500")}
                  />
                  {current ? "Sheet synced · " : synced ? "Sheet not synced · " : "No leads yet"}
                  {synced ? ago(readAt - synced) : ""}
                </span>,
                <span className="block text-right" key="send">
                  <Button asChild size="sm" variant="outline">
                    <Link href={blastingHref(row.campaign)}>
                      <Send aria-hidden /> Message
                    </Link>
                  </Button>
                </span>,
              ];
            })}
          />
        </div>
      )}
    </section>
  );
}

function ago(ms: number): string {
  const minutes = Math.max(0, Math.round(ms / 60_000));
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 48) return `${hours} h ago`;
  return `${Math.round(hours / 24)} days ago`;
}
