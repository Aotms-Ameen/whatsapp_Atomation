"use client";

import * as React from "react";

import { Button } from "@/components/ui/button";
import { useToast } from "@/components/ui/toast";
import { crmRequest } from "@/lib/crm/client";

import { Badge, CARD, INPUT, TRIAL_STATES, downloadCsv, errMsg, fmtDateTime } from "./shared";

/**
 * Free trial sign-ups: everyone who started the 72-hour trial, from the
 * website sign-up form or added by AOTMS, so sales can follow up.
 */
const SOURCES: Record<string, string> = { website: "Website sign-up", aotms: "Added by AOTMS" };

interface TrialRow {
  _id: string;
  signedUpAt?: string;
  name?: string;
  company?: string;
  email?: string;
  phone?: string;
  city?: string;
  interest?: string;
  source?: string;
  trialState?: string;
  startedAt?: string;
  endsAt?: string;
  lastActiveAt?: string;
}

interface TrialData {
  trials: TrialRow[];
  summary?: { total?: number; today?: number; running?: number; pending?: number; expired?: number; converted?: number };
}

const timeLeft = (t: TrialRow) => {
  if (t.trialState !== "running" || !t.endsAt) return "";
  const ms = new Date(t.endsAt).getTime() - Date.now();
  if (ms <= 0) return "";
  const h = Math.floor(ms / 3_600_000);
  return h >= 1 ? `${h} h left` : `${Math.max(1, Math.floor(ms / 60_000))} min left`;
};

const waLink = (phone?: string) => {
  const digits = String(phone ?? "").replace(/\D/g, "");
  if (!digits) return null;
  return `https://wa.me/${digits.length === 10 ? `91${digits}` : digits}`;
};

