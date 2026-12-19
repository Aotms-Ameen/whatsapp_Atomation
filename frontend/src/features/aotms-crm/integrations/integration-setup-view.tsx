"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, Loader2 } from "lucide-react";

import { Button } from "@/components/ui/button";
import { crmRequest } from "@/lib/crm/client";

import { ERROR } from "../client-accounts/shared";
import {
  CARD,
  CONFIG_FIELDS,
  FIELD,
  GENERIC_WEBHOOK_TYPES,
  INPUT,
  INTEGRATIONS_PATH,
  IntegrationLogo,
  type CatalogItem,
  type Integration,
} from "./shared";

/**
 * Before a source is created: what it is, the first settings it needs, and
 * Activate. The CRM creates it (and its webhook URL) and the detail screen
 * takes over.
 */
export function IntegrationSetupView({ type }: { type: string }) {
  const router = useRouter();
  const [item, setItem] = React.useState<CatalogItem | null>(null);
  const [config, setConfig] = React.useState<Record<string, string>>({});
  const [activating, setActivating] = React.useState(false);
  const [error, setError] = React.useState("");

  React.useEffect(() => {
    let active = true;
    crmRequest<CatalogItem[]>("/integrations/catalog").then(
      (list) => active && setItem((Array.isArray(list) ? list : []).find((i) => i.type === type) ?? { type, name: type, description: "" }),
      () => active && setItem({ type, name: type, description: "" }),
    );
    return () => {
      active = false;
    };
  }, [type]);

  async function activate() {
    if (!item) return;
    setActivating(true);
    setError("");
    try {
      const created = await crmRequest<Integration>("/integrations", {
        method: "POST",
        body: { type, name: item.name, config },
      });
      router.replace(`${INTEGRATIONS_PATH}/${created._id}`);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to activate integration");
      setActivating(false);
    }
  }

  if (!item) {
    return (
      <div className="flex items-center justify-center gap-2 py-16 text-sm text-muted-foreground">
        <Loader2 aria-hidden className="size-4 animate-spin" /> Loading…
      </div>
    );
  }

  const fields = CONFIG_FIELDS[type] ?? [];
  const generic = GENERIC_WEBHOOK_TYPES.includes(type);

  return (
    <div className="space-y-4">
      <Link className="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground" href={INTEGRATIONS_PATH}>
        <ArrowLeft aria-hidden className="size-4" /> Back to Integrations
      </Link>

      <div className={`${CARD} flex flex-wrap items-center justify-between gap-4 p-4`}>
        <div className="flex items-center gap-3">
          <IntegrationLogo name={item.name} size={44} type={item.type} />
          <div>
            <h2 className="text-lg font-semibold">{item.name}</h2>
            <p className="text-sm text-muted-foreground">{item.description}</p>
          </div>
        </div>
        <Button disabled={activating} onClick={() => void activate()}>
          {activating ? "Activating…" : "Activate Integration"}
        </Button>
      </div>

      {error ? (
        <div className={ERROR} role="alert">
          {error}
        </div>
      ) : null}

      <div className={`${CARD} space-y-4 p-4`}>
        <div>
          <h3 className="font-semibold">Configuration</h3>
          <p className="text-sm text-muted-foreground">Click &quot;Activate Integration&quot; above to open and configure {item.name}.</p>
        </div>
        {fields.length === 0 && !generic ? (
          <p className="text-sm text-muted-foreground">No initial setup required. Click &quot;Activate Integration&quot; to proceed.</p>
        ) : null}
        {generic ? (
          <p className="text-sm text-muted-foreground">Once activated, a unique webhook URL will be generated for {item.name}.</p>
        ) : null}
        {fields.length ? (
          <div className="grid gap-3 sm:grid-cols-2">
            {fields.map((f) => (
              <label className={FIELD} key={f.key}>
                {f.label}
                <input className={INPUT} onChange={(e) => setConfig((prev) => ({ ...prev, [f.key]: e.target.value }))} placeholder={f.placeholder} value={config[f.key] ?? ""} />
                {f.hint ? <span className="font-normal">{f.hint}</span> : null}
              </label>
            ))}
          </div>
        ) : null}
      </div>
    </div>
  );
}
