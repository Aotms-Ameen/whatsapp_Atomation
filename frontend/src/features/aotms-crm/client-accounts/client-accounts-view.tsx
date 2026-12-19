"use client";

import * as React from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Lock } from "lucide-react";

import { Button } from "@/components/ui/button";
import { useToast } from "@/components/ui/toast";
import { EmptyState } from "@/components/workspace/empty-state";
import { CrmRequestError, CrmSignInNeeded, crmRequest } from "@/lib/crm/client";
import { cn } from "@/lib/utils";

import { AssignAccessModal } from "./assign-access-modal";
import {
  CARD,
  ERROR,
  FIELD,
  INPUT,
  InternalBadge,
  Modal,
  NOTE,
  PLAN_GROUPS,
  PLAN_NAMES,
  PlanBadge,
  STATUS_NAMES,
  StatusBadge,
  downloadCsv,
  errMsg,
  fmtDate,
  fmtDateTime,
  inr,
  type Client,
  type Employee,
} from "./shared";
import { TrialSignups } from "./trial-signups";

export const CLIENTS_PATH = "/workspace/aotms/clients";

interface ListData {
  clients: Client[];
  summary?: {
    total?: number;
    active?: number;
    seatsUsed?: number;
    seatsBought?: number;
    mrr?: number;
    renewalsDue?: number;
    byPlan?: Record<string, number>;
    cities?: string[];
  };
  canEdit?: boolean;
  canCreate?: boolean;
  isSuperAdmin?: boolean;
}

const deadline = (c: Client) =>
  c.trial ? (c.trial.endsAt ? fmtDateTime(c.trial.endsAt) : "Awaiting first login") : fmtDate(c.subscription?.renewalDate);

const EMPTY_CLIENT = {
  name: "",
  ownerName: "",
  phone: "",
  email: "",
  city: "",
  industry: "",
  gstNo: "",
  plan: "messaging",
  cycle: "quarterly",
  seats: 1,
  trial: true,
  admin: { name: "", email: "", phone: "", password: "" },
};

