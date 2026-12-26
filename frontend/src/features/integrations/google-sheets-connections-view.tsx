"use client";

import * as React from "react";
import Link from "next/link";
import {
  ArrowLeft,
  CheckCircle2,
  ExternalLink,
  FileSpreadsheet,
  Loader2,
  Trash2,
} from "lucide-react";

import { Button } from "@/components/ui/button";
import { useToast } from "@/components/ui/toast";
import { PageHeader } from "@/components/workspace/page-header";
import { cn } from "@/lib/utils";

import {
  connectGoogleSheet,
  fetchGoogleSheetConnections,
  previewGoogleSheet,
  removeGoogleSheetConnection,
  type GoogleSheetConnection,
  type GoogleSheetPreview,
} from "./google-sheets-api";

const CARD = "rounded-xl border border-border bg-card shadow-xs";
const FIELD = "flex flex-col gap-1 text-xs font-medium text-muted-foreground";
const INPUT =
  "h-9 w-full rounded-md border border-input bg-background px-3 text-sm text-foreground outline-none focus-visible:ring-[3px] focus-visible:ring-ring/40 disabled:opacity-60";

const INTEGRATIONS_PATH = "/workspace/apps";

/**
 * Google Sheets connections: paste a public sheet link, test it to load its
 * columns, then connect it. Saved connections live per workspace and can be
 * opened in Google Sheets or removed here.
 */
