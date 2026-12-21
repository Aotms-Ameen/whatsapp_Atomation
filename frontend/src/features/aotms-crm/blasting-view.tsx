"use client";

import * as React from "react";
import {
  CheckSquare,
  KeyRound,
  Loader2,
  RotateCw,
  Search,
  Send,
  Square,
} from "lucide-react";

import { Button } from "@/components/ui/button";
import { useToast } from "@/components/ui/toast";
import { EmptyState } from "@/components/workspace/empty-state";
import { CrmSignInNeeded, crmRequest } from "@/lib/crm/client";
import { cn } from "@/lib/utils";

/**
 * Blasting, as on whatsapp.aotms.com: pick one of AOTMS's campaigns (CRM,
 * Meta lead forms or an uploaded list), an approved template, and the people
 * to send it to. Everything is read from and sent by the CRM, with AOTMS's
 * own WhatsApp number; nothing here is stored in this platform.
 *
 * CRM endpoints, unchanged from the CRM's own Blasting screen:
 *   GET  /integrations/whatsapp/templates  (fallback /message-templates?type=whatsapp)
 *   GET  /contacts/meta-audience            → { leads, campaigns }
 *   POST /contacts/meta-audience            → the broadcast
 *   POST /contacts/send-single-whatsapp     → one test message (fallback /leads/…)
 */

interface Campaign {
  key: string;
  name: string;
  source?: string;
}

interface Recipient {
  id: string;
  name?: string;
  phone: string;
  email?: string;
  identity?: string;
  status?: string;
  campaignKey: string;
}

interface Template {
  id: string;
  name: string;
  language: string;
  headerText: string;
  headerImage: string;
  body: string;
  footer: string;
}

type RawTemplate = Record<string, unknown> & {
  components?: { type?: string; format?: string; text?: string; example?: { header_handle?: string[] } }[];
};

const str = (value: unknown) => (typeof value === "string" ? value : "");

/** The CRM keeps templates in two shapes (Meta's and its own); one is shown. */
function toTemplate(raw: RawTemplate): Template | null {
  const status = str(raw.waStatus || raw.metaStatus || raw.status).toUpperCase();
  if (status !== "APPROVED") return null;
  const part = (type: string) => raw.components?.find((c) => c.type === type);
  const header = part("HEADER");
  return {
    id: str(raw._id || raw.id || raw.name) || crypto.randomUUID(),
    name: str(raw.metaTemplateName || raw.name || raw.shortcut || raw.title) || "template",
    language: str(raw.language) || "en_US",
    headerText: str(raw.header_text) || (header?.format === "TEXT" ? str(header.text) : ""),
    headerImage: str(raw.imageUrl || raw.header_image_url) || str(header?.example?.header_handle?.[0]),
    body: str(raw.message) || str(part("BODY")?.text) || str(raw.body_text) || "Hello {{1}}!",
    footer: str(raw.footer) || str(part("FOOTER")?.text) || str(raw.footer_text),
  };
}

function fillVariables(text: string, who: Partial<Recipient>) {
  const name = who.name || "Valued Client";
  return text
    .replace(/\{\{1\}\}/g, name)
    .replace(/\{\{2\}\}/g, who.identity || "Meta")
    .replace(/\{\{3\}\}/g, who.phone || "9876543210")
    .replace(/\{\{name\}\}/gi, name)
    .replace(/\{\{first_name\}\}/gi, name.split(" ")[0] || name)
    .replace(/\{\{identity\}\}/gi, who.identity || "Meta")
    .replace(/\{\{phone\}\}/gi, who.phone || "")
    .replace(/\{\{email\}\}/gi, who.email || "");
}

const CARD = "rounded-xl border border-border bg-card p-4 shadow-xs";
const INPUT =
  "h-9 w-full rounded-md border border-input bg-background px-3 text-sm outline-none focus-visible:ring-[3px] focus-visible:ring-ring/40";

