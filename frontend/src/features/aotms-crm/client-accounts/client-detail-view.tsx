"use client";

import * as React from "react";
import Link from "next/link";
import { ArrowLeft, Lock } from "lucide-react";

import { Button } from "@/components/ui/button";
import { useToast } from "@/components/ui/toast";
import { EmptyState } from "@/components/workspace/empty-state";
import { CrmSignInNeeded, crmRequest } from "@/lib/crm/client";
import { cn } from "@/lib/utils";

import { AssignAccessModal } from "./assign-access-modal";
import { CLIENTS_PATH } from "./client-accounts-view";
import {
  Badge,
  CARD,
  ERROR,
  FIELD,
  INPUT,
  InternalBadge,
  Modal,
  NOTE,
  PLAN_NAMES,
  PlanBadge,
  ROLE_NAMES,
  StatusBadge,
  describeLog,
  errMsg,
  fmtDate,
  fmtDateTime,
  inr,
  type ActivityLog,
  type Client,
  type Employee,
} from "./shared";

const TABS = ["Overview", "Employees", "Package & Billing", "Activity Log"] as const;
type Tab = (typeof TABS)[number];

interface DetailData {
  client: Client;
  employees: Employee[];
  logs: ActivityLog[];
  canEdit?: boolean;
  currentUserId?: string;
}

/** A yes/no question asked in the page's own dialog, never the browser's. */
interface Ask {
  title: string;
  text: string;
  confirm: string;
  danger?: boolean;
  run: () => Promise<void>;
}

function EditClientModal({ client, onClose, onSaved }: { client: Client; onClose: () => void; onSaved: () => void }) {
  const toast = useToast();
  const [f, setF] = React.useState({
    name: client.name || "",
    ownerName: client.ownerName || "",
    phone: client.phone || "",
    email: client.email || "",
    gstNo: client.gstNo || "",
    address: client.address || "",
    city: client.city || "",
    industry: client.industry || "",
    leadSources: (client.leadSources ?? []).join(", "),
  });
  const [error, setError] = React.useState("");

  async function save() {
    try {
      await crmRequest(`/dev/clients/${client._id}`, {
        method: "PATCH",
        body: { ...f, leadSources: f.leadSources.split(",").map((x) => x.trim()).filter(Boolean) },
      });
      toast.push({ title: "Client details saved", tone: "success" });
      onSaved();
    } catch (e) {
      setError(errMsg(e));
    }
  }

  const field = (k: keyof typeof f, label: string, extra: React.InputHTMLAttributes<HTMLInputElement> = {}) => (
    <label className={FIELD}>
      {label}
      <input className={INPUT} onChange={(e) => setF({ ...f, [k]: e.target.value })} value={f[k]} {...extra} />
    </label>
  );

  return (
    <Modal
      footer={
        <>
          <Button onClick={onClose} size="sm" variant="outline">
            Cancel
          </Button>
          <Button onClick={() => void save()} size="sm">
            Save
          </Button>
        </>
      }
      onClose={onClose}
      title="Edit client"
      wide
    >
      <div className="grid gap-3 sm:grid-cols-2">
        {field("name", "Company name *")}
        {field("ownerName", "Owner name")}
        {field("phone", "Phone", { inputMode: "tel" })}
        {field("email", "Email", { type: "email" })}
        {field("gstNo", "GST number")}
        {field("city", "City")}
        {field("industry", "Industry")}
        {field("leadSources", "Lead sources (comma separated)", { placeholder: "Meta, MagicBricks, JustDial" })}
      </div>
      {field("address", "Address")}
      {error ? (
        <div className={ERROR} role="alert">
          {error}
        </div>
      ) : null}
    </Modal>
  );
}

