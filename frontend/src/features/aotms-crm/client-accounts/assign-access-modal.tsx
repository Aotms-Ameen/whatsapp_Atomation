"use client";

import * as React from "react";

import { Button } from "@/components/ui/button";
import { useToast } from "@/components/ui/toast";
import { crmRequest } from "@/lib/crm/client";
import { cn } from "@/lib/utils";

import {
  ERROR,
  FIELD,
  INPUT,
  Modal,
  NOTE,
  PLAN_NAMES,
  PlanBadge,
  errMsg,
  inr,
  type Client,
  type Employee,
} from "./shared";

const PLAN_ORDER = ["messaging", "voice", "standard", "premium", "basic"];
const RANK: Record<string, number> = { basic: 1, messaging: 2, standard: 2, voice: 3, premium: 3 };

interface Package {
  id: string;
  name: string;
  monthly?: number;
  quarterly?: number;
  features?: string[];
}

interface Quote {
  perUser: number;
  months: number;
  subscription: number;
  setup: number;
  gst: number;
  total: number;
}

/**
 * Assign Access, as in the CRM: scope (whole client or one account) →
 * package → review. Prices and the bill come from the CRM's own quote.
 */
export function AssignAccessModal({
  client,
  employees = [],
  initialUserId,
  onClose,
  onDone,
}: {
  client: Client;
  employees?: Employee[];
  initialUserId?: string;
  onClose: () => void;
  onDone?: () => void;
}) {
  const toast = useToast();
  const sub = client.subscription ?? {};
  const [step, setStep] = React.useState(1);
  const [scope, setScope] = React.useState<"client" | "user">(initialUserId || client.isInternal ? "user" : "client");
  const [userId, setUserId] = React.useState(initialUserId ?? "");
  const [packages, setPackages] = React.useState<Package[]>([]);
  const [plan, setPlan] = React.useState(client.starterTrial ? "messaging" : client.plan || "basic");
  const [cycle, setCycle] = React.useState(sub.cycle ?? "monthly");
  const [seats, setSeats] = React.useState(sub.seats ?? 1);
  const [setupFeePaid, setSetupFeePaid] = React.useState(Boolean(sub.setupFeePaid));
  const [quote, setQuote] = React.useState<Quote | null>(null);
  const [saving, setSaving] = React.useState(false);
  const [error, setError] = React.useState("");

  const activeEmployees = employees.filter((e) => e.isActive);
  const selectedUser = employees.find((e) => e._id === userId);
  const currentPlan = scope === "user" ? (selectedUser?.effectivePlan ?? client.plan) : client.plan;
  const isTrialOrLapsed = Boolean(client.trial) || client.status === "trial" || client.status === "expired";
  const isDowngrade = (RANK[plan] ?? 0) < (RANK[currentPlan] ?? 0);

  React.useEffect(() => {
    crmRequest<{ packages: Package[] }>("/dev/clients/packages")
      .then((r) => setPackages(r.packages ?? []))
      .catch(() => {});
  }, []);

  React.useEffect(() => {
    if (step !== 3 || scope !== "client") return;
    let active = true;
    crmRequest<Quote>("/dev/clients/access/quote", {
      method: "POST",
      body: { plan, cycle, seats, includeSetupFee: !setupFeePaid },
    }).then(
      (r) => active && setQuote(r),
      () => active && setQuote(null),
    );
    return () => {
      active = false;
    };
  }, [step, scope, plan, cycle, seats, setupFeePaid]);

  function chooseScope(next: "client" | "user") {
    setScope(next);
    if (next === "client") setPlan(client.plan);
    else if (selectedUser?.effectivePlan) setPlan(selectedUser.effectivePlan);
  }

  function chooseUser(id: string) {
    setUserId(id);
    const person = employees.find((e) => e._id === id);
    if (person?.effectivePlan) setPlan(person.effectivePlan);
  }

  const pkg = packages.find((p) => p.id === plan);
  const canNext = step === 1 ? scope === "client" || Boolean(userId) : step === 2 ? Boolean(plan) && seats >= 1 : true;

  const impact = (() => {
    const planName = PLAN_NAMES[plan] ?? plan;
    if (scope === "user") {
      if (!selectedUser) return "";
      if (plan === client.plan) {
        return `${selectedUser.name} goes back to ${client.isInternal ? "the CRM-wide plan" : "the client's plan"} (${PLAN_NAMES[client.plan]}).`;
      }
      return `${selectedUser.name} moves from ${PLAN_NAMES[selectedUser.effectivePlan ?? ""] ?? "their plan"} to ${planName} right away. Everyone else at ${client.name} stays on ${PLAN_NAMES[client.plan]}.`;
    }
    if (client.trial) {
      return `This ends trial access for all seats and starts paid ${planName} billing now. Confirm payment and prepare the separate paid workspace first. Trial records stay separate.`;
    }
    if (isTrialOrLapsed) {
      return `${client.name} starts a paid ${planName} package now. All ${activeEmployees.length} active employees without their own plan get ${planName}.`;
    }
    if (isDowngrade) {
      return `${client.name} stays on ${PLAN_NAMES[currentPlan]} until the renewal date, then changes to ${planName}.`;
    }
    if (plan === currentPlan) return `Package stays ${planName}. Seats and billing cycle are updated.`;
    return `${client.name} upgrades to ${planName} now. All ${activeEmployees.length} active employees without their own plan get it immediately.`;
  })();

  async function submit() {
    setSaving(true);
    setError("");
    try {
      const body =
        scope === "user"
          ? { scope, targetId: userId, plan }
          : { scope, targetId: client._id, plan, cycle, seats: Number(seats), setupFeePaid };
      const r = await crmRequest<{ note?: string }>("/dev/clients/access/assign", { method: "POST", body });
      toast.push({
        title: scope === "user" ? `${selectedUser?.name} is now on ${PLAN_NAMES[plan]}` : (r.note ?? `${client.name} updated`),
        tone: "success",
      });
      onDone?.();
      onClose();
    } catch (e) {
      setError(errMsg(e));
    } finally {
      setSaving(false);
    }
  }

  const visiblePackages = (packages.length
    ? packages
    : Object.keys(PLAN_NAMES).map((id) => ({ id, name: PLAN_NAMES[id], features: [] as string[] })) as Package[]
  )
    // Paid choices: Standard, Premium, then the two Custom bundles. Free is the
    // trial, so it is offered only to someone already on it.
    .filter((p) => (client.starterTrial ? ["messaging", "voice"].includes(p.id) : p.id !== "basic" || currentPlan === "basic"))
    .sort((a, b) => PLAN_ORDER.indexOf(a.id) - PLAN_ORDER.indexOf(b.id));

  return (
    <Modal
      footer={
        <>
          <Button onClick={step === 1 ? onClose : () => setStep(step - 1)} size="sm" variant="outline">
            {step === 1 ? "Cancel" : "Back"}
          </Button>
          {step < 3 ? (
            <Button disabled={!canNext} onClick={() => setStep(step + 1)} size="sm">
              Next
            </Button>
          ) : (
            <Button disabled={saving} onClick={() => void submit()} size="sm">
              {saving ? "Saving…" : "Confirm"}
            </Button>
          )}
        </>
      }
      onClose={onClose}
      title="Assign Access"
      wide
    >
      <p className="text-xs text-muted-foreground">
        {["Scope", "Package", "Review"].map((label, i) => (
          <span key={label}>
            {i + 1 === step ? <b className="text-foreground">{i + 1}. {label}</b> : `${i + 1}. ${label}`}
            {i < 2 ? " › " : ""}
          </span>
        ))}
      </p>

      {step === 1 ? (
        <>
          <div aria-label="Who gets this plan" className="grid gap-2 sm:grid-cols-2" role="radiogroup">
            <label className={cn("flex cursor-pointer gap-3 rounded-lg border p-3 text-sm", scope === "client" ? "border-brand bg-brand-soft/40" : "border-border")}>
              <input checked={scope === "client"} disabled={client.isInternal} name="scope" onChange={() => chooseScope("client")} type="radio" />
              <span>
                <b>Whole client</b>
                <span className="block text-xs text-muted-foreground">
                  {client.isInternal ? "AOTMS staff use the CRM-wide plan." : `Every employee of ${client.name} gets the plan.`}
                </span>
              </span>
            </label>
            <label className={cn("flex cursor-pointer gap-3 rounded-lg border p-3 text-sm", scope === "user" ? "border-brand bg-brand-soft/40" : "border-border")}>
              <input checked={scope === "user"} disabled={Boolean(client.trial) || !employees.length} name="scope" onChange={() => chooseScope("user")} type="radio" />
              <span>
                <b>Specific account</b>
                <span className="block text-xs text-muted-foreground">
                  {client.trial
                    ? "Choose a paid package for the whole company first."
                    : employees.length
                      ? "Only one employee gets a different plan."
                      : "Add an employee first."}
                </span>
              </span>
            </label>
          </div>
          {scope === "user" ? (
            <label className={FIELD}>
              Employee
              <select className={INPUT} onChange={(e) => chooseUser(e.target.value)} value={userId}>
                <option value="">Choose an employee…</option>
                {employees.map((e) => (
                  <option key={e._id} value={e._id}>
                    {e.name} · {e.email} · {PLAN_NAMES[e.effectivePlan ?? ""] ?? "—"}
                    {e.planSource === "override" ? " (own plan)" : ""}
                  </option>
                ))}
              </select>
            </label>
          ) : null}
        </>
      ) : null}

      {step === 2 ? (
        <>
          <div className="grid gap-2 sm:grid-cols-2">
            {visiblePackages.map((p) => (
              <button
                aria-pressed={plan === p.id}
                className={cn(
                  "space-y-2 rounded-lg border p-3 text-left text-sm transition-colors",
                  plan === p.id ? "border-brand bg-brand-soft/40" : "border-border hover:bg-secondary/60",
                )}
                key={p.id}
                onClick={() => setPlan(p.id)}
                type="button"
              >
                <PlanBadge plan={p.id} />
                {p.monthly != null ? (
                  <div className="font-semibold tabular-nums">
                    {inr(cycle === "quarterly" ? p.quarterly : p.monthly)}
                    <span className="text-xs font-normal text-muted-foreground"> /user/mo</span>
                  </div>
                ) : null}
                {p.features?.length ? (
                  <ul className="list-disc space-y-0.5 pl-4 text-xs text-muted-foreground">
                    {p.features.map((f) => (
                      <li key={f}>{f}</li>
                    ))}
                  </ul>
                ) : null}
              </button>
            ))}
          </div>
          {scope === "client" ? (
            <div className="grid gap-3 sm:grid-cols-3">
              <label className={FIELD}>
                Billing cycle
                <select className={INPUT} onChange={(e) => setCycle(e.target.value as "monthly" | "quarterly")} value={cycle}>
                  <option value="monthly">Monthly</option>
                  <option value="quarterly">Quarterly (lower price)</option>
                </select>
              </label>
              <label className={FIELD}>
                Seats (active: {activeEmployees.length})
                <input
                  className={INPUT}
                  min={Math.max(1, activeEmployees.length)}
                  onChange={(e) => setSeats(Math.max(1, parseInt(e.target.value, 10) || 1))}
                  type="number"
                  value={seats}
                />
              </label>
              <label className="flex items-center gap-2 pt-5 text-sm">
                <input checked={setupFeePaid} onChange={(e) => setSetupFeePaid(e.target.checked)} type="checkbox" />
                Setup fee already paid
              </label>
            </div>
          ) : null}
          {scope === "user" && plan !== client.plan && !client.isInternal ? (
            <div className={NOTE}>An account plan is billed as one extra seat at the {PLAN_NAMES[plan]} price.</div>
          ) : null}
        </>
      ) : null}

      {step === 3 ? (
        <>
          <div className={NOTE}>{impact}</div>
          {scope === "client" && seats < activeEmployees.length ? (
            <div className={ERROR}>
              {activeEmployees.length} employees are active. Deactivate {activeEmployees.length - seats} first.
            </div>
          ) : null}
          {scope === "client" && quote ? (
            <table className="w-full text-sm">
              <tbody className="divide-y divide-border">
                <tr>
                  <td className="py-1.5">
                    {pkg?.name ?? PLAN_NAMES[plan]} · {inr(quote.perUser)} × {seats} users × {quote.months}{" "}
                    {quote.months > 1 ? "months" : "month"}
                  </td>
                  <td className="py-1.5 text-right tabular-nums">{inr(quote.subscription)}</td>
                </tr>
                {quote.setup > 0 ? (
                  <tr>
                    <td className="py-1.5">One-time setup fee</td>
                    <td className="py-1.5 text-right tabular-nums">{inr(quote.setup)}</td>
                  </tr>
                ) : null}
                <tr>
                  <td className="py-1.5">GST 18%</td>
                  <td className="py-1.5 text-right tabular-nums">{inr(quote.gst)}</td>
                </tr>
                <tr className="font-semibold">
                  <td className="py-1.5">
                    Total {cycle === "quarterly" ? "per quarter" : "per month"}
                    {quote.setup ? " (first bill)" : ""}
                  </td>
                  <td className="py-1.5 text-right tabular-nums">{inr(quote.total)}</td>
                </tr>
              </tbody>
            </table>
          ) : null}
          {scope === "client" && isDowngrade && !isTrialOrLapsed ? (
            <div className={NOTE}>Downgrades wait for the renewal date, so the client keeps what they paid for.</div>
          ) : null}
        </>
      ) : null}

      {error ? (
        <div className={ERROR} role="alert">
          {error}
        </div>
      ) : null}
    </Modal>
  );
}
