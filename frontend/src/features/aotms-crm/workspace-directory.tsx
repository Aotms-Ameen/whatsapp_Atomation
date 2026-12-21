"use client";

import Link from "next/link";
import { useState } from "react";
import { useAccess } from "@/components/workspace/access-provider";
import { request } from "@/lib/api/http";

type Entry = {
  name: string; plan: string; replyMode: string; members: number;
  messages: number; numbers: number; verified: number; lastEvent: string | null;
};

const india = new Intl.DateTimeFormat("en-IN", {
  timeZone: "Asia/Kolkata", dateStyle: "medium", timeStyle: "short",
});

export function WorkspaceDirectory() {
  const { directoryOwner, crmLinked, role } = useAccess();
  if (!directoryOwner || !crmLinked || role !== "OWNER") return null;
  return <Directory />;
}

function Directory() {
  const [rows, setRows] = useState<Entry[] | null>(null);
  const [query, setQuery] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  const [attention, setAttention] = useState(false);

  async function refresh() {
    setBusy(true);
    setError(false);
    setRows(null);
    try {
      const data = await request<{ workspaces: Entry[] }>("/v1/workspaces/directory", { method: "GET" });
      setRows(data.workspaces);
    } catch {
      setError(true);
    } finally {
      setBusy(false);
    }
  }

  const needsSetup = (r: Entry) => !r.numbers || r.verified !== r.numbers || !r.lastEvent || r.replyMode === "TEST";
  const shown = rows?.filter(r => (!attention || needsSetup(r)) &&
    r.name.toLowerCase().includes(query.trim().toLowerCase()));
  return (
    <section className="space-y-4 rounded-2xl border bg-background p-5" aria-label="WhatsApp workspaces">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold">WhatsApp workspaces</h2>
          <p className="text-sm text-muted-foreground">Owner view · Workspace plans and activity. Manage CRM billing below.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Link href="/workspace/aotms/move-number"
            className="rounded-lg border px-4 py-2 text-sm font-medium">
            Move AOTMS number
          </Link>
          <button type="button" disabled={busy} onClick={refresh}
            className="rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground disabled:opacity-60">
            {busy ? "Loading…" : rows ? "Refresh" : "View workspaces"}
          </button>
        </div>
      </div>
      {error && <p role="alert">Could not load workspaces. Check your owner access and try again.</p>}
      {rows && shown && <>
        <div className="flex flex-wrap items-center gap-4 text-sm">
          <input type="search" aria-label="Find a workspace" placeholder="Find a workspace"
            className="rounded-lg border bg-transparent px-3 py-2" value={query}
            onChange={e => setQuery(e.target.value)} />
          <label className="flex items-center gap-2">
            <input type="checkbox" checked={attention} onChange={e => setAttention(e.target.checked)} />
            Review setup ({rows.filter(needsSetup).length})
          </label>
          <span aria-live="polite">{shown.length} of {rows.length} workspaces</span>
        </div>
        <div className="overflow-x-auto rounded-xl border">
          <table className="w-full whitespace-nowrap text-left text-sm">
            <thead className="bg-muted"><tr>
              {["Workspace", "Plan", "Team", "Verified numbers", "Reply mode", "Messages", "Last Meta event (IST)"].map(h =>
                <th key={h} scope="col" className="px-3 py-3 font-medium">{h}</th>)}
            </tr></thead>
            <tbody>{shown.map((r, i) => <tr key={i} className="border-t">
              <th scope="row" className="px-3 py-3 font-medium">{r.name}</th>
              <td className="px-3">{r.plan}</td><td className="px-3">{r.members}</td>
              <td className="px-3">{r.numbers ? r.verified + " of " + r.numbers : "No number"}</td>
              <td className="px-3">{r.replyMode}</td>
              <td className="px-3">{r.messages.toLocaleString("en-IN")}</td>
              <td className="px-3">{r.lastEvent ? india.format(new Date(r.lastEvent)) : "No event recorded"}</td>
            </tr>)}</tbody>
          </table>
          {!shown.length && <p className="p-4 text-sm">No matching workspaces.</p>}
        </div>
        <p className="text-xs text-muted-foreground">Review setup flags missing or unverified numbers, test mode and workspaces without events. Meta events include delivery receipts. Message totals include incoming and outgoing records.</p>
      </>}
    </section>
  );
}
