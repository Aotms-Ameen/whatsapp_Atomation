"use client";

import * as React from "react";
import { Lock, Phone, ShieldCheck } from "lucide-react";

import { Button } from "@/components/ui/button";
import type { AccessRole } from "@/lib/access/api";

import { AccountCard } from "./account-card";
import { ApiError, fetchAccounts, type AccountListPayload } from "./api";
import { WhatsAppConnection } from "./whatsapp-connection";

/**
 * The WhatsApp screen, decided by role.
 *
 * The number belongs to the workspace, not to whoever happens to be signed
 * in: an invited member works the owner's numbers and is never asked to bring
 * one of their own. So the owner gets the management list and wizards, and
 * everybody else gets read-only cards — the same facts the owner sees, and
 * nothing that could overwrite the credentials.
 *
 * The role arrives from the page, read on the server, rather than from the
 * client's access cache: that cache belongs to the tab, and a tab that changed
 * hands can still hold the previous person's answer. Because the branch is
 * taken before anything is serialised, a member's page never carries the
 * connect wizard at all — there is nothing to mount and then hide. `null`
 * means the role could not be confirmed, and the safe answer for an
 * unconfirmed caller is the read-only list.
 */
export function WhatsAppPanel({ role }: { role: AccessRole | null }) {
  if (role === "OWNER") return <WhatsAppConnection />;

  return <WhatsAppStatusReadOnly role={role} />;
}

function readError(error: unknown): string {
  return error instanceof ApiError
    ? error.message
    : "Could not read the stored numbers.";
}

/**
 * What an Admin, Manager or Agent sees: one read-only card per number the
 * workspace holds, each with its own status, with one line saying who can
 * change them. No Add button, no Embedded Signup, no rename or disconnect
 * controls — those routes answer 403 for this role, so offering them would be
 * a dead control.
 */
function WhatsAppStatusReadOnly({ role }: { role: AccessRole | null }) {
  const [list, setList] = React.useState<AccountListPayload | null>(null);
  const [loading, setLoading] = React.useState(true);
  const [loadError, setLoadError] = React.useState<string | null>(null);
  const [attempt, setAttempt] = React.useState(0);

  React.useEffect(() => {
    let active = true;

    fetchAccounts()
      .then((next) => {
        if (!active) return;
        setList(next);
        setLoadError(null);
      })
      .catch((error: unknown) => {
        if (active) setLoadError(readError(error));
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [attempt]);

  const retry = React.useCallback(() => {
    setLoading(true);
    setLoadError(null);
    setAttempt((value) => value + 1);
  }, []);

  const accounts = list?.accounts ?? [];

  if (loading && !list) {
    return (
      <div className="space-y-4">
        <NumbersHeader summary="Reading the workspace's numbers…" />
        <section
          aria-busy="true"
          aria-label="Loading WhatsApp numbers"
          className="rounded-xl border border-border bg-card p-5"
        >
          <div aria-hidden="true" className="space-y-3">
            {[0, 1, 2].map((row) => (
              <div
                key={row}
                className="h-5 animate-pulse rounded bg-secondary"
                style={{ width: `${55 + row * 12}%` }}
              />
            ))}
          </div>
        </section>
      </div>
    );
  }

  if (loadError && !list) {
    return (
      <div className="space-y-4">
        <NumbersHeader summary="Numbers in this workspace." />
        <section className="rounded-xl border border-destructive/30 bg-card p-5">
          <h3 className="text-base font-semibold text-foreground">
            Could not read the stored numbers
          </h3>
          <p className="mt-1 text-sm leading-relaxed text-muted-foreground">
            {loadError}
          </p>
          <Button
            className="mt-4"
            onClick={retry}
            size="sm"
            type="button"
            variant="outline"
          >
            Try again
          </Button>
        </section>
      </div>
    );
  }

  if (accounts.length === 0) {
    return (
      <div className="space-y-4">
        <NumbersHeader summary="0 numbers in this workspace." />
        <section className="rounded-xl border border-border bg-card p-5">
          <div className="flex items-start gap-3">
            <span className="grid size-10 shrink-0 place-items-center rounded-lg bg-secondary text-muted-foreground">
              <Phone className="size-5" aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <h3 className="text-[15px] font-semibold text-foreground">
                No number connected yet
              </h3>
              <p className="mt-1 max-w-xl text-sm leading-relaxed text-muted-foreground">
                The workspace owner connects the WhatsApp numbers everyone
                answers from. Once a number is live, its conversations appear
                in the Inbox.
              </p>
            </div>
          </div>
        </section>
        <RoleFooter role={role} />
      </div>
    );
  }

  const count = list?.count ?? accounts.length;

  return (
    <div className="space-y-4">
      <NumbersHeader
        summary={`${count === 1 ? "1 number" : `${count} numbers`} in this workspace. Each number is its own inbox.`}
      />

      {loadError ? (
        <p className="rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive">
          {loadError}
        </p>
      ) : null}

      <div className="space-y-3">
        {accounts.map((account) => (
          <AccountCard account={account} key={account.id} />
        ))}
      </div>

      <p className="flex items-start gap-2 rounded-xl border border-border bg-card px-4 py-3 text-[13px] text-muted-foreground">
        <ShieldCheck className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
        <span>
          Everyone in the workspace answers from{" "}
          {accounts.length > 1 ? "these numbers" : "this number"}. Connecting,
          re-verifying or disconnecting one is the owner&apos;s alone — ask
          them if the status looks wrong.
        </span>
      </p>

      <RoleFooter role={role} />
    </div>
  );
}

function NumbersHeader({ summary }: { summary: string }) {
  return (
    <section className="flex flex-wrap items-center justify-between gap-3">
      <div>
        <h2 className="text-base font-semibold text-foreground">
          WhatsApp numbers
        </h2>
        <p className="mt-0.5 text-[13px] text-muted-foreground">{summary}</p>
      </div>
      <span className="inline-flex items-center gap-1.5 rounded-full border border-border bg-secondary px-2.5 py-1 text-[11px] font-medium text-muted-foreground">
        <Lock className="size-3" aria-hidden="true" />
        Managed by the owner
      </span>
    </section>
  );
}

function RoleFooter({ role }: { role: AccessRole | null }) {
  return (
    <p className="text-[13px] text-muted-foreground">
      {role
        ? `You are signed in as ${roleLabel(role)}. Your access to this screen is a workspace setting the owner can change.`
        : "Only the workspace owner can change this connection. Reload if you are the owner and this looks wrong."}
    </p>
  );
}

function roleLabel(role: AccessRole): string {
  if (role === "ADMIN") return "an admin";
  if (role === "MANAGER") return "a manager";
  if (role === "AGENT") return "an employee";

  return "a member";
}