/** trialOnly: the person may add trials (one seat, with a login) but not paid clients. */
function AddClientModal({ onClose, onCreated, trialOnly }: { onClose: () => void; onCreated: (c: Client) => void; trialOnly: boolean }) {
  const toast = useToast();
  const [f, setF] = React.useState(EMPTY_CLIENT);
  const [saving, setSaving] = React.useState(false);
  const [error, setError] = React.useState("");

  const set = (k: keyof typeof EMPTY_CLIENT) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) =>
    setF({ ...f, [k]: e.target.value });
  const setAdmin = (k: keyof typeof EMPTY_CLIENT.admin) => (e: React.ChangeEvent<HTMLInputElement>) =>
    setF({ ...f, admin: { ...f.admin, [k]: e.target.value } });
  // The server also limits new trials to one seat.
  const setTrial = (checked: boolean) => setF({ ...f, trial: checked, ...(checked ? { seats: 1 } : {}) });

  async function save() {
    if (!f.name.trim()) return setError("Client name is required.");
    if (trialOnly && !f.admin.email.trim()) return setError("Add the first Client Admin, so the client can sign in.");
    setSaving(true);
    setError("");
    try {
      const body = { ...f, plan: f.trial ? "basic" : f.plan, seats: Number(f.seats), admin: f.admin.email ? f.admin : undefined };
      const r = await crmRequest<{ client: Client }>("/dev/clients", { method: "POST", body });
      toast.push({ title: `${r.client.name} added`, tone: "success" });
      onCreated(r.client);
    } catch (e) {
      setError(errMsg(e));
      setSaving(false);
    }
  }

  const text = (k: keyof typeof EMPTY_CLIENT, label: string, extra: React.InputHTMLAttributes<HTMLInputElement> = {}) => (
    <label className={FIELD}>
      {label}
      <input className={INPUT} onChange={set(k)} value={String(f[k])} {...extra} />
    </label>
  );

  return (
    <Modal
      footer={
        <>
          <Button onClick={onClose} size="sm" variant="outline">
            Cancel
          </Button>
          <Button disabled={saving} onClick={() => void save()} size="sm">
            {saving ? "Adding…" : "Add Client"}
          </Button>
        </>
      }
      onClose={onClose}
      title="Add Client"
      wide
    >
      <div className="grid gap-3 sm:grid-cols-2">
        {text("name", "Company name *", { autoFocus: true })}
        {text("ownerName", "Owner name")}
        {text("phone", "Phone", { inputMode: "tel" })}
        {text("email", "Email", { type: "email" })}
        {text("city", "City", { placeholder: "Vijayawada" })}
        {text("industry", "Industry", { placeholder: "Real estate, insurance…" })}
        <label className={FIELD}>
          Package
          <select className={INPUT} disabled={f.trial} onChange={set("plan")} value={f.trial ? "starter" : f.plan}>
            {f.trial ? <option value="starter">Free · 72-hour trial</option> : null}
            {["messaging", "voice"].map((id) => (
              <option key={id} value={id}>
                {PLAN_NAMES[id]}
              </option>
            ))}
          </select>
        </label>
        <label className={FIELD}>
          Seats
          <input className={INPUT} disabled={f.trial || trialOnly} min={1} onChange={set("seats")} type="number" value={f.trial ? 1 : f.seats} />
        </label>
        <label className={FIELD}>
          Billing cycle
          <select className={INPUT} disabled={f.trial} onChange={set("cycle")} value={f.cycle}>
            <option value="monthly">Monthly</option>
            <option value="quarterly">Quarterly</option>
          </select>
        </label>
        <label className="flex items-center gap-2 pt-5 text-sm">
          <input checked={f.trial} disabled={trialOnly} onChange={(e) => setTrial(e.target.checked)} type="checkbox" />
          Free trial · 72 hours
        </label>
      </div>
      {f.trial ? (
        <div className={NOTE}>
          One seat for 72 hours from first web login. Customers can book private demos, preview WhatsApp and AI Calling and sign in on a
          phone browser. Access ends automatically.{" "}
          {trialOnly ? "Add the client admin below to give them a login." : "Add a client admin here or an employee later to provide a login."}
        </div>
      ) : null}
      <h3 className="text-sm font-semibold">First Client Admin {trialOnly ? "*" : "(optional)"}</h3>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className={FIELD}>
          Name
          <input className={INPUT} onChange={setAdmin("name")} value={f.admin.name} />
        </label>
        <label className={FIELD}>
          Email (login)
          <input className={INPUT} onChange={setAdmin("email")} type="email" value={f.admin.email} />
        </label>
        <label className={FIELD}>
          Phone
          <input className={INPUT} onChange={setAdmin("phone")} value={f.admin.phone} />
        </label>
        <label className={FIELD}>
          Password (min 6)
          <input autoComplete="new-password" className={INPUT} onChange={setAdmin("password")} type="password" value={f.admin.password} />
        </label>
      </div>
      {error ? (
        <div className={ERROR} role="alert">
          {error}
        </div>
      ) : null}
    </Modal>
  );
}