export function TrialSignups({ onCount, onOpen }: { onCount?: (n: number) => void; onOpen: (id: string) => void }) {
  const toast = useToast();
  const [data, setData] = React.useState<TrialData>({ trials: [] });
  const [loading, setLoading] = React.useState(true);
  const [q, setQ] = React.useState("");
  const [state, setState] = React.useState("");
  const [source, setSource] = React.useState("");

  const read = React.useCallback(
    () =>
      crmRequest<TrialData>("/dev/clients/trials").then(
        (r) => {
          setData({ trials: r.trials ?? [], summary: r.summary });
          onCount?.(r.summary?.total ?? r.trials?.length ?? 0);
          setLoading(false);
        },
        (e) => {
          toast.push({ title: errMsg(e, "Could not load trial sign-ups."), tone: "error" });
          setLoading(false);
        },
      ),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [onCount],
  );

  React.useEffect(() => {
    void read();
  }, [read]);

  const rows = React.useMemo(() => {
    const needle = q.trim().toLowerCase();
    return data.trials.filter(
      (t) =>
        (!state || t.trialState === state) &&
        (!source || t.source === source) &&
        (!needle || [t.name, t.company, t.email, t.phone, t.city].some((v) => String(v ?? "").toLowerCase().includes(needle))),
    );
  }, [data.trials, q, state, source]);

  const exportCsv = () =>
    downloadCsv("free-trial-signups.csv", [
      ["Signed up", "Name", "Company", "Email", "Phone", "Interested in", "Source", "Trial status", "Trial started", "Trial ends", "Last active"],
      ...rows.map((t) => [
        fmtDateTime(t.signedUpAt),
        t.name,
        t.company,
        t.email,
        t.phone,
        t.interest,
        SOURCES[t.source ?? ""],
        TRIAL_STATES[t.trialState ?? ""],
        t.startedAt ? fmtDateTime(t.startedAt) : "",
        t.endsAt ? fmtDateTime(t.endsAt) : "",
        t.lastActiveAt ? fmtDateTime(t.lastActiveAt) : "",
      ]),
    ]);

  const s = data.summary;
  const kpis: [string, React.ReactNode][] = [
    ["Trial sign-ups", s?.total ?? "—"],
    ["Signed up today", s?.today ?? "—"],
    ["Trial running", s?.running ?? "—"],
    ["Not signed in yet", s?.pending ?? "—"],
    ["Ended · became paid", s ? `${s.expired ?? 0} · ${s.converted ?? 0}` : "—"],
  ];

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
        {kpis.map(([label, value]) => (
          <div className={`${CARD} p-3`} key={label}>
            <div className="text-xs text-muted-foreground">{label}</div>
            <div className="mt-1 text-xl font-semibold tabular-nums">{value}</div>
          </div>
        ))}
      </div>

      <div className={CARD}>
        <div className="flex flex-wrap gap-2 border-b border-border p-3">
          <input aria-label="Search trial sign-ups" className={`${INPUT} min-w-56 flex-1`} onChange={(e) => setQ(e.target.value)} placeholder="Search name, company, phone or email" value={q} />
          <select aria-label="Trial status" className={`${INPUT} w-auto`} onChange={(e) => setState(e.target.value)} value={state}>
            <option value="">All trial statuses</option>
            {Object.entries(TRIAL_STATES).map(([id, n]) => (
              <option key={id} value={id}>
                {n}
              </option>
            ))}
          </select>
          <select aria-label="Source" className={`${INPUT} w-auto`} onChange={(e) => setSource(e.target.value)} value={source}>
            <option value="">All sources</option>
            {Object.entries(SOURCES).map(([id, n]) => (
              <option key={id} value={id}>
                {n}
              </option>
            ))}
          </select>
          <Button disabled={loading} onClick={() => { setLoading(true); void read(); }} size="sm" variant="outline">
            Refresh
          </Button>
          <Button disabled={!rows.length} onClick={exportCsv} size="sm" variant="outline">
            Export
          </Button>
        </div>

        {loading && !data.trials.length ? (
          <p className="p-8 text-center text-sm text-muted-foreground">Loading trial sign-ups…</p>
        ) : !rows.length ? (
          <div className="p-8 text-center">
            <h3 className="font-semibold">{data.trials.length ? "No sign-ups match these filters" : "No free trial sign-ups yet"}</h3>
            <p className="text-sm text-muted-foreground">People who start the free trial from the website, or trials you add, appear here.</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="text-left text-xs text-muted-foreground">
                <tr className="border-b border-border">
                  {["Signed up", "Person", "Contact", "Interested in", "Source", "Trial", "Last active", ""].map((h) => (
                    <th className="px-3 py-2 font-medium" key={h}>
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {rows.map((t) => (
                  <tr key={t._id}>
                    <td className="px-3 py-2 tabular-nums">{fmtDateTime(t.signedUpAt)}</td>
                    <td className="px-3 py-2">
                      <div className="font-medium">{t.name || "—"}</div>
                      <div className="text-xs text-muted-foreground">{[t.company, t.city].filter(Boolean).join(" · ")}</div>
                    </td>
                    <td className="px-3 py-2">
                      <div>{t.phone ? <a className="hover:underline" href={`tel:${t.phone}`}>{t.phone}</a> : "—"}</div>
                      <div className="text-xs text-muted-foreground">{t.email ? <a className="hover:underline" href={`mailto:${t.email}`}>{t.email}</a> : ""}</div>
                    </td>
                    <td className="px-3 py-2">{t.interest ? <Badge tone={t.interest.toLowerCase()}>{t.interest}</Badge> : <span className="text-muted-foreground">—</span>}</td>
                    <td className="px-3 py-2">{t.source ? <Badge tone={t.source}>{SOURCES[t.source] ?? t.source}</Badge> : "—"}</td>
                    <td className="px-3 py-2">
                      {t.trialState ? <Badge tone={t.trialState}>{TRIAL_STATES[t.trialState] ?? t.trialState}</Badge> : null}
                      <div className="text-xs text-muted-foreground">
                        {t.trialState === "running"
                          ? `Ends ${fmtDateTime(t.endsAt)} · ${timeLeft(t)}`
                          : t.trialState === "expired" && t.endsAt
                            ? `Ended ${fmtDateTime(t.endsAt)}`
                            : t.startedAt
                              ? `Started ${fmtDateTime(t.startedAt)}`
                              : ""}
                      </div>
                    </td>
                    <td className="px-3 py-2 tabular-nums">{t.lastActiveAt ? fmtDateTime(t.lastActiveAt) : <span className="text-muted-foreground">Never</span>}</td>
                    <td className="px-3 py-2">
                      <div className="flex justify-end gap-1.5">
                        {waLink(t.phone) ? (
                          <a className="inline-flex h-8 items-center rounded-md border border-border px-2.5 text-xs font-medium hover:bg-secondary" href={waLink(t.phone)!} rel="noopener noreferrer" target="_blank">
                            WhatsApp
                          </a>
                        ) : null}
                        <Button onClick={() => onOpen(t._id)} size="sm" variant="outline">
                          View
                        </Button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