export function BlastingView() {
  const toast = useToast();

  const [loading, setLoading] = React.useState(true);
  const [signInNeeded, setSignInNeeded] = React.useState(false);
  const [loadError, setLoadError] = React.useState<string | null>(null);

  const [templates, setTemplates] = React.useState<Template[]>([]);
  const [templateId, setTemplateId] = React.useState("");
  const [campaigns, setCampaigns] = React.useState<Campaign[]>([]);
  const [recipients, setRecipients] = React.useState<Recipient[]>([]);

  const [campaign, setCampaign] = React.useState("");
  const [stage, setStage] = React.useState("");
  const [query, setQuery] = React.useState("");
  const [selected, setSelected] = React.useState<Set<string>>(new Set());
  const [previewId, setPreviewId] = React.useState<string | null>(null);

  const [confirming, setConfirming] = React.useState(false);
  const [sending, setSending] = React.useState(false);
  const [testPhone, setTestPhone] = React.useState("");
  const [sendingTest, setSendingTest] = React.useState(false);
  const [result, setResult] = React.useState<Record<string, unknown> | null>(null);

  /** Everything the screen reads from the CRM; no state is touched here. */
  async function fetchAll(audienceOnly: boolean) {
    const audience = await crmRequest<{ leads?: Recipient[]; campaigns?: Campaign[] }>(
      "/contacts/meta-audience",
    );
    const data = {
      recipients: Array.isArray(audience.leads) ? audience.leads : [],
      campaigns: Array.isArray(audience.campaigns) ? audience.campaigns : [],
      templates: null as Template[] | null,
    };
    if (audienceOnly) return data;

    let raw: RawTemplate[] = [];
    const primary = await crmRequest<{ templates?: RawTemplate[] } | RawTemplate[]>(
      "/integrations/whatsapp/templates",
    ).catch((error) => {
      if (error instanceof CrmSignInNeeded) throw error;
      return null;
    });
    if (Array.isArray(primary)) raw = primary;
    else if (Array.isArray(primary?.templates)) raw = primary.templates;
    if (raw.length === 0) {
      const fallback = await crmRequest<{ templates?: RawTemplate[] }>(
        "/message-templates?type=whatsapp",
      ).catch(() => null);
      if (Array.isArray(fallback?.templates)) raw = fallback.templates;
    }
    data.templates = raw.map(toTemplate).filter((t): t is Template => t !== null);
    return data;
  }

  function apply(data: Awaited<ReturnType<typeof fetchAll>>) {
    setRecipients(data.recipients);
    setCampaigns(data.campaigns);
    if (data.templates) {
      const approved = data.templates;
      setTemplates(approved);
      setTemplateId((current) =>
        approved.some((t) => t.id === current) ? current : (approved[0]?.id ?? ""),
      );
      setLoadError(approved.length === 0 ? "No approved WhatsApp templates in the CRM yet." : null);
    }
    setLoading(false);
  }

  function fail(error: unknown) {
    if (error instanceof CrmSignInNeeded) setSignInNeeded(true);
    else setLoadError(error instanceof Error ? error.message : "Unable to load campaigns. Refresh to retry.");
    setLoading(false);
  }

  /** Refresh: a clean picker, then a fresh read. Templates only when asked. */
  function refresh(audienceOnly: boolean) {
    setLoading(true);
    setLoadError(null);
    setSelected(new Set());
    setPreviewId(null);
    setCampaign("");
    setStage("");
    setQuery("");
    setResult(null);
    setConfirming(false);
    fetchAll(audienceOnly).then(apply, fail);
  }

  React.useEffect(() => {
    let active = true;
    fetchAll(false).then(
      (data) => {
        if (!active) return;
        apply(data);
        // "Message" on the Campaigns page opens a campaign here, with nobody picked.
        const asked = new URLSearchParams(window.location.search).get("campaign");
        if (asked && data.campaigns.some((c) => c.key === asked)) setCampaign(asked);
      },
      (error) => active && fail(error),
    );
    return () => {
      active = false;
    };
    // The first read only; Refresh reads again on demand.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const template = templates.find((t) => t.id === templateId) ?? null;
  const current = campaigns.find((c) => c.key === campaign) ?? null;
  const hasStages = current?.source === "CRM" || current?.source === "Meta";

  const inCampaign = React.useMemo(
    () => recipients.filter((row) => campaign && row.campaignKey === campaign),
    [recipients, campaign],
  );
  const stages = React.useMemo(
    () => [...new Set(inCampaign.map((row) => row.status).filter(Boolean) as string[])].sort(),
    [inCampaign],
  );

  // Filter, then keep one row per number: a repeat inquiry is still
  // reachable from whichever campaign is open.
  const visible = React.useMemo(() => {
    const term = query.trim().toLowerCase();
    const seen = new Set<string>();
    return inCampaign.filter((row) => {
      if (stage && row.status !== stage) return false;
      if (term && ![row.name, row.phone, row.email, row.identity].some((v) => String(v ?? "").toLowerCase().includes(term))) {
        return false;
      }
      if (seen.has(row.phone)) return false;
      seen.add(row.phone);
      return true;
    });
  }, [inCampaign, stage, query]);

  const campaignCounts = React.useMemo(() => {
    const counts = new Map<string, Set<string>>();
    for (const row of recipients) {
      if (!counts.has(row.campaignKey)) counts.set(row.campaignKey, new Set());
      counts.get(row.campaignKey)!.add(row.phone);
    }
    return counts;
  }, [recipients]);

  const allSelected = visible.length > 0 && visible.every((row) => selected.has(row.id));
  const chosen = visible.filter((row) => selected.has(row.id));
  const preview =
    visible.find((row) => row.id === previewId) ?? chosen[0] ?? visible[0] ?? { name: "Recipient", identity: "Meta" };

  function toggle(id: string) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
    setConfirming(false);
  }

  function pickCampaign(key: string) {
    setCampaign(key);
    setStage("");
    setQuery("");
    setSelected(new Set());
    setPreviewId(null);
    setConfirming(false);
    setResult(null);
  }

  async function sendTest() {
    const phone = testPhone.replace(/\D/g, "");
    if (phone.length < 10) {
      toast.push({ title: "Enter a valid 10-digit mobile number.", tone: "error" });
      return;
    }
    setSendingTest(true);
    const body = { phone, template_name: template?.name || "hello_world" };
    try {
      let data: Record<string, unknown>;
      try {
        data = await crmRequest("/contacts/send-single-whatsapp", { method: "POST", body });
      } catch (error) {
        if (error instanceof CrmSignInNeeded) throw error;
        data = await crmRequest("/leads/send-single-whatsapp", { method: "POST", body });
      }
      if (data.success === false) throw new Error(str(data.message) || "The test message was not sent.");
      toast.push({ title: str(data.message) || `Test message sent to +91 ${phone}.`, tone: "success" });
    } catch (error) {
      if (error instanceof CrmSignInNeeded) setSignInNeeded(true);
      toast.push({ title: error instanceof Error ? error.message : "The test message was not sent.", tone: "error" });
    } finally {
      setSendingTest(false);
    }
  }

  async function sendBlast() {
    if (!template || chosen.length === 0) return;
    setSending(true);
    setResult(null);
    try {
      const data = await crmRequest<Record<string, unknown>>("/contacts/meta-audience", {
        method: "POST",
        body: {
          template_name: template.name,
          language: template.language,
          campaign,
          selections: chosen.map(({ id, identity, phone }) => ({ id, identity, phone })),
          recipient_type: "leads",
          sample_values: [preview.name || "Client", preview.identity || "AOTMS"],
        },
      });
      if (data.success === false) throw new Error(str(data.message) || "The broadcast was not sent.");
      setSelected(new Set());
      setResult(data);
      toast.push({
        title: str(data.message) || `Broadcast sent to ${String(data.successful ?? chosen.length)} people.`,
        tone: "success",
      });
    } catch (error) {
      if (error instanceof CrmSignInNeeded) setSignInNeeded(true);
      toast.push({ title: error instanceof Error ? error.message : "The broadcast was not sent.", tone: "error" });
    } finally {
      setSending(false);
      setConfirming(false);
    }
  }

  if (signInNeeded) {
    return (
      <EmptyState
        description="The AOTMS CRM screens read AOTMS's campaigns from the CRM. Sign out, then sign in with your CRM email and password."
        icon={KeyRound}
        title="Sign in with your CRM login"
      />
    );
  }

  if (loading) {
    return (
      <div className={cn(CARD, "flex items-center justify-center gap-2 py-16 text-sm text-muted-foreground")}>
        <Loader2 aria-hidden className="size-4 animate-spin" />
        Loading campaigns and templates…
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className={cn(CARD, "flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between")}>
        <p className="text-sm text-muted-foreground">
          Choose a campaign and an approved template. Counts show unique mobile numbers.
          {loadError ? <span className="mt-1 block text-destructive" role="alert">{loadError}</span> : null}
        </p>
        <div className="flex shrink-0 flex-wrap items-center gap-2">
          <Button onClick={() => refresh(templates.length > 0)} size="sm" variant="outline">
            <RotateCw aria-hidden /> Refresh
          </Button>
          <Button
            disabled={sending || chosen.length === 0 || !template}
            onClick={() => setConfirming(true)}
            size="sm"
          >
            {sending ? <Loader2 aria-hidden className="animate-spin" /> : <Send aria-hidden />}
            {sending ? "Sending…" : `Send blast (${chosen.length})`}
          </Button>
        </div>
      </div>

      {confirming && template && current ? (
        <div className={cn(CARD, "border-brand/40 bg-brand-soft/40")} role="alertdialog" aria-label="Confirm broadcast">
          <p className="text-sm">
            Send <strong>{template.name}</strong> to <strong>{chosen.length}</strong>{" "}
            {chosen.length === 1 ? "person" : "people"} in{" "}
            <strong>
              {current.source ? `${current.source} · ` : ""}
              {current.name}
            </strong>{" "}
            from AOTMS&apos;s WhatsApp number? This cannot be undone.
          </p>
          <div className="mt-3 flex gap-2">
            <Button disabled={sending} onClick={() => void sendBlast()} size="sm">
              {sending ? <Loader2 aria-hidden className="animate-spin" /> : <Send aria-hidden />} Yes, send
            </Button>
            <Button disabled={sending} onClick={() => setConfirming(false)} size="sm" variant="outline">
              Cancel
            </Button>
          </div>
        </div>
      ) : null}

      {result ? (
        <div className={cn(CARD, "text-sm")} role="status">
          Sent: <strong>{String(result.successful ?? 0)}</strong>
          {result.failed !== undefined ? (
            <>
              {" "}· Failed: <strong>{String(result.failed)}</strong>
            </>
          ) : null}
          {result.skipped !== undefined ? (
            <>
              {" "}· Skipped: <strong>{String(result.skipped)}</strong>
            </>
          ) : null}
        </div>
      ) : null}

      <div className="grid gap-4 lg:grid-cols-12">
        {/* 1 · Template */}
        <section className={cn(CARD, "space-y-3 lg:col-span-4")} aria-labelledby="blast-template">
          <h2 className="text-sm font-semibold" id="blast-template">1 · Template</h2>
          <select
            aria-label="Approved template"
            className={INPUT}
            onChange={(event) => setTemplateId(event.target.value)}
            value={templateId}
          >
            {templates.length === 0 ? <option value="">No approved templates</option> : null}
            {templates.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name} ({t.language})
              </option>
            ))}
          </select>

          {template ? (
            <div className="rounded-lg bg-[#e7f6ee] p-3 text-[13px] leading-relaxed text-foreground">
              <div className="rounded-lg bg-white p-3 shadow-xs">
                {template.headerImage ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img alt="" className="mb-2 max-h-36 w-full rounded-md object-cover" src={template.headerImage} />
                ) : null}
                {template.headerText ? <p className="mb-1 font-semibold">{fillVariables(template.headerText, preview)}</p> : null}
                <p className="whitespace-pre-wrap">{fillVariables(template.body, preview)}</p>
                {template.footer ? <p className="mt-2 text-xs text-muted-foreground">{template.footer}</p> : null}
              </div>
              <p className="mt-2 text-xs text-muted-foreground">Preview for {preview.name || "the first recipient"}</p>
            </div>
          ) : null}

          <div className="space-y-2 border-t border-border pt-3">
            <label className="text-xs font-medium" htmlFor="blast-test-phone">
              Send one test message
            </label>
            <div className="flex gap-2">
              <input
                className={INPUT}
                id="blast-test-phone"
                inputMode="numeric"
                onChange={(event) => setTestPhone(event.target.value.replace(/\D/g, "").slice(0, 12))}
                placeholder="10-digit mobile"
                value={testPhone}
              />
              <Button disabled={sendingTest || !template} onClick={() => void sendTest()} size="sm" variant="outline">
                {sendingTest ? <Loader2 aria-hidden className="animate-spin" /> : <Send aria-hidden />} Test
              </Button>
            </div>
          </div>
        </section>

        {/* 2 · Campaign */}
        <section className={cn(CARD, "space-y-2 lg:col-span-3")} aria-labelledby="blast-campaign">
          <h2 className="text-sm font-semibold" id="blast-campaign">2 · Campaign</h2>
          {campaigns.length === 0 ? (
            <p className="text-sm text-muted-foreground">No campaigns in the CRM yet.</p>
          ) : (
            <ul className="max-h-[28rem] space-y-1 overflow-y-auto">
              {campaigns.map((c) => (
                <li key={c.key}>
                  <button
                    aria-pressed={campaign === c.key}
                    className={cn(
                      "flex w-full items-center justify-between gap-2 rounded-lg px-3 py-2 text-left text-sm transition-colors",
                      campaign === c.key ? "bg-brand-soft text-foreground" : "hover:bg-secondary",
                    )}
                    onClick={() => pickCampaign(c.key)}
                    type="button"
                  >
                    <span className="min-w-0">
                      <span className="block truncate font-medium">{c.name}</span>
                      {c.source ? <span className="text-xs text-muted-foreground">{c.source}</span> : null}
                    </span>
                    <span className="shrink-0 rounded-full bg-secondary px-2 py-0.5 text-xs tabular-nums">
                      {campaignCounts.get(c.key)?.size ?? 0}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>

        {/* 3 · Recipients */}
        <section className={cn(CARD, "space-y-3 lg:col-span-5")} aria-labelledby="blast-recipients">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-sm font-semibold" id="blast-recipients">3 · Recipients</h2>
            {campaign ? (
              <button
                className="inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground hover:text-foreground"
                onClick={() => setSelected(allSelected ? new Set() : new Set(visible.map((row) => row.id)))}
                type="button"
              >
                {allSelected ? <CheckSquare aria-hidden className="size-4" /> : <Square aria-hidden className="size-4" />}
                {allSelected ? "Clear all" : `Select all (${visible.length})`}
              </button>
            ) : null}
          </div>

          {!campaign ? (
            <p className="text-sm text-muted-foreground">Pick a campaign to see who is in it.</p>
          ) : (
            <>
              <div className="flex gap-2">
                <div className="relative flex-1">
                  <Search aria-hidden className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
                  <input
                    aria-label="Search recipients"
                    className={cn(INPUT, "pl-9")}
                    onChange={(event) => setQuery(event.target.value)}
                    placeholder="Name, phone or email"
                    value={query}
                  />
                </div>
                {hasStages && stages.length > 0 ? (
                  <select
                    aria-label="Lead stage"
                    className={cn(INPUT, "w-40")}
                    onChange={(event) => setStage(event.target.value)}
                    value={stage}
                  >
                    <option value="">All stages</option>
                    {stages.map((s) => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    ))}
                  </select>
                ) : null}
              </div>

              {visible.length === 0 ? (
                <p className="text-sm text-muted-foreground">No eligible numbers match.</p>
              ) : (
                <ul className="max-h-[26rem] divide-y divide-border overflow-y-auto rounded-lg border border-border">
                  {visible.map((row) => (
                    <li key={row.id}>
                      <label className="flex cursor-pointer items-center gap-3 px-3 py-2 text-sm hover:bg-secondary/60">
                        <input
                          checked={selected.has(row.id)}
                          className="size-4 accent-[var(--brand)]"
                          onChange={() => toggle(row.id)}
                          type="checkbox"
                        />
                        <span className="min-w-0 flex-1" onMouseEnter={() => setPreviewId(row.id)}>
                          <span className="block truncate font-medium">{row.name || "Unnamed"}</span>
                          <span className="text-xs text-muted-foreground">
                            {row.phone}
                            {row.status ? ` · ${row.status}` : ""}
                          </span>
                        </span>
                      </label>
                    </li>
                  ))}
                </ul>
              )}
            </>
          )}
        </section>
      </div>
    </div>
  );
}
