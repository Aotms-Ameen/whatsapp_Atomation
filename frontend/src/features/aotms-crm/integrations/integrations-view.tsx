"use client";

import * as React from "react";
import Link from "next/link";
import { Loader2, Lock, Search } from "lucide-react";

import { Button } from "@/components/ui/button";
import { useAccess } from "@/components/workspace/access-provider";
import { EmptyState } from "@/components/workspace/empty-state";
import { CrmRequestError, CrmSignInNeeded, crmRequest } from "@/lib/crm/client";

import { CARD, INPUT, INTEGRATIONS_PATH, IntegrationLogo, type CatalogItem, type Integration } from "./shared";

interface ListData {
  active: Integration[];
  pending: Integration[];
  available: CatalogItem[];
}

/**
 * AOTMS's lead sources in the CRM: active, waiting for setup, and the ones
 * that can be added. The leads they bring in become campaigns in Blasting.
 */
export function IntegrationsView() {
  const { crmLinked, role, failed } = useAccess();
  const ready = role !== null || failed;
  const [data, setData] = React.useState<ListData | null>(null);
  const [blocked, setBlocked] = React.useState<"sign-in" | "forbidden" | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [search, setSearch] = React.useState("");

  React.useEffect(() => {
    if (!ready || !crmLinked) return;
    let active = true;
    crmRequest<Partial<ListData>>("/integrations").then(
      (r) => active && setData({ active: r.active ?? [], pending: r.pending ?? [], available: r.available ?? [] }),
      (e) => {
        if (!active) return;
        if (e instanceof CrmSignInNeeded) setBlocked("sign-in");
        else if (e instanceof CrmRequestError && e.status === 403) setBlocked("forbidden");
        else setError(e instanceof Error ? e.message : "Could not load integrations.");
      },
    );
    return () => {
      active = false;
    };
  }, [ready, crmLinked]);

  if (ready && !crmLinked) {
    return (
      <EmptyState
        description="This screen is only available for authorised AOTMS CRM accounts."
        icon={Lock}
        title="Integrations unavailable"
      />
    );
  }

  if (blocked) {
    return (
      <EmptyState
        description={
          blocked === "sign-in"
            ? "Integrations are read from the CRM. Sign out, then sign in with your CRM email and password."
            : "Integrations are open only to people allowed in the CRM's Developer menu. Ask your admin if you need it."
        }
        icon={Lock}
        title={blocked === "sign-in" ? "Sign in with your CRM login" : "You don't have access to Integrations"}
      />
    );
  }
  if (error) return <p className="py-16 text-center text-sm text-destructive">{error}</p>;
  if (!data) {
    return (
      <div className="flex items-center justify-center gap-2 py-16 text-sm text-muted-foreground">
        <Loader2 aria-hidden className="size-4 animate-spin" /> Loading integrations…
      </div>
    );
  }

  const term = search.trim().toLowerCase();
  const available = data.available.filter(
    (i) => !term || i.name.toLowerCase().includes(term) || (i.description ?? "").toLowerCase().includes(term),
  );

  const section = (title: string, rows: Integration[], tone: "active" | "pending") =>
    rows.length ? (
      <section className="space-y-2">
        <h2 className="text-sm font-semibold">
          {title} ({rows.length})
        </h2>
        <ul className={`${CARD} divide-y divide-border`}>
          {rows.map((integration) => (
            <li className="flex flex-wrap items-center gap-3 px-4 py-3" key={integration._id}>
              <IntegrationLogo name={integration.name} type={integration.type} />
              <div className="min-w-0 flex-1">
                <div className="font-medium">{integration.name}</div>
                {integration.totalLeadsImported ? (
                  <div className="text-xs text-muted-foreground">{integration.totalLeadsImported} leads imported</div>
                ) : null}
              </div>
              <span
                className={
                  tone === "active"
                    ? "inline-flex items-center gap-1.5 rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-medium text-emerald-700"
                    : "inline-flex items-center gap-1.5 rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-medium text-amber-700"
                }
              >
                <span aria-hidden className={`size-1.5 rounded-full ${tone === "active" ? "bg-emerald-500" : "bg-amber-500"}`} />
                {tone === "active" ? "Active" : "Pending"}
              </span>
              <Button asChild size="sm" variant="outline">
                <Link href={`${INTEGRATIONS_PATH}/${integration._id}`}>{tone === "active" ? "Manage" : "Continue setup"}</Link>
              </Button>
            </li>
          ))}
        </ul>
      </section>
    ) : null;

  return (
    <div className="space-y-6">
      <div className="relative max-w-md">
        <Search aria-hidden className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
        <input
          aria-label="Search integrations"
          className={`${INPUT} pl-9`}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search integration by name"
          value={search}
        />
      </div>

      {section("Active integrations", data.active, "active")}
      {section("Pending setup", data.pending, "pending")}

      <section className="space-y-2">
        <h2 className="text-sm font-semibold">Available integrations ({available.length})</h2>
        {available.length === 0 ? (
          <p className={`${CARD} p-8 text-center text-sm text-muted-foreground`}>No integrations found</p>
        ) : (
          <ul className={`${CARD} divide-y divide-border`}>
            {available.map((integration) => (
              <li className="flex items-center gap-3 px-4 py-3" key={integration.type}>
                <IntegrationLogo name={integration.name} type={integration.type} />
                <div className="min-w-0 flex-1">
                  <div className="font-medium">{integration.name}</div>
                  <div className="text-sm text-muted-foreground">{integration.description}</div>
                </div>
                <Button asChild size="sm" variant="outline">
                  <Link href={`${INTEGRATIONS_PATH}/setup/${encodeURIComponent(integration.type)}`}>Activate now</Link>
                </Button>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