/** The list has no employees loaded; fetch them so "Specific account" works from the row too. */
function AssignAccessLoader({ client, onClose, onDone }: { client: Client; onClose: () => void; onDone: () => void }) {
  const toast = useToast();
  const [detail, setDetail] = React.useState<{ client: Client; employees: Employee[] } | null>(null);
  React.useEffect(() => {
    crmRequest<{ client: Client; employees: Employee[] }>(`/dev/clients/${client._id}`).then(setDetail, (e) => {
      toast.push({ title: errMsg(e), tone: "error" });
      onClose();
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [client._id]);
  if (!detail) return null;
  return <AssignAccessModal client={detail.client} employees={detail.employees} onClose={onClose} onDone={onDone} />;
}

export function ClientAccountsView() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const toast = useToast();

  const [data, setData] = React.useState<ListData>({ clients: [] });
  const [loading, setLoading] = React.useState(true);
  const [blocked, setBlocked] = React.useState<"sign-in" | "forbidden" | null>(null);
  const [filters, setFilters] = React.useState({ q: "", plan: "", status: "", cycle: "", city: "" });
  const [adding, setAdding] = React.useState(false);
  const [assignFor, setAssignFor] = React.useState<Client | null>(null);
  const [suspendFor, setSuspendFor] = React.useState<Client | null>(null);
  const [tab, setTab] = React.useState<"clients" | "trials">(searchParams.get("tab") === "trials" ? "trials" : "clients");
  const [trialCount, setTrialCount] = React.useState<number | null>(null);

  const fail = React.useCallback(
    (e: unknown) => {
      if (e instanceof CrmSignInNeeded) setBlocked("sign-in");
      else if (e instanceof CrmRequestError && e.status === 403) setBlocked("forbidden");
      else toast.push({ title: errMsg(e, "Could not load clients."), tone: "error" });
      setLoading(false);
    },
    [toast],
  );

  const load = React.useCallback(
    (f: typeof filters) =>
      crmRequest<ListData>("/dev/clients", { params: f }).then((r) => {
        setData({ ...r, clients: r.clients ?? [] });
        setLoading(false);
      }, fail),
    [fail],
  );

  // Search waits for a pause in typing; every other filter reads at once.
  React.useEffect(() => {
    const timer = window.setTimeout(() => void load(filters), filters.q ? 300 : 0);
    return () => window.clearTimeout(timer);
  }, [load, filters]);

  React.useEffect(() => {
    crmRequest<{ trials?: unknown[]; summary?: { total?: number } }>("/dev/clients/trials").then(
      (r) => setTrialCount(r.summary?.total ?? r.trials?.length ?? 0),
      () => {},
    );
  }, []);

  function showTab(next: "clients" | "trials") {
    setTab(next);
    router.replace(next === "trials" ? `${CLIENTS_PATH}?tab=trials` : CLIENTS_PATH, { scroll: false });
  }

  const reload = () => {
    setLoading(true);
    void load(filters);
  };

  async function setupInternal() {
    try {
      const r = await crmRequest<{ client: Client }>("/dev/clients/internal", { method: "POST" });
      toast.push({ title: "AOTMS added as an example client", tone: "success" });
      router.push(`${CLIENTS_PATH}/${r.client._id}`);
    } catch (e) {
      toast.push({ title: errMsg(e), tone: "error" });
    }
  }

  async function suspend(c: Client) {
    try {
      await crmRequest(`/dev/clients/${c._id}/suspend`, { method: "POST" });
      toast.push({ title: `${c.name} suspended`, tone: "success" });
      setSuspendFor(null);
      reload();
    } catch (e) {
      toast.push({ title: errMsg(e), tone: "error" });
    }
  }

  function exportCsv() {
    downloadCsv("client-accounts.csv", [
      ["Client", "Owner", "Phone", "Email", "City", "Plan", "Seats used", "Seats bought", "Cycle", "Renewal / trial end", "Status", "MRR (₹)"],
      ...data.clients.map((c) => [
        c.name,
        c.ownerName,
        c.phone,
        c.email,
        c.city,
        c.planGroup === "free" ? "Free trial" : PLAN_NAMES[c.plan],
        c.seatsUsed,
        c.subscription?.seats,
        c.subscription?.cycle,
        deadline(c),
        STATUS_NAMES[c.status],
        c.mrr,
      ]),
    ]);
  }

  if (blocked === "sign-in") {
    return (
      <EmptyState
        description="Client Accounts are read from the CRM. Sign out, then sign in with your CRM email and password."
        icon={Lock}
        title="Sign in with your CRM login"
      />
    );
  }
  if (blocked === "forbidden") {
    return (
      <EmptyState
        description="Client Accounts are open only to people given client access in the CRM. Ask your admin if you need it."
        icon={Lock}
        title="You don't have access to Client Accounts"
      />
    );
  }

  const s = data.summary;
  const filtered = Object.values(filters).some(Boolean);
  const hasInternal = data.clients.some((c) => c.isInternal);
  const setFilter = (k: keyof typeof filters) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) =>
    setFilters({ ...filters, [k]: e.target.value });

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div aria-label="Client Accounts views" className="inline-flex rounded-lg bg-secondary p-1" role="tablist">
          {(
            [
              ["clients", "All clients", s?.total],
              ["trials", "Free trial sign-ups", trialCount],
            ] as const
          ).map(([id, label, count]) => (
            <button
              aria-selected={tab === id}
              className={cn(
                "inline-flex items-center gap-2 rounded-md px-3 py-1.5 text-sm font-medium",
                tab === id ? "bg-card shadow-sm" : "text-muted-foreground hover:text-foreground",
              )}
              key={id}
              onClick={() => showTab(id)}
              role="tab"
              type="button"
            >
              {label}
              {count != null ? <b className="text-xs tabular-nums">{count}</b> : null}
            </button>
          ))}
        </div>
        <div className="flex flex-wrap gap-2">
          {data.isSuperAdmin && !loading && !hasInternal && !filtered ? (
            <Button onClick={() => void setupInternal()} size="sm" variant="outline">
              Show AOTMS as example
            </Button>
          ) : null}
          <Button disabled={!data.clients.length} onClick={exportCsv} size="sm" variant="outline">
            Export
          </Button>
          {data.canCreate ? (
            <Button onClick={() => setAdding(true)} size="sm">
              + Add Client
            </Button>
          ) : null}
        </div>
      </div>

      {tab === "trials" ? (
        <TrialSignups onCount={setTrialCount} onOpen={(id) => router.push(`${CLIENTS_PATH}/${id}`)} />
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
            {(
              [
                ["Total clients", s?.total ?? "—", false],
                ["Active", s?.active ?? "—", false],
                ["Seats used / bought", s ? `${s.seatsUsed ?? 0} / ${s.seatsBought ?? 0}` : "—", false],
                ["Monthly revenue (ex GST)", s ? inr(s.mrr) : "—", false],
                ["Renewals due in 7 days", s?.renewalsDue ?? "—", Boolean(s?.renewalsDue)],
              ] as const
            ).map(([label, value, alert]) => (
              <div className={cn(CARD, "p-3", alert && "border-amber-300 bg-amber-50")} key={label}>
                <div className="text-xs text-muted-foreground">{label}</div>
                <div className="mt-1 text-xl font-semibold tabular-nums">{value}</div>
              </div>
            ))}
          </div>

          {s?.byPlan ? (
            <div aria-label="Clients by plan" className="flex flex-wrap gap-2">
              {Object.entries(PLAN_GROUPS).map(([id, name]) => (
                <button
                  aria-pressed={filters.plan === id}
                  className={cn(
                    "inline-flex items-center gap-2 rounded-full border px-3 py-1 text-sm",
                    filters.plan === id ? "border-brand bg-brand-soft/50" : "border-border bg-card hover:bg-secondary",
                  )}
                  key={id}
                  onClick={() => setFilters({ ...filters, plan: filters.plan === id ? "" : id })}
                  type="button"
                >
                  <PlanBadge plan={{ free: "basic", standard: "messaging", premium: "voice", custom: "standard" }[id]} />
                  <b className="tabular-nums">{s.byPlan?.[id] ?? 0}</b>
                  <span className="sr-only">{name}</span>
                </button>
              ))}
            </div>
          ) : null}

          <div className={CARD}>
            <div className="flex flex-wrap gap-2 border-b border-border p-3">
              <input aria-label="Search clients" className={`${INPUT} min-w-56 flex-1`} onChange={setFilter("q")} placeholder="Search client, owner, phone or email" value={filters.q} />
              <select aria-label="Plan" className={`${INPUT} w-auto`} onChange={setFilter("plan")} value={filters.plan}>
                <option value="">All plans</option>
                {Object.entries(PLAN_GROUPS).map(([id, n]) => (
                  <option key={id} value={id}>
                    {n}
                  </option>
                ))}
              </select>
              <select aria-label="Status" className={`${INPUT} w-auto`} onChange={setFilter("status")} value={filters.status}>
                <option value="">All statuses</option>
                {["trial", "active", "grace", "expired", "suspended"].map((id) => (
                  <option key={id} value={id}>
                    {STATUS_NAMES[id]}
                  </option>
                ))}
              </select>
              <select aria-label="Billing cycle" className={`${INPUT} w-auto`} onChange={setFilter("cycle")} value={filters.cycle}>
                <option value="">Any cycle</option>
                <option value="monthly">Monthly</option>
                <option value="quarterly">Quarterly</option>
              </select>
              <select aria-label="City" className={`${INPUT} w-auto`} onChange={setFilter("city")} value={filters.city}>
                <option value="">All cities</option>
                {(s?.cities ?? []).map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>

            {loading && !data.clients.length ? (
              <p className="p-8 text-center text-sm text-muted-foreground">Loading clients…</p>
            ) : !data.clients.length ? (
              <div className="space-y-2 p-8 text-center">
                <h3 className="font-semibold">{filtered ? "No clients match these filters" : "No clients yet"}</h3>
                <p className="text-sm text-muted-foreground">Add a client business to give its team a CRM package.</p>
                {data.canCreate && !filtered ? (
                  <Button onClick={() => setAdding(true)} size="sm">
                    + Add Client
                  </Button>
                ) : null}
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead className="text-left text-xs text-muted-foreground">
                    <tr className="border-b border-border">
                      {["Client", "Owner", "Plan", "Seats", "Cycle", "Renewal / trial end", "Status", ""].map((h) => (
                        <th className="px-3 py-2 font-medium" key={h}>
                          {h}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {data.clients.map((c) => (
                      <tr key={c._id}>
                        <td className="px-3 py-2">
                          <button className="font-medium text-brand hover:underline" onClick={() => router.push(`${CLIENTS_PATH}/${c._id}`)} type="button">
                            {c.name}
                          </button>
                          <div className="text-xs text-muted-foreground">{[c.city, c.industry].filter(Boolean).join(" · ") || "—"}</div>
                          {c.isInternal ? (
                            <div className="mt-1">
                              <InternalBadge />
                            </div>
                          ) : null}
                        </td>
                        <td className="px-3 py-2">
                          <div className="font-medium">{c.ownerName || "—"}</div>
                          <div className="text-xs text-muted-foreground">{c.phone}</div>
                        </td>
                        <td className="px-3 py-2">
                          <PlanBadge plan={c.plan} trial={!c.isInternal && c.planGroup === "free"} />
                          {c.subscription?.scheduledPlan ? (
                            <div className="text-xs text-muted-foreground">→ {PLAN_NAMES[c.subscription.scheduledPlan]} at renewal</div>
                          ) : null}
                        </td>
                        <td className="px-3 py-2 tabular-nums">
                          {c.seatsUsed} / {c.subscription?.seats}
                        </td>
                        <td className="px-3 py-2 capitalize">{c.subscription?.cycle}</td>
                        <td className="px-3 py-2 tabular-nums">{c.isInternal ? "Not billed" : deadline(c)}</td>
                        <td className="px-3 py-2">
                          <StatusBadge status={c.status} />
                        </td>
                        <td className="px-3 py-2">
                          <div className="flex justify-end gap-1.5">
                            <Button onClick={() => router.push(`${CLIENTS_PATH}/${c._id}`)} size="sm" variant="outline">
                              View
                            </Button>
                            {data.canEdit && !c.isInternal ? (
                              <Button onClick={() => setAssignFor(c)} size="sm">
                                Assign Access
                              </Button>
                            ) : null}
                            {data.canEdit && !c.isInternal && c.status !== "suspended" ? (
                              <Button onClick={() => setSuspendFor(c)} size="sm" variant="destructive">
                                Suspend
                              </Button>
                            ) : null}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </>
      )}

      {adding ? (
        <AddClientModal
          onClose={() => setAdding(false)}
          onCreated={(c) => {
            setAdding(false);
            router.push(`${CLIENTS_PATH}/${c._id}`);
          }}
          trialOnly={!data.canEdit}
        />
      ) : null}
      {assignFor ? <AssignAccessLoader client={assignFor} onClose={() => setAssignFor(null)} onDone={reload} /> : null}
      {suspendFor ? (
        <Modal
          footer={
            <>
              <Button onClick={() => setSuspendFor(null)} size="sm" variant="outline">
                Cancel
              </Button>
              <Button onClick={() => void suspend(suspendFor)} size="sm" variant="destructive">
                {suspendFor.trial ? "Pause trial" : "Suspend"}
              </Button>
            </>
          }
          onClose={() => setSuspendFor(null)}
          title={suspendFor.trial ? "Pause trial access?" : `Suspend ${suspendFor.name}?`}
        >
          <p className="text-sm">
            {suspendFor.trial
              ? "Pause all trial access? The 72-hour clock will keep running."
              : `All ${suspendFor.seatsUsed} users will become read-only and lose WhatsApp and AI Calling.`}
          </p>
        </Modal>
      ) : null}
    </div>
  );
}