export function GoogleSheetsConnectionsView() {
  const toast = useToast();

  const [connections, setConnections] = React.useState<GoogleSheetConnection[] | null>(null);
  const [listError, setListError] = React.useState("");

  const [urlOrId, setUrlOrId] = React.useState("");
  const [name, setName] = React.useState("");
  const [range, setRange] = React.useState("");
  const [preview, setPreview] = React.useState<GoogleSheetPreview | null>(null);
  const [formError, setFormError] = React.useState("");
  const [testing, setTesting] = React.useState(false);
  const [connecting, setConnecting] = React.useState(false);

  const [confirmId, setConfirmId] = React.useState<string | null>(null);
  const [removingId, setRemovingId] = React.useState<string | null>(null);

  async function load() {
    try {
      const result = await fetchGoogleSheetConnections();
      setConnections(result.connections);
      setListError("");
    } catch (error) {
      setListError(
        error instanceof Error ? error.message : "Could not load Google Sheets connections.",
      );
    }
  }

  React.useEffect(() => {
    let active = true;

    fetchGoogleSheetConnections()
      .then((result) => {
        if (!active) return;
        setConnections(result.connections);
        setListError("");
      })
      .catch((error: unknown) => {
        if (!active) return;
        setListError(
          error instanceof Error ? error.message : "Could not load Google Sheets connections.",
        );
      });

    return () => {
      active = false;
    };
  }, []);

  // A preview belongs to the link and tab it was read for, so typing a new
  // link or tab drops the previous preview.
  function changeLink(next: string) {
    setUrlOrId(next);
    setPreview(null);
    setFormError("");
  }

  function changeRange(next: string) {
    setRange(next);
    setPreview(null);
    setFormError("");
  }

  async function testConnection() {
    const link = urlOrId.trim();
    if (!link) {
      setFormError("Paste the Google Sheet link or ID first.");
      return;
    }

    setTesting(true);
    setFormError("");
    try {
      const result = await previewGoogleSheet({ urlOrId: link, range: range.trim() });
      setPreview(result);
      toast.push({
        title: "Connection works",
        description: `Loaded ${result.columns.length} column${result.columns.length === 1 ? "" : "s"}.`,
        tone: "success",
      });
    } catch (error) {
      setPreview(null);
      setFormError(error instanceof Error ? error.message : "Could not read that Google Sheet.");
    } finally {
      setTesting(false);
    }
  }

  async function connect() {
    const link = urlOrId.trim();
    if (!link) {
      setFormError("Paste the Google Sheet link or ID first.");
      return;
    }

    setConnecting(true);
    setFormError("");
    try {
      const { connection } = await connectGoogleSheet({
        urlOrId: link,
        name: name.trim(),
        range: range.trim(),
      });
      setConnections((current) => [
        connection,
        ...(current ?? []).filter((item) => item.id !== connection.id),
      ]);
      setUrlOrId("");
      setName("");
      setRange("");
      setPreview(null);
      toast.push({
        title: "Google Sheet connected",
        description: `${connection.name} is now connected to this workspace.`,
        tone: "success",
      });
      void load();
    } catch (error) {
      setFormError(
        error instanceof Error ? error.message : "Could not connect that Google Sheet.",
      );
    } finally {
      setConnecting(false);
    }
  }

  async function remove(id: string) {
    setRemovingId(id);
    try {
      await removeGoogleSheetConnection(id);
      setConnections((current) => (current ?? []).filter((item) => item.id !== id));
      setConfirmId(null);
      toast.push({ title: "Connection removed", tone: "success" });
    } catch (error) {
      toast.push({
        title: error instanceof Error ? error.message : "Could not remove the connection.",
        tone: "error",
      });
    } finally {
      setRemovingId(null);
    }
  }

  const busy = testing || connecting;

  return (
    <div className="space-y-6">
      <Link
        className="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground"
        href={INTEGRATIONS_PATH}
      >
        <ArrowLeft aria-hidden className="size-4" /> Back to Integrations
      </Link>

      <PageHeader
        description="Connect a Google Sheet your team shares so contacts, orders and form replies can flow between the sheet and your WhatsApp workspace."
        eyebrow="Integrations"
        title="Google Sheets"
      />

      <section aria-labelledby="connect-sheet-heading" className={cn(CARD, "space-y-4 p-4 sm:p-5")}>
        <div className="flex items-start gap-3">
          <span className="grid size-10 shrink-0 place-items-center rounded-lg border border-border bg-background">
            <FileSpreadsheet aria-hidden className="size-5 text-emerald-600" />
          </span>
          <div>
            <h2 className="font-semibold text-foreground" id="connect-sheet-heading">
              Connect a Google Sheet
            </h2>
            <p className="mt-0.5 text-sm text-muted-foreground">
              Paste a sheet link you have shared with &quot;Anyone with the link&quot; (Viewer).
            </p>
          </div>
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <label className={cn(FIELD, "sm:col-span-2")}>
            Google Sheet link or ID
            <input
              className={INPUT}
              disabled={busy}
              onChange={(event) => changeLink(event.target.value)}
              placeholder="https://docs.google.com/spreadsheets/d/…"
              value={urlOrId}
            />
          </label>
          <label className={FIELD}>
            Connection name (optional)
            <input
              className={INPUT}
              disabled={busy}
              onChange={(event) => setName(event.target.value)}
              placeholder="Sales leads"
              value={name}
            />
          </label>
          <label className={FIELD}>
            Tab or range (optional)
            <input
              className={INPUT}
              disabled={busy}
              onChange={(event) => changeRange(event.target.value)}
              placeholder="Leads or Leads!A:ZZ"
              value={range}
            />
          </label>
        </div>

        <p className="text-xs text-muted-foreground">
          Open the sheet in Google Drive, click Share, and set General access to Anyone with the
          link (Viewer). Private sheets cannot be read.
        </p>

        {formError ? (
          <div
            className="rounded-lg border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm text-destructive"
            role="alert"
          >
            {formError}
          </div>
        ) : null}

        <div className="flex flex-wrap items-center gap-2">
          <Button
            disabled={busy || !urlOrId.trim()}
            onClick={() => void testConnection()}
            type="button"
            variant="outline"
          >
            {testing ? <Loader2 aria-hidden className="size-4 animate-spin" /> : null}
            {testing ? "Testing…" : "Test connection & load columns"}
          </Button>
          <Button
            disabled={busy || !urlOrId.trim()}
            onClick={() => void connect()}
            type="button"
          >
            {connecting ? <Loader2 aria-hidden className="size-4 animate-spin" /> : null}
            {connecting ? "Connecting…" : "Connect sheet"}
          </Button>
          {preview ? (
            <span className="inline-flex items-center gap-1.5 text-sm text-emerald-700">
              <CheckCircle2 aria-hidden className="size-4" />
              {preview.columns.length} columns loaded
            </span>
          ) : null}
        </div>

        {preview ? (
          <div className="space-y-3 rounded-lg border border-border bg-background p-3">
            <div>
              <p className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">
                Columns
              </p>
              <ul className="mt-2 flex flex-wrap gap-1.5">
                {preview.columns.map((column) => (
                  <li
                    className="rounded-full border border-border bg-card px-2.5 py-0.5 text-xs text-foreground"
                    key={column}
                  >
                    {column}
                  </li>
                ))}
              </ul>
            </div>
            {preview.sampleRows.length > 0 ? (
              <div className="overflow-x-auto">
                <table className="w-full min-w-max text-left text-sm">
                  <thead>
                    <tr className="border-b border-border text-xs text-muted-foreground">
                      {preview.columns.map((column) => (
                        <th className="px-2 py-1.5 font-medium" key={column}>
                          {column}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {preview.sampleRows.map((row, index) => (
                      <tr className="border-b border-border/60 last:border-0" key={index}>
                        {preview.columns.map((column) => (
                          <td className="px-2 py-1.5 text-foreground" key={column}>
                            {row[column] || <span className="text-muted-foreground">—</span>}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : null}
          </div>
        ) : null}
      </section>

      <section aria-labelledby="connected-sheets-heading" className="space-y-2">
        <h2 className="text-sm font-semibold" id="connected-sheets-heading">
          Connected sheets{connections ? ` (${connections.length})` : ""}
        </h2>

        {listError ? (
          <p className={cn(CARD, "p-6 text-center text-sm text-destructive")}>{listError}</p>
        ) : null}

        {!listError && connections === null ? (
          <div
            className={cn(
              CARD,
              "flex items-center justify-center gap-2 p-8 text-sm text-muted-foreground",
            )}
          >
            <Loader2 aria-hidden className="size-4 animate-spin" /> Loading connections…
          </div>
        ) : null}

        {!listError && connections !== null && connections.length === 0 ? (
          <p className={cn(CARD, "p-8 text-center text-sm text-muted-foreground")}>
            No Google Sheets connected yet. Paste a sheet link above to connect your first one.
          </p>
        ) : null}

        {!listError && connections && connections.length > 0 ? (
          <ul className={cn(CARD, "divide-y divide-border")}>
            {connections.map((connection) => (
              <li className="flex flex-wrap items-center gap-3 px-4 py-3" key={connection.id}>
                <span className="grid size-9 shrink-0 place-items-center rounded-lg border border-border bg-background">
                  <FileSpreadsheet aria-hidden className="size-4 text-emerald-600" />
                </span>
                <div className="min-w-0 flex-1">
                  <div className="font-medium text-foreground">{connection.name}</div>
                  <div className="text-xs text-muted-foreground">
                    {connection.columns.length} columns
                    {connection.sheetRange ? ` · ${connection.sheetRange}` : ""} · connected{" "}
                    {new Date(connection.createdAt).toLocaleDateString()}
                  </div>
                </div>
                <Button asChild size="sm" variant="outline">
                  <a href={connection.sheetUrl} rel="noopener noreferrer" target="_blank">
                    Open sheet <ExternalLink aria-hidden className="size-3.5" />
                  </a>
                </Button>
                {confirmId === connection.id ? (
                  <div className="flex items-center gap-1.5">
                    <Button
                      disabled={removingId === connection.id}
                      onClick={() => void remove(connection.id)}
                      size="sm"
                      variant="destructive"
                    >
                      {removingId === connection.id ? "Removing…" : "Confirm remove"}
                    </Button>
                    <Button
                      disabled={removingId === connection.id}
                      onClick={() => setConfirmId(null)}
                      size="sm"
                      variant="ghost"
                    >
                      Cancel
                    </Button>
                  </div>
                ) : (
                  <Button onClick={() => setConfirmId(connection.id)} size="sm" variant="ghost">
                    <Trash2 aria-hidden className="size-3.5" /> Remove
                  </Button>
                )}
              </li>
            ))}
          </ul>
        ) : null}
      </section>
    </div>
  );
}
