"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, Copy, Loader2, Lock, Plus, X, Zap } from "lucide-react";

import { Button } from "@/components/ui/button";
import { useToast } from "@/components/ui/toast";
import { EmptyState } from "@/components/workspace/empty-state";
import { CrmRequestError, CrmSignInNeeded, crmRequest } from "@/lib/crm/client";
import { cn } from "@/lib/utils";

import { ERROR, Modal, NOTE } from "../client-accounts/shared";
import {
  CARD,
  CONFIG_FIELDS,
  CRM_WEBHOOK_BASE,
  FIELD,
  GENERIC_WEBHOOK_TYPES,
  INPUT,
  INTEGRATIONS_PATH,
  IntegrationLogo,
  autoMapFields,
  emptyFieldMapping,
  parseSheetUrlOrId,
  previewRow,
  type Integration,
  type SheetSourceSaved,
} from "./shared";

const BLASTING_PATH = "/workspace/aotms/blasting";

const STEPS = ["Integration details", "Field mapping", "Choose campaign", "Lead distribution", "Connect & finish"];

const SHEET_COLUMNS = [
  { key: "phone", label: "Phone (required)", mandatory: true },
  { key: "name", label: "Name" },
  { key: "email", label: "Email" },
  { key: "city", label: "City" },
  { key: "interested", label: "Interested" },
] as const;

const GUIDE = [
  ["Open your Google Sheet & click Share", 'Open your Google Sheet in the browser and click the "Share" button at the top-right corner.'],
  ['Set access to "Anyone with the link"', 'Under General access, change "Restricted" to "Anyone with the link" (Viewer) and click Done.'],
  ["Paste the sheet link & tab name", 'Copy the browser URL and paste it in "Google Sheet ID or full URL". Enter the sheet label and tab name (e.g. Sheet1).'],
  ["Select required columns", "Keep Phone, Name, Email, City and Interested switched on."],
  ["Test connection & sync", 'Click "Test connection & load columns" to check the leads, then "Confirm & sync".'],
];

interface SheetSource extends Required<Pick<SheetSourceSaved, "sheetId" | "gid" | "sheetRange" | "name" | "campaign" | "assignedTo">> {
  fieldMapping: Record<string, string>;
  allowedColumns: Record<string, boolean>;
  extraColumns: string[];
  columns: string[];
  columnsLoading: boolean;
  columnsError: string;
  availableTabs: string[];
}

const DEFAULT_ALLOWED = { phone: true, name: true, email: true, city: true, interested: true };

const emptySource = (): SheetSource => ({
  sheetId: "",
  gid: "",
  sheetRange: "",
  name: "",
  campaign: "",
  assignedTo: "",
  fieldMapping: emptyFieldMapping(),
  allowedColumns: { ...DEFAULT_ALLOWED },
  extraColumns: [],
  columns: [],
  columnsLoading: false,
  columnsError: "",
  availableTabs: [],
});

/** What the CRM stores for the sheet sources: no screen-only fields. */
function savedSources(sources: SheetSource[]) {
  return sources
    .filter((src) => src.sheetId)
    .map((src, i) => {
      const { sheetId, gid, sheetRange, name, fieldMapping, allowedColumns, extraColumns, assignedTo } = src;
      const label = name || `Sheet ${i + 1}`;
      return { sheetId, gid, sheetRange, name: label, campaign: label, fieldMapping, allowedColumns, extraColumns, assignedTo };
    });
}

interface Preview {
  sheetIdx: number;
  sheetName: string;
  tabName: string;
  columns: string[];
  sampleRows: Record<string, unknown>[];
  fieldMapping: Record<string, string>;
}