function EmployeeModal({
  client,
  employee,
  onClose,
  onSaved,
}: {
  client: Client;
  employee: Employee | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const toast = useToast();
  const editing = Boolean(employee);
  const [f, setF] = React.useState({
    name: employee?.name ?? "",
    email: employee?.email ?? "",
    phone: employee?.phone ?? "",
    clientRole: employee?.clientRole ?? "caller",
    password: "",
  });
  const [error, setError] = React.useState("");
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setF({ ...f, [k]: e.target.value });

  async function save() {
    try {
      if (employee) {
        const body: Record<string, string> = { name: f.name, phone: f.phone, clientRole: f.clientRole };
        if (f.password) body.password = f.password;
        await crmRequest(`/dev/clients/${client._id}/employees/${employee._id}`, { method: "PATCH", body });
        toast.push({ title: f.password ? "Saved and password reset" : "Employee saved", tone: "success" });
      } else {
        await crmRequest(`/dev/clients/${client._id}/employees`, { method: "POST", body: f });
        toast.push({ title: `${f.name} added to ${client.name}`, tone: "success" });
      }
      onSaved();
    } catch (e) {
      setError(errMsg(e));
    }
  }

  return (
    <Modal
      footer={
        <>
          <Button onClick={onClose} size="sm" variant="outline">
            Cancel
          </Button>
          <Button onClick={() => void save()} size="sm">
            {editing ? "Save" : "Add Employee"}
          </Button>
        </>
      }
      onClose={onClose}
      title={employee ? `Edit ${employee.name}` : "Add Employee"}
    >
      <div className="grid gap-3 sm:grid-cols-2">
        <label className={FIELD}>
          Name *
          <input autoFocus className={INPUT} onChange={set("name")} value={f.name} />
        </label>
        <label className={FIELD}>
          Email (login) *
          <input className={INPUT} disabled={editing} onChange={set("email")} type="email" value={f.email} />
        </label>
        <label className={FIELD}>
          Phone
          <input className={INPUT} inputMode="tel" onChange={set("phone")} value={f.phone} />
        </label>
        <label className={FIELD}>
          Role
          <select className={INPUT} onChange={set("clientRole")} value={f.clientRole}>
            {Object.entries(ROLE_NAMES).map(([id, n]) => (
              <option key={id} value={id}>
                {n}
              </option>
            ))}
          </select>
        </label>
        <label className={FIELD}>
          {editing ? "New password (leave empty to keep)" : "Password * (min 6)"}
          <input autoComplete="new-password" className={INPUT} onChange={set("password")} type="password" value={f.password} />
        </label>
      </div>
      {!editing ? (
        <p className="text-xs text-muted-foreground">
          Uses 1 of {client.subscription?.seats} seats ({client.seatsUsed} in use).
        </p>
      ) : null}
      {error ? (
        <div className={ERROR} role="alert">
          {error}
        </div>
      ) : null}
    </Modal>
  );
}

export function ClientDetailView({ clientId }: { clientId: string }) {
  const toast = useToast();
  const [data, setData] = React.useState<DetailData | null>(null);
  const [error, setError] = React.useState("");
  const [signIn, setSignIn] = React.useState(false);
  const [tab, setTab] = React.useState<Tab>("Overview");
  const [assign, setAssign] = React.useState<{ userId?: string } | null>(null);
  const [editing, setEditing] = React.useState(false);
  const [employeeModal, setEmployeeModal] = React.useState<Employee | "new" | null>(null);
  const [ask, setAsk] = React.useState<Ask | null>(null);
  const [asking, setAsking] = React.useState(false);

  const load = React.useCallback(
    () =>
      crmRequest<DetailData>(`/dev/clients/${clientId}`).then(
        (r) => setData({ ...r, employees: r.employees ?? [], logs: r.logs ?? [] }),
        (e) => {
          if (e instanceof CrmSignInNeeded) setSignIn(true);
          else setError(errMsg(e, "Could not load this client."));
        },
      ),
    [clientId],
  );

  React.useEffect(() => {
    void load();
  }, [load]);

  const back = (
    <Link className="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground" href={CLIENTS_PATH}>
      <ArrowLeft aria-hidden className="size-4" /> Client Accounts
    </Link>
  );

  if (signIn) {
    return (
      <EmptyState
        description="Client Accounts are read from the CRM. Sign out, then sign in with your CRM email and password."
        icon={Lock}
        title="Sign in with your CRM login"
      />
    );
  }
  if (error) {
    return (
      <div className="space-y-4">
        {back}
        <div className={cn(CARD, "p-8 text-center")}>
          <h3 className="font-semibold">{error}</h3>
        </div>
      </div>
    );
  }
  if (!data) return <p className="py-16 text-center text-sm text-muted-foreground">Loading…</p>;

  const { client, employees, logs } = data;
  const trial = client.trial;
  const internal = Boolean(client.isInternal);
  const canEdit = Boolean(data.canEdit) && !internal; // AOTMS staff are managed in the CRM's Users
  const canAssign = Boolean(data.canEdit);
  const sub = client.subscription ?? {};

  /** Runs a CRM change, says what happened, and reads the client again. */
  async function act(run: () => Promise<unknown>, done: string) {
    try {
      await run();
      toast.push({ title: done, tone: "success" });
      void load();
    } catch (e) {
      toast.push({ title: errMsg(e), tone: "error" });
    }
  }

  const clientAction = (action: "suspend" | "reactivate" | "renew") =>
    act(
      () => crmRequest(`/dev/clients/${client._id}/${action}`, { method: "POST" }),
      { suspend: "Client suspended", reactivate: "Client reactivated", renew: "Subscription renewed" }[action],
    );

  const confirm = (next: Ask) => setAsk(next);

  const askSuspend = () =>
    confirm({
      title: trial ? "Pause trial access?" : `Suspend ${client.name}?`,
      text: trial
        ? "Pause all trial access? The 72-hour clock will keep running."
        : `All users become read-only and lose WhatsApp and AI Calling.`,
      confirm: trial ? "Pause trial" : "Suspend",
      danger: true,
      run: () => clientAction("suspend"),
    });

  const askRenew = () =>
    confirm({
      title: "Mark paid & renew?",
      text: `Mark payment received and renew ${client.name} until the next ${sub.cycle === "quarterly" ? "quarter" : "month"}?`,
      confirm: "Mark paid & renew",
      run: () => clientAction("renew"),
    });

  const setActive = (emp: Employee, isActive: boolean) => {
    const run = () =>
      act(
        () => crmRequest(`/dev/clients/${client._id}/employees/${emp._id}`, { method: "PATCH", body: { isActive } }),
        isActive ? `${emp.name} activated` : `${emp.name} deactivated`,
      );
    if (isActive) return void run();
    confirm({
      title: `Deactivate ${emp.name}?`,
      text: internal
        ? `They are signed out and cannot log in to the CRM until you activate them again. Their leads and history stay.`
        : `They lose access and their seat is freed. Their leads stay with ${client.name}.`,
      confirm: "Deactivate",
      danger: true,
      run,
    });
  };

  const setTrialAccess = (emp: Employee, allow: boolean) => {
    const run = () =>
      act(
        () => crmRequest(`/dev/clients/staff/${emp._id}/trial-access`, { method: "POST", body: { allow } }),
        allow ? `${emp.name} can now add trial clients` : `${emp.name} can no longer add trial clients`,
      );
    if (!allow) return void run();
    confirm({
      title: `Let ${emp.name} add trial clients?`,
      text: "They can add a 3-day trial with one login and see trial clients only.",
      confirm: "Allow trials",
      run,
    });
  };

  const setClientAccess = (emp: Employee, allow: boolean) => {
    const run = () =>
      act(
        () => crmRequest(`/dev/clients/staff/${emp._id}/client-access`, { method: "POST", body: { allow } }),
        allow ? `${emp.name} now has full client access` : `${emp.name} no longer has client access`,
      );
    if (!allow) return void run();
    confirm({
      title: `Give ${emp.name} full Client Accounts?`,
      text: "They can add clients, edit them, assign plans, suspend and export, like you. They cannot change AOTMS's own staff or give this access to anyone else.",
      confirm: "Allow client access",
      run,
    });
  };

  const removeOverride = (emp: Employee) =>
    act(
      () => crmRequest(`/dev/clients/users/${emp._id}/override`, { method: "DELETE" }),
      `${emp.name} is back on ${PLAN_NAMES[client.plan]}`,
    );

  const markSetupFeePaid = () =>
    act(() => crmRequest(`/dev/clients/${client._id}`, { method: "PATCH", body: { setupFeePaid: true } }), "Setup fee marked paid");

  const isTrialPlan = !internal && (Boolean(trial) || client.status === "trial");

  return (
    <div className="space-y-4">
      {back}

      <div className={cn(CARD, "flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between")}>
        <div className="space-y-1.5">
          <h2 className="text-xl font-semibold">{client.name}</h2>
          <div className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
            <PlanBadge plan={client.plan} trial={isTrialPlan} />
            <StatusBadge status={client.status} />
            {internal ? <InternalBadge /> : null}
            <span className="tabular-nums">
              {client.seatsUsed} / {sub.seats} seats
            </span>
            <span>
              {internal
                ? "· not billed"
                : trial
                  ? trial.endsAt
                    ? `· Trial end ${fmtDateTime(trial.endsAt)}`
                    : "· Awaiting first login"
                  : `· renews ${fmtDate(sub.renewalDate)}`}
            </span>
          </div>
        </div>
        {canEdit ? (
          <div className="flex gap-2">
            {client.status === "suspended" ? (
              <Button onClick={() => void clientAction("reactivate")} size="sm" variant="outline">
                Reactivate
              </Button>
            ) : (
              <Button onClick={askSuspend} size="sm" variant="destructive">
                Suspend
              </Button>
            )}
            <Button onClick={() => setAssign({})} size="sm">
              Assign Access
            </Button>
          </div>
        ) : null}
      </div>

      {internal ? (
        <div className={NOTE}>
          This is AOTMS&apos;s own workspace, shown as an example of how a client looks. The employees are your staff accounts. Add, edit or
          deactivate them in the CRM&apos;s Users; their logins are not affected here. Everyone uses the CRM-wide {PLAN_NAMES[client.plan]} plan,
          and you can give one staff member a different plan with Assign Access.
        </div>
      ) : null}

      {trial ? (
        <div className={NOTE}>
          {trial.state === "expired"
            ? "Trial ended. All access is locked."
            : trial.state === "suspended"
              ? "Trial suspended. Reactivation keeps the original deadline."
              : trial.state === "pending"
                ? "The first successful web login starts 72 hours for the whole company."
                : `The trial started on ${fmtDateTime(trial.startedAt)}. All seats share one deadline.`}{" "}
          Only the booking owner can see trial demos. Product previews are read-only.{" "}
          {data.canEdit ? "Use Assign Access after payment." : "After payment, the Super Admin starts the paid plan."}
        </div>
      ) : null}

      {!trial && (client.status === "grace" || client.status === "expired") ? (
        <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">
          {client.status === "grace"
            ? `Renewal was due on ${fmtDate(sub.renewalDate)}. Grace period ends 7 days after that.`
            : "Subscription expired. Everyone is on Basic until it is renewed."}{" "}
          {canEdit ? (
            <button className="font-semibold underline" onClick={askRenew} type="button">
              Mark paid &amp; renew
            </button>
          ) : null}
        </div>
      ) : null}

      <div className="inline-flex flex-wrap rounded-lg bg-secondary p-1" role="tablist">
        {TABS.map((t) => (
          <button
            aria-selected={tab === t}
            className={cn("rounded-md px-3 py-1.5 text-sm font-medium", tab === t ? "bg-card shadow-sm" : "text-muted-foreground hover:text-foreground")}
            key={t}
            onClick={() => setTab(t)}
            role="tab"
            type="button"
          >
            {t}
            {t === "Employees" ? ` (${employees.length})` : ""}
          </button>
        ))}
      </div>

      {tab === "Overview" ? (
        <div className={cn(CARD, "p-4")}>
          <div className="mb-3 flex items-center justify-between">
            <h3 className="font-semibold">Company</h3>
            {canEdit ? (
              <Button onClick={() => setEditing(true)} size="sm" variant="outline">
                Edit
              </Button>
            ) : null}
          </div>
          <dl className="grid gap-x-6 gap-y-3 text-sm sm:grid-cols-2 lg:grid-cols-3">
            {(
              [
                ["Owner", client.ownerName],
                ["Phone", client.phone],
                ["Email", client.email],
                ["GST number", client.gstNo],
                ["City", client.city],
                ["Industry", client.industry],
                ["Lead sources", (client.leadSources ?? []).join(", ")],
                ["Address", client.address],
                ["Joined", fmtDate(client.createdAt)],
              ] as const
            ).map(([k, v]) => (
              <div key={k}>
                <dt className="text-xs text-muted-foreground">{k}</dt>
                <dd>{v || "—"}</dd>
              </div>
            ))}
          </dl>
        </div>
      ) : null}

      {tab === "Employees" ? (
        <div className={CARD}>
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border p-3">
            <span className="text-sm text-muted-foreground">
              Employees without their own plan get {internal ? "the CRM-wide plan" : "the client's plan"} ({PLAN_NAMES[client.plan]}).
            </span>
            {canEdit ? (
              <Button
                disabled={client.seatsUsed >= (sub.seats ?? 0)}
                onClick={() => setEmployeeModal("new")}
                size="sm"
                title={client.seatsUsed >= (sub.seats ?? 0) ? "All seats are in use" : undefined}
              >
                + Add Employee
              </Button>
            ) : null}
          </div>
          {!employees.length ? (
            <div className="p-8 text-center">
              <h3 className="font-semibold">No employees yet</h3>
              <p className="text-sm text-muted-foreground">Add the client&apos;s team so you can give them access.</p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="text-left text-xs text-muted-foreground">
                  <tr className="border-b border-border">
                    {["Name", "Phone", "Role", "Plan", "Last active", "Status", ""].map((h) => (
                      <th className="px-3 py-2 font-medium" key={h}>
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {employees.map((e) => (
                    <tr key={e._id}>
                      <td className="px-3 py-2">
                        <div className="font-medium">{e.name}</div>
                        <div className="text-xs text-muted-foreground">{e.email}</div>
                      </td>
                      <td className="px-3 py-2">{e.phone || "—"}</td>
                      <td className="px-3 py-2">
                        {internal ? e.designation || "—" : ROLE_NAMES[e.clientRole ?? ""] || "—"}
                        {internal && e.employeeId ? <div className="text-xs text-muted-foreground">{e.employeeId}</div> : null}
                        {internal && e.manageClients ? <div className="text-xs text-muted-foreground">Manages client accounts</div> : null}
                        {internal && e.canCreateTrials && !e.manageClients ? (
                          <div className="text-xs text-muted-foreground">Can add trial clients</div>
                        ) : null}
                      </td>
                      <td className="space-x-1 px-3 py-2">
                        {e.effectivePlan ? <PlanBadge plan={e.effectivePlan} /> : "Locked"}{" "}
                        <Badge tone={e.planSource ?? "inherited"}>{e.planSource === "override" ? "Own plan" : "Inherited"}</Badge>
                      </td>
                      <td className="px-3 py-2 tabular-nums">{fmtDate(e.lastActiveAt)}</td>
                      <td className="px-3 py-2">
                        <StatusBadge status={e.isActive ? "active" : "inactive"} />
                      </td>
                      <td className="px-3 py-2">
                        {canAssign && internal ? (
                          <div className="flex flex-wrap justify-end gap-1.5">
                            <Button onClick={() => setAssign({ userId: e._id })} size="sm">
                              Assign Access
                            </Button>
                            {e.planSource === "override" ? (
                              <Button onClick={() => void removeOverride(e)} size="sm" variant="outline">
                                Use CRM plan
                              </Button>
                            ) : null}
                            {!e.isAdmin && (e.isActive || e.manageClients) ? (
                              <Button onClick={() => setClientAccess(e, !e.manageClients)} size="sm" variant="outline">
                                {e.manageClients ? "Remove client access" : "Allow client access"}
                              </Button>
                            ) : null}
                            {!e.isAdmin && !e.manageClients && (e.isActive || e.canCreateTrials) ? (
                              <Button onClick={() => setTrialAccess(e, !e.canCreateTrials)} size="sm" variant="outline">
                                {e.canCreateTrials ? "Stop trials" : "Allow trials"}
                              </Button>
                            ) : null}
                            {String(e._id) !== String(data.currentUserId ?? "") ? (
                              e.isActive ? (
                                <Button onClick={() => setActive(e, false)} size="sm" variant="destructive">
                                  Deactivate
                                </Button>
                              ) : (
                                <Button onClick={() => setActive(e, true)} size="sm" variant="outline">
                                  Activate
                                </Button>
                              )
                            ) : null}
                          </div>
                        ) : null}
                        {canEdit ? (
                          <div className="flex flex-wrap justify-end gap-1.5">
                            {!trial ? (
                              <Button onClick={() => setAssign({ userId: e._id })} size="sm">
                                Assign Access
                              </Button>
                            ) : null}
                            {e.planSource === "override" ? (
                              <Button onClick={() => void removeOverride(e)} size="sm" variant="outline">
                                Use client plan
                              </Button>
                            ) : null}
                            <Button onClick={() => setEmployeeModal(e)} size="sm" variant="outline">
                              Edit
                            </Button>
                            {e.isActive ? (
                              <Button onClick={() => setActive(e, false)} size="sm" variant="destructive">
                                Deactivate
                              </Button>
                            ) : (
                              <Button onClick={() => setActive(e, true)} size="sm" variant="outline">
                                Reactivate
                              </Button>
                            )}
                          </div>
                        ) : null}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      ) : null}

      {tab === "Package & Billing" ? (
        <div className={cn(CARD, "space-y-3 p-4")}>
          <h3 className="font-semibold">Current package</h3>
          {sub.scheduledPlan ? (
            <div className={NOTE}>
              Changes to {PLAN_NAMES[sub.scheduledPlan]} on {fmtDate(sub.renewalDate)}.
            </div>
          ) : null}
          <dl className="grid gap-x-6 gap-y-3 text-sm sm:grid-cols-2 lg:grid-cols-3">
            {(
              [
                ["Plan", <PlanBadge key="p" plan={client.plan} trial={isTrialPlan} />],
                ["Billing cycle", trial ? "Free trial" : sub.cycle === "quarterly" ? "Quarterly" : "Monthly"],
                ["Price per user / month", trial ? "Free" : internal ? "Not billed (internal)" : `${inr(sub.pricePerUser)} + GST`],
                ["Seats", `${client.seatsUsed} used of ${sub.seats}`],
                ["Monthly revenue (ex GST)", inr(client.mrr)],
                ["Setup fee", trial || internal ? "—" : `${inr(sub.setupFee)} · ${sub.setupFeePaid ? "Paid" : "Not paid"}`],
                ["Start date", trial ? fmtDateTime(trial.startedAt) : fmtDate(sub.startDate)],
                trial ? ["Trial end", fmtDateTime(trial.endsAt)] : ["Renewal date", internal ? "—" : fmtDate(sub.renewalDate)],
                ["Accounts with their own plan", employees.filter((e) => e.planSource === "override").length],
              ] as [string, React.ReactNode][]
            ).map(([k, v]) => (
              <div key={k}>
                <dt className="text-xs text-muted-foreground">{k}</dt>
                <dd className="tabular-nums">{v}</dd>
              </div>
            ))}
          </dl>
          {canEdit ? (
            <div className="flex flex-wrap gap-2 pt-2">
              <Button onClick={() => setAssign({})} size="sm">
                Change package
              </Button>
              {!trial ? (
                <Button onClick={askRenew} size="sm" variant="outline">
                  Mark paid &amp; renew
                </Button>
              ) : null}
              {!trial && !sub.setupFeePaid ? (
                <Button onClick={() => void markSetupFeePaid()} size="sm" variant="outline">
                  Mark setup fee paid
                </Button>
              ) : null}
            </div>
          ) : null}
        </div>
      ) : null}

      {tab === "Activity Log" ? (
        <div className={cn(CARD, "p-4")}>
          <h3 className="mb-3 font-semibold">Activity Log</h3>
          {!logs.length ? (
            <p className="text-sm text-muted-foreground">No changes yet.</p>
          ) : (
            <ul className="space-y-3">
              {logs.map((l) => (
                <li className="flex gap-3 text-sm" key={l._id}>
                  <span aria-hidden className="mt-1.5 size-2 shrink-0 rounded-full bg-brand" />
                  <div>
                    <div>{describeLog(l)}</div>
                    <time className="text-xs text-muted-foreground" dateTime={l.createdAt}>
                      {fmtDateTime(l.createdAt)}
                    </time>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      ) : null}

      {assign ? (
        <AssignAccessModal client={client} employees={employees} initialUserId={assign.userId} onClose={() => setAssign(null)} onDone={() => void load()} />
      ) : null}
      {editing ? (
        <EditClientModal
          client={client}
          onClose={() => setEditing(false)}
          onSaved={() => {
            setEditing(false);
            void load();
          }}
        />
      ) : null}
      {employeeModal ? (
        <EmployeeModal
          client={client}
          employee={employeeModal === "new" ? null : employeeModal}
          onClose={() => setEmployeeModal(null)}
          onSaved={() => {
            setEmployeeModal(null);
            void load();
          }}
        />
      ) : null}
      {ask ? (
        <Modal
          footer={
            <>
              <Button disabled={asking} onClick={() => setAsk(null)} size="sm" variant="outline">
                Cancel
              </Button>
              <Button
                disabled={asking}
                onClick={async () => {
                  setAsking(true);
                  await ask.run();
                  setAsking(false);
                  setAsk(null);
                }}
                size="sm"
                variant={ask.danger ? "destructive" : "default"}
              >
                {ask.confirm}
              </Button>
            </>
          }
          onClose={() => setAsk(null)}
          title={ask.title}
        >
          <p className="text-sm">{ask.text}</p>
        </Modal>
      ) : null}
    </div>
  );
}