export function IntegrationDetailView({ id }: { id: string }) {
  const router = useRouter();
  const toast = useToast();

  const [integration, setIntegration] = React.useState<Integration | null>(null);
  const [loadState, setLoadState] = React.useState<"loading" | "ready" | "missing" | "sign-in">("loading");
  const [campaigns, setCampaigns] = React.useState<{ _id: string; name: string }[]>([]);
  const [users, setUsers] = React.useState<{ _id: string; name: string; role?: string }[]>([]);

  const [config, setConfig] = React.useState<Record<string, unknown>>({});
  const [fieldMapping, setFieldMapping] = React.useState<Record<string, string>>({ name: "name", phone: "phone", email: "email", location: "location", interested: "interested" });
  const [defaultCampaign, setDefaultCampaign] = React.useState("");
  const [defaultAssignedTo, setDefaultAssignedTo] = React.useState("");
  const [sources, setSources] = React.useState<SheetSource[]>([emptySource()]);
  const [activeIdx, setActiveIdx] = React.useState(0);
  const [step, setStep] = React.useState(0);

  const [saving, setSaving] = React.useState(false);
  const [confirmRemove, setConfirmRemove] = React.useState<"integration" | number | null>(null);
  const [showGuide, setShowGuide] = React.useState(false);
  const [preview, setPreview] = React.useState<Preview | null>(null);
  const [syncing, setSyncing] = React.useState(false);
  const [testing, setTesting] = React.useState(false);
  const [mappingTest, setMappingTest] = React.useState<{ ok: boolean; missing?: string[]; mapped?: Record<string, string>; error?: string } | null>(null);

  const apply = React.useCallback((intg: Integration) => {
    setIntegration(intg);
    setConfig(intg.config ?? {});
    setFieldMapping(intg.fieldMapping ?? { name: "name", phone: "phone", email: "email", location: "location", interested: "interested" });
    setDefaultCampaign(intg.defaultCampaign?._id ?? "");
    setDefaultAssignedTo(intg.defaultAssignedTo?._id ?? "");
    if (intg.type === "google_sheets") {
      const saved: SheetSourceSaved[] = intg.config?.sheetSources?.length
        ? intg.config.sheetSources
        : [{ sheetId: intg.config?.sheetId ?? "", gid: intg.config?.gid ?? "", sheetRange: intg.config?.sheetRange ?? "", name: "", fieldMapping: intg.fieldMapping ?? {} }];
      setSources((prev) =>
        saved.map((src) => {
          const kept = prev.find((p) => p.sheetId === (src.sheetId ?? "") && p.sheetRange === (src.sheetRange ?? ""));
          return {
            ...emptySource(),
            sheetId: src.sheetId ?? "",
            gid: src.gid ?? "",
            sheetRange: src.sheetRange ?? "",
            name: src.name ?? "",
            campaign: src.campaign ?? "",
            assignedTo: src.assignedTo ?? "",
            fieldMapping: { ...emptyFieldMapping(), ...(src.fieldMapping ?? {}) },
            allowedColumns: src.allowedColumns ?? { ...DEFAULT_ALLOWED },
            extraColumns: src.extraColumns ?? [],
            columns: kept?.columns ?? src.columns ?? [],
          };
        }),
      );
    }
  }, []);

  const fetchAll = React.useCallback(
    () =>
      Promise.all([
        crmRequest<Integration>(`/integrations/${id}`),
        crmRequest<{ campaigns?: { _id: string; name: string }[] }>("/campaigns").catch(() => ({ campaigns: [] })),
        crmRequest<{ users?: { _id: string; name: string; role?: string }[] }>("/users").catch(() => ({ users: [] })),
      ]).then(
        ([intg, camp, people]) => {
          apply(intg);
          setCampaigns(camp.campaigns ?? []);
          setUsers(people.users ?? []);
          setLoadState("ready");
        },
        (e) => setLoadState(e instanceof CrmSignInNeeded ? "sign-in" : "missing"),
      ),
    [id, apply],
  );

  React.useEffect(() => {
    void fetchAll();
  }, [fetchAll]);

  const back = (
    <Link className="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground" href={INTEGRATIONS_PATH}>
      <ArrowLeft aria-hidden className="size-4" /> Back to Integrations
    </Link>
  );

  if (loadState === "sign-in") {
    return (
      <EmptyState
        description="Integrations are read from the CRM. Sign out, then sign in with your CRM email and password."
        icon={Lock}
        title="Sign in with your CRM login"
      />
    );
  }
  if (loadState === "loading") {
    return (
      <div className="flex items-center justify-center gap-2 py-16 text-sm text-muted-foreground">
        <Loader2 aria-hidden className="size-4 animate-spin" /> Loading…
      </div>
    );
  }
  if (loadState === "missing" || !integration) {
    return (
      <div className="space-y-4">
        {back}
        <p className={`${CARD} p-8 text-center text-sm text-muted-foreground`}>Integration not found.</p>
      </div>
    );
  }

  const type = integration.type;
  const isSheets = type === "google_sheets";
  const generic = GENERIC_WEBHOOK_TYPES.includes(type);
  const webhookUrl = `${CRM_WEBHOOK_BASE}/integrations/webhook/${integration.webhookKey ?? ""}`;
  const current = sources[activeIdx] ?? emptySource();

  const updateSource = (idx: number, patch: Partial<SheetSource>) =>
    setSources((prev) => prev.map((s, i) => (i === idx ? { ...s, ...patch } : s)));

  async function save(extra: Record<string, unknown> = {}, { quiet = false, list = sources } = {}) {
    setSaving(true);
    try {
      let payloadConfig = config;
      let payloadMapping = fieldMapping;
      if (isSheets) {
        const clean = savedSources(list);
        payloadConfig = { ...config, sheetSources: clean, sheetId: clean[0]?.sheetId ?? "", sheetRange: clean[0]?.sheetRange ?? "" };
        payloadMapping = clean[0]?.fieldMapping ?? fieldMapping;
      }
      await crmRequest(`/integrations/${id}`, {
        method: "PUT",
        body: {
          config: payloadConfig,
          fieldMapping: payloadMapping,
          defaultCampaign: defaultCampaign || null,
          defaultAssignedTo: defaultAssignedTo || null,
          ...extra,
        },
      });
      if (!quiet) toast.push({ title: "Configuration saved", tone: "success" });
      void fetchAll();
      return true;
    } catch (e) {
      toast.push({ title: e instanceof Error ? e.message : "Save failed", tone: "error" });
      return false;
    } finally {
      setSaving(false);
    }
  }

  async function removeIntegration() {
    try {
      await crmRequest(`/integrations/${id}`, { method: "DELETE" });
      router.push(INTEGRATIONS_PATH);
    } catch {
      toast.push({ title: "Failed to remove", tone: "error" });
      setConfirmRemove(null);
    }
  }

  async function removeSource(idx: number) {
    const next = sources.filter((_, i) => i !== idx);
    const list = next.length ? next : [emptySource()];
    setSources(list);
    setActiveIdx((a) => Math.min(a, list.length - 1));
    setConfirmRemove(null);
    await save({}, { quiet: true, list });
  }

  function changeSheetLink(idx: number, value: string) {
    const { sheetId, gid, tabName } = parseSheetUrlOrId(value);
    const patch: Partial<SheetSource> = { sheetId, columns: [], columnsError: "" };
    if (gid) patch.gid = gid;
    if (tabName && !sources[idx]?.sheetRange) patch.sheetRange = `'${tabName}'!A:ZZ`;
    updateSource(idx, patch);
  }

  /** Reads the header row and every row, suggests a mapping and opens the preview. */
  async function testConnection(idx: number) {
    const src = sources[idx];
    if (!src.sheetId) {
      updateSource(idx, { columnsError: "Please enter a Google Sheet ID or URL." });
      return;
    }
    const range = (src.sheetRange || "").replace(/!:+/g, "!").trim();
    const parsed = parseSheetUrlOrId(src.sheetId);
    const sheetId = parsed.sheetId || src.sheetId;
    const gid = parsed.gid || src.gid;
    updateSource(idx, { sheetRange: range, columnsLoading: true, columnsError: "" });

    try {
      const res = await crmRequest<{ success?: boolean; message?: string; columns?: string[]; sampleRows?: Record<string, unknown>[] }>(
        `/integrations/${id}/sheets/columns`,
        { params: { sheetId, range, gid } },
      );
      const cols = res.columns ?? [];
      if (!res.success || cols.length === 0) {
        updateSource(idx, {
          columnsLoading: false,
          columnsError:
            res.message ||
            'No columns found in the sheet. Make sure it has a header row and is shared with "Anyone with the link".',
        });
        return;
      }
      const suggested = autoMapFields(cols);
      const mapping = { ...src.fieldMapping };
      for (const [k, v] of Object.entries(suggested)) if (!mapping[k] && v) mapping[k] = v;

      const updated = { ...src, sheetId, gid, sheetRange: range, columns: cols, columnsLoading: false, columnsError: "", fieldMapping: mapping };
      const list = sources.map((s, i) => (i === idx ? updated : s));
      setSources(list);
      setPreview({
        sheetIdx: idx,
        sheetName: src.name || `Sheet ${idx + 1}`,
        tabName: range || "Default sheet",
        columns: cols,
        sampleRows: res.sampleRows ?? [],
        fieldMapping: mapping,
      });
      // Keep what was just read, as the CRM screen does.
      void crmRequest(`/integrations/${id}`, {
        method: "PUT",
        body: (() => {
          const clean = savedSources(list);
          return {
            config: { ...config, sheetSources: clean, sheetId: clean[0]?.sheetId ?? "", sheetRange: clean[0]?.sheetRange ?? "" },
            fieldMapping: clean[0]?.fieldMapping ?? fieldMapping,
          };
        })(),
      }).catch(() => {});
    } catch (e) {
      const tabs = e instanceof CrmRequestError ? e.data?.availableTabs : undefined;
      updateSource(idx, {
        columnsLoading: false,
        columnsError:
          (e instanceof Error && e.message) || 'Could not load columns. Check that the sheet is shared with "Anyone with the link".',
        availableTabs: Array.isArray(tabs) ? tabs.map(String) : [],
      });
    }
  }

  async function confirmAndSync() {
    setSyncing(true);
    try {
      if (!(await save({}, { quiet: true }))) return;
      await crmRequest(`/integrations/${id}/sheets/import`, { method: "POST", body: { sheetId: sources[activeIdx]?.sheetId } });
      setPreview(null);
      toast.push({ title: "Sheet synced. Its leads are now a campaign in Blasting.", tone: "success" });
      router.push(BLASTING_PATH);
    } catch (e) {
      toast.push({ title: e instanceof Error ? e.message : "Sync failed. Please check sheet permissions.", tone: "error" });
    } finally {
      setSyncing(false);
    }
  }

  /** Dry run of the saved mapping: proves vendor fields resolve, creates no lead. */
  async function testMapping() {
    setTesting(true);
    setMappingTest(null);
    const sample: Record<string, string> = {};
    for (const [leadField, sourceField] of Object.entries(fieldMapping)) {
      if (!sourceField) continue;
      sample[sourceField] = leadField === "phone" ? "9876543210" : leadField === "email" ? "test@example.com" : `Test ${leadField}`;
    }
    try {
      setMappingTest(await crmRequest(`/integrations/${id}/webhook/test`, { method: "POST", body: { payload: sample } }));
    } catch (e) {
      setMappingTest({ ok: false, error: e instanceof Error ? e.message : "Test failed" });
    } finally {
      setTesting(false);
    }
  }

  const copy = (text: string) =>
    navigator.clipboard.writeText(text).then(
      () => toast.push({ title: "Copied", tone: "success", duration: 1500 }),
      () => {},
    );

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        {back}
        <div className="flex gap-2">
          {isSheets ? (
            <Button onClick={() => setShowGuide(true)} size="sm" variant="outline">
              How to connect
            </Button>
          ) : null}
          <Button onClick={() => setConfirmRemove("integration")} size="sm" variant="destructive">
            Unlink
          </Button>
        </div>
      </div>

      <div className={`${CARD} flex flex-wrap items-center justify-between gap-3 p-4`}>
        <div className="flex items-center gap-3">
          <IntegrationLogo name={integration.name} size={44} type={type} />
          <div>
            <h2 className="text-lg font-semibold">{integration.name}</h2>
            <p className="text-sm text-muted-foreground">
              {isSheets ? "Connect Google Sheets and sync leads. Each sheet becomes a campaign in Blasting." : integration.description}
            </p>
          </div>
        </div>
        {isSheets ? <span className="rounded-full bg-sky-50 px-3 py-1 text-xs font-semibold text-sky-800">Direct cloud sync</span> : null}
      </div>

      {isSheets ? (
        <div className="space-y-4">
          <div className={`${CARD} flex items-center gap-2 overflow-x-auto p-2`}>
            <span className="px-2 text-xs font-semibold uppercase text-muted-foreground">Sheets</span>
            {sources.map((src, idx) => (
              <span
                className={cn(
                  "inline-flex shrink-0 items-center gap-1 rounded-md border text-xs font-medium",
                  idx === activeIdx ? "border-brand bg-brand text-white" : "border-border bg-card",
                )}
                key={idx}
              >
                <button className="px-3 py-1.5" onClick={() => setActiveIdx(idx)} type="button">
                  {src.name || `Sheet ${idx + 1}`}
                </button>
                {sources.length > 1 || src.sheetId ? (
                  <button aria-label={`Remove ${src.name || `sheet ${idx + 1}`}`} className="pr-2 opacity-70 hover:opacity-100" onClick={() => setConfirmRemove(idx)} type="button">
                    <X aria-hidden className="size-3.5" />
                  </button>
                ) : null}
              </span>
            ))}
            <Button
              onClick={() => {
                setSources((prev) => [...prev, emptySource()]);
                setActiveIdx(sources.length);
              }}
              size="sm"
              variant="ghost"
            >
              <Plus aria-hidden /> Add sheet
            </Button>
          </div>

          <div className={`${CARD} space-y-4 p-4`}>
            <div className="grid gap-3 sm:grid-cols-3">
              <label className={FIELD}>
                Sheet label / title
                <input className={INPUT} onChange={(e) => updateSource(activeIdx, { name: e.target.value })} placeholder="e.g. Python batch leads" value={current.name} />
                <span className="font-normal">Campaign name shown in Blasting.</span>
              </label>
              <label className={FIELD}>
                Google Sheet ID or full URL
                <input className={INPUT} onChange={(e) => changeSheetLink(activeIdx, e.target.value)} placeholder="https://docs.google.com/spreadsheets/d/…" value={current.sheetId} />
              </label>
              <label className={FIELD}>
                Sheet tab name / range
                <input className={INPUT} onChange={(e) => updateSource(activeIdx, { sheetRange: e.target.value })} placeholder="'Sheet1'!A:ZZ" value={current.sheetRange} />
              </label>
            </div>

            {current.columnsError ? (
              <div className={ERROR} role="alert">
                {current.columnsError}
                {current.availableTabs.length ? (
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    <span className="text-xs">Tabs in this sheet:</span>
                    {current.availableTabs.map((tab) => (
                      <button
                        className="rounded-md border border-red-200 bg-white px-2 py-0.5 text-xs"
                        key={tab}
                        onClick={() => updateSource(activeIdx, { sheetRange: `'${tab}'!A:ZZ`, columnsError: "", availableTabs: [] })}
                        type="button"
                      >
                        {tab}
                      </button>
                    ))}
                  </div>
                ) : null}
                <button className="mt-2 block text-xs font-semibold underline" onClick={() => setShowGuide(true)} type="button">
                  View connection steps
                </button>
              </div>
            ) : null}

            <fieldset className="space-y-2">
              <legend className="text-xs font-semibold uppercase text-muted-foreground">Columns to import</legend>
              <div className="flex flex-wrap gap-2">
                {SHEET_COLUMNS.map((col) => {
                  const on = col.key === "phone" || current.allowedColumns[col.key] !== false;
                  return (
                    <label
                      className={cn(
                        "inline-flex items-center gap-2 rounded-lg border px-3 py-1.5 text-sm",
                        on ? "border-brand bg-brand-soft/40" : "border-border",
                        col.key === "phone" && "opacity-80",
                      )}
                      key={col.key}
                    >
                      <input
                        checked={on}
                        disabled={col.key === "phone"}
                        onChange={() =>
                          updateSource(activeIdx, { allowedColumns: { ...current.allowedColumns, [col.key]: !on } })
                        }
                        type="checkbox"
                      />
                      {col.label}
                    </label>
                  );
                })}
              </div>
            </fieldset>

            {current.columns.length ? (
              <details className="rounded-lg border border-border p-3 text-sm">
                <summary className="cursor-pointer font-medium">Field mapping ({current.columns.length} columns found)</summary>
                <div className="mt-3 grid gap-2 sm:grid-cols-2">
                  {Object.keys(emptyFieldMapping()).map((field) => (
                    <label className={FIELD} key={field}>
                      {field}
                      <select
                        className={INPUT}
                        onChange={(e) => updateSource(activeIdx, { fieldMapping: { ...current.fieldMapping, [field]: e.target.value } })}
                        value={current.fieldMapping[field] ?? ""}
                      >
                        <option value="">Not mapped</option>
                        {current.columns.map((c) => (
                          <option key={c} value={c}>
                            {c}
                          </option>
                        ))}
                      </select>
                    </label>
                  ))}
                </div>
              </details>
            ) : null}

            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-4">
              <Button disabled={current.columnsLoading} onClick={() => void testConnection(activeIdx)}>
                {current.columnsLoading ? <Loader2 aria-hidden className="animate-spin" /> : <Zap aria-hidden />}
                {current.columnsLoading ? "Loading sheet leads…" : "Test connection & load columns"}
              </Button>
              <div className="flex gap-2">
                <Button asChild variant="outline">
                  <Link href={BLASTING_PATH}>Open Blasting →</Link>
                </Button>
                <Button disabled={saving} onClick={() => void save({ status: "active" })} variant="secondary">
                  {saving ? "Saving…" : "Save configuration"}
                </Button>
              </div>
            </div>
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          <ol className="flex flex-wrap gap-2">
            {STEPS.map((label, i) => (
              <li key={label}>
                <button
                  className={cn(
                    "rounded-full border px-3 py-1 text-xs font-medium",
                    i === step ? "border-brand bg-brand text-white" : i < step ? "border-brand/40 bg-brand-soft/40" : "border-border",
                  )}
                  onClick={() => setStep(i)}
                  type="button"
                >
                  {i + 1}. {label}
                </button>
              </li>
            ))}
          </ol>

          <div className={`${CARD} space-y-4 p-4`}>
            {step === 0 ? (
              <>
                <h3 className="font-semibold">Connection details</h3>
                {(CONFIG_FIELDS[type] ?? []).length ? (
                  <div className="grid gap-3 sm:grid-cols-2">
                    {(CONFIG_FIELDS[type] ?? []).map((f) => (
                      <label className={FIELD} key={f.key}>
                        {f.label}
                        <input
                          className={INPUT}
                          onChange={(e) => setConfig((prev) => ({ ...prev, [f.key]: e.target.value }))}
                          placeholder={f.placeholder}
                          value={String(config[f.key] ?? "")}
                        />
                        {f.hint ? <span className="font-normal">{f.hint}</span> : null}
                      </label>
                    ))}
                  </div>
                ) : null}
                {generic ? (
                  <div className={NOTE}>
                    <div className="mb-1 font-medium">Webhook URL — paste this in {integration.name}:</div>
                    <div className="flex items-center gap-2">
                      <code className="min-w-0 flex-1 break-all rounded bg-white px-2 py-1 text-xs">{webhookUrl}</code>
                      <Button onClick={() => void copy(webhookUrl)} size="sm" variant="outline">
                        <Copy aria-hidden /> Copy
                      </Button>
                    </div>
                  </div>
                ) : null}
                <div className="space-y-2">
                  <Button disabled={testing} onClick={() => void testMapping()} size="sm" variant="outline">
                    {testing ? "Testing mapping…" : "Test field mapping"}
                  </Button>
                  {mappingTest ? (
                    <div
                      className={cn(
                        "rounded-lg border px-3 py-2 text-sm",
                        mappingTest.ok ? "border-emerald-200 bg-emerald-50 text-emerald-800" : "border-red-200 bg-red-50 text-red-700",
                      )}
                    >
                      {mappingTest.ok
                        ? `Mapping OK → name: ${mappingTest.mapped?.name}, phone: ${mappingTest.mapped?.phone}${mappingTest.mapped?.email ? `, email: ${mappingTest.mapped.email}` : ""}`
                        : `Could not resolve: ${mappingTest.missing?.length ? mappingTest.missing.join(", ") : mappingTest.error || "unknown error"}`}
                    </div>
                  ) : null}
                </div>
                {integration.inboundEvents?.length ? (
                  <div className="overflow-hidden rounded-lg border border-border text-sm">
                    <div className="bg-secondary px-3 py-1.5 text-xs font-semibold">Recent deliveries</div>
                    {[...integration.inboundEvents]
                      .slice(-5)
                      .reverse()
                      .map((ev, i) => (
                        <div className="border-t border-border px-3 py-1.5" key={i}>
                          <span className={cn("font-semibold", ev.status === "ok" || ev.status === "success" ? "text-emerald-700" : "text-red-700")}>
                            {ev.status}
                          </span>
                          {ev.message ? ` · ${ev.message}` : ""}
                          {ev.at ? <span className="text-muted-foreground"> · {new Date(ev.at).toLocaleString("en-IN")}</span> : null}
                        </div>
                      ))}
                  </div>
                ) : null}
              </>
            ) : null}

            {step === 1 ? (
              <>
                <h3 className="font-semibold">Field mapping</h3>
                <p className="text-sm text-muted-foreground">For each CRM field, type the field name the source sends.</p>
                <div className="space-y-2">
                  {Object.keys(fieldMapping).map((field) => (
                    <div className="grid grid-cols-[8rem_1rem_1fr] items-center gap-2" key={field}>
                      <span className="text-sm font-medium">{field}</span>
                      <span aria-hidden className="text-muted-foreground">←</span>
                      <input
                        aria-label={`Source field for ${field}`}
                        className={INPUT}
                        onChange={(e) => setFieldMapping((prev) => ({ ...prev, [field]: e.target.value }))}
                        placeholder={`Source field for "${field}"`}
                        value={fieldMapping[field] ?? ""}
                      />
                    </div>
                  ))}
                </div>
              </>
            ) : null}

            {step === 2 ? (
              <label className={FIELD}>
                <span className="text-sm font-semibold text-foreground">Default campaign</span>
                <select className={INPUT} onChange={(e) => setDefaultCampaign(e.target.value)} value={defaultCampaign}>
                  <option value="">No campaign</option>
                  {campaigns.map((c) => (
                    <option key={c._id} value={c._id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </label>
            ) : null}

            {step === 3 ? (
              <label className={FIELD}>
                <span className="text-sm font-semibold text-foreground">Lead distribution</span>
                <select className={INPUT} onChange={(e) => setDefaultAssignedTo(e.target.value)} value={defaultAssignedTo}>
                  <option value="">Auto assign / none</option>
                  {users.map((u) => (
                    <option key={u._id} value={u._id}>
                      {u.name}
                      {u.role ? ` (${u.role})` : ""}
                    </option>
                  ))}
                </select>
              </label>
            ) : null}

            {step >= 4 ? (
              <div>
                <h3 className="font-semibold">Ready to save</h3>
                <p className="text-sm text-muted-foreground">Click Save &amp; finish to activate this source.</p>
              </div>
            ) : null}
          </div>

          <div className="flex justify-between">
            <Button disabled={step === 0} onClick={() => setStep((s) => Math.max(0, s - 1))} variant="outline">
              Back
            </Button>
            <Button
              disabled={saving}
              onClick={async () => {
                if (step >= 4) await save({ status: "active" });
                else if (await save({}, { quiet: true })) setStep((s) => s + 1);
              }}
            >
              {saving ? "Saving…" : step >= 4 ? "Save & finish" : "Next"}
            </Button>
          </div>
        </div>
      )}

      {showGuide ? (
        <Modal
          footer={
            <Button onClick={() => setShowGuide(false)} size="sm">
              Got it
            </Button>
          }
          onClose={() => setShowGuide(false)}
          title="How to connect a Google Sheet"
        >
          <ol className="space-y-3">
            {GUIDE.map(([title, text], i) => (
              <li className="flex gap-3" key={title}>
                <span className="grid size-6 shrink-0 place-items-center rounded-full bg-brand text-xs font-bold text-white">{i + 1}</span>
                <div>
                  <div className="text-sm font-medium">{title}</div>
                  <div className="text-sm text-muted-foreground">{text}</div>
                </div>
              </li>
            ))}
          </ol>
        </Modal>
      ) : null}

      {preview ? (
        <Modal
          footer={
            <>
              <Button disabled={syncing} onClick={() => setPreview(null)} size="sm" variant="outline">
                Cancel
              </Button>
              <Button disabled={syncing} onClick={() => void confirmAndSync()} size="sm">
                {syncing ? "Syncing…" : "Confirm & sync"}
              </Button>
            </>
          }
          onClose={() => setPreview(null)}
          title={`${preview.sheetName} · ${preview.sampleRows.length} leads found`}
          wide
        >
          <p className="text-xs text-muted-foreground">Tab: {preview.tabName}</p>
          {preview.sampleRows.length ? (
            <div className="max-h-96 overflow-auto rounded-lg border border-border">
              <table className="w-full text-sm">
                <thead className="sticky top-0 bg-secondary text-left text-xs">
                  <tr>
                    {["#", "Name", "Phone", "Email", "City", "Interested"].map((h) => (
                      <th className="px-3 py-2 font-medium" key={h}>
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {preview.sampleRows.map((row, i) => {
                    const item = previewRow(row, preview.fieldMapping);
                    return (
                      <tr key={i}>
                        <td className="px-3 py-1.5 text-muted-foreground">{i + 1}</td>
                        <td className="px-3 py-1.5">{item.name}</td>
                        <td className="px-3 py-1.5 tabular-nums">{item.phone}</td>
                        <td className="px-3 py-1.5">{item.email}</td>
                        <td className="px-3 py-1.5">{item.city}</td>
                        <td className="px-3 py-1.5">{item.interested}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="text-sm text-muted-foreground">The header row was read, but the sheet has no lead rows yet.</p>
          )}
        </Modal>
      ) : null}

      {confirmRemove !== null ? (
        <Modal
          footer={
            <>
              <Button onClick={() => setConfirmRemove(null)} size="sm" variant="outline">
                Cancel
              </Button>
              <Button
                onClick={() => void (confirmRemove === "integration" ? removeIntegration() : removeSource(confirmRemove))}
                size="sm"
                variant="destructive"
              >
                Remove
              </Button>
            </>
          }
          onClose={() => setConfirmRemove(null)}
          title={confirmRemove === "integration" ? `Unlink ${integration.name}?` : "Remove this sheet?"}
        >
          <p className="text-sm">
            {confirmRemove === "integration"
              ? "Leads already imported stay in the CRM. New leads from this source stop arriving."
              : "Leads already synced from this sheet stay in the CRM."}
          </p>
        </Modal>
      ) : null}
    </div>
  );
}
