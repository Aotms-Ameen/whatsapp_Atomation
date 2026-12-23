"use client";

import * as React from "react";
import {
  ChevronDown,
  LoaderCircle,
  Pencil,
  Phone,
  PlugZap,
  RotateCcw,
  Star,
  Unplug,
} from "lucide-react";

import { Button } from "@/components/ui/button";
import { StatusDot } from "@/components/ui/status-dot";
import { useToast } from "@/components/ui/toast";
import { cn } from "@/lib/utils";

import {
  accountHealth,
  accountSubtitle,
  accountTitle,
  isDisconnected,
  tokenExpiryLabel,
} from "./accounts";
import {
  ApiError,
  checkAccount,
  disconnectAccount,
  renameAccount,
  setDefaultAccount,
  type AccountSummary,
} from "./api";

type Busy = "check" | "default" | "rename" | "disconnect" | null;

function readError(error: unknown): string {
  return error instanceof ApiError ? error.message : "The request failed.";
}

/**
 * One number, as both the owner's management list and a member's read-only
 * list render it. Everything above the action row is public facts only; the
 * owner's controls sit below and never appear for a member.
 *
 * The expanded half is rendered by the caller as children, so the selected
 * number's wizard or details live inside its own card and nowhere else.
 */
export function AccountCard({
  account,
  owner = false,
  expanded = false,
  onToggleDetails,
  onReconnect,
  onChanged,
  children,
}: {
  account: AccountSummary;
  owner?: boolean;
  expanded?: boolean;
  onToggleDetails?: () => void;
  onReconnect?: (account: AccountSummary) => void;
  onChanged?: (accountId: string) => void | Promise<void>;
  children?: React.ReactNode;
}) {
  const toast = useToast();
  const [busy, setBusy] = React.useState<Busy>(null);
  const [renaming, setRenaming] = React.useState(false);
  const [labelDraft, setLabelDraft] = React.useState(account.label ?? "");
  const [confirming, setConfirming] = React.useState(false);

  const health = accountHealth(account);
  const disconnected = isDisconnected(account);
  const title = accountTitle(account);
  const subtitle = accountSubtitle(account);

  async function check() {
    if (busy) return;

    setBusy("check");

    try {
      const status = await checkAccount(account.id);

      if (status.state === "live") {
        toast.push({
          tone: "success",
          title: "Meta still accepts these credentials",
          description: "Nothing has changed on the API side.",
        });
      } else if (status.state === "error") {
        toast.push({
          tone: "error",
          title: "Meta rejected the stored credentials",
          description: status.reason ?? "Update the credentials to reconnect.",
          duration: 0,
        });
      } else {
        toast.push({
          tone: "info",
          title: "Still waiting for Meta",
          description:
            "The credentials are stored; Meta has not confirmed the webhook yet.",
        });
      }

      await onChanged?.(account.id);
    } catch (error) {
      toast.push({
        tone: "error",
        title: "Could not reach Meta",
        description: readError(error),
        duration: 0,
      });
    } finally {
      setBusy(null);
    }
  }

  async function makeDefault() {
    if (busy) return;

    setBusy("default");

    try {
      const result = await setDefaultAccount(account.id);

      toast.push({
        tone: "success",
        title: "Default number changed",
        description: `${accountTitle(result.account)} is now where new conversations and one-click flows start.`,
      });

      await onChanged?.(account.id);
    } catch (error) {
      toast.push({
        tone: "error",
        title: "Could not change the default",
        description: readError(error),
        duration: 0,
      });
    } finally {
      setBusy(null);
    }
  }

  async function saveRename(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;

    setBusy("rename");

    try {
      const trimmed = labelDraft.trim();
      await renameAccount(account.id, labelDraft);
      setRenaming(false);

      toast.push({
        tone: "success",
        title: trimmed ? "Number renamed" : "Custom label cleared",
        description: trimmed
          ? `This number now shows as “${trimmed}” across the workspace.`
          : "This number now shows its phone number instead.",
      });

      await onChanged?.(account.id);
    } catch (error) {
      toast.push({
        tone: "error",
        title: "Could not rename the number",
        description: readError(error),
        duration: 0,
      });
    } finally {
      setBusy(null);
    }
  }

  async function disconnect() {
    if (busy) return;

    setBusy("disconnect");

    try {
      const result = await disconnectAccount(account.id);
      setConfirming(false);

      toast.push({
        tone: "info",
        title: result.removed ? "Number disconnected" : "Already disconnected",
        description: result.removed
          ? "The stored credentials were deleted. Its chat history is kept, and connecting this number again brings it back."
          : "This number had no stored credentials left to remove.",
      });

      await onChanged?.(account.id);
    } catch (error) {
      toast.push({
        tone: "error",
        title: "Could not disconnect",
        description: readError(error),
        duration: 0,
      });
    } finally {
      setBusy(null);
    }
  }

  return (
    <article className="rounded-xl border border-border bg-card p-4 sm:p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex min-w-0 items-start gap-3">
          <span
            className={cn(
              "grid size-10 shrink-0 place-items-center rounded-lg",
              health.tone === "off"
                ? "bg-secondary text-muted-foreground"
                : "bg-brand-soft text-brand",
            )}
          >
            <Phone className="size-5" aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="truncate text-[15px] font-semibold text-foreground">
                {title}
              </h2>
              {account.isDefault ? (
                <span className="inline-flex items-center gap-1 rounded-full bg-lime-soft px-2 py-0.5 text-[10px] font-semibold tracking-wide text-lime uppercase">
                  <Star className="size-3" aria-hidden="true" />
                  Default
                </span>
              ) : null}
            </div>
            {subtitle ? (
              <p className="mt-0.5 truncate text-[13px] text-muted-foreground">
                {subtitle}
              </p>
            ) : null}
            <p className="mt-1 flex items-center gap-2 text-[12.5px] text-muted-foreground">
              {health.tone === "off" ? (
                <span
                  aria-hidden="true"
                  className="size-1.5 shrink-0 rounded-full bg-muted-foreground/50"
                />
              ) : (
                <StatusDot label={health.label} tone={health.tone} />
              )}
              <span>{health.label}</span>
            </p>
          </div>
        </div>

        {owner ? (
          <Button
            aria-controls={
              expanded ? `account-detail-${account.id}` : undefined
            }
            aria-expanded={expanded}
            disabled={busy !== null}
            onClick={onToggleDetails}
            size="sm"
            type="button"
            variant="outline"
          >
            {expanded ? "Hide details" : "Connection details"}
            <ChevronDown
              aria-hidden="true"
              className={cn("transition-transform", expanded && "rotate-180")}
            />
          </Button>
        ) : null}
      </div>

      {account.status === "FAILED" ? (
        <p className="mt-4 rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive">
          {account.failureReason ??
            "Meta rejected the stored credentials. Reconnect or update them."}
        </p>
      ) : null}

      <dl className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        <Fact
          label="Phone number"
          value={account.displayPhoneNumber ?? `ID ${account.phoneNumberId}`}
        />
        <Fact label="Verified name" value={account.verifiedName ?? "—"} />
        <Fact
          mono
          label="WhatsApp account (WABA)"
          value={account.businessAccountId}
        />
        <Fact mono label="Number ID" value={account.phoneNumberId} />
        <Fact label="Receiving" value={health.delivery} />
        <Fact
          label="Token expiry"
          value={tokenExpiryLabel(account.tokenExpiresAt)}
        />
      </dl>

      {owner && renaming ? (
        <form
          className="mt-4 rounded-lg bg-secondary px-3 py-3"
          noValidate
          onSubmit={saveRename}
        >
          <label
            className="text-[12px] font-medium text-muted-foreground"
            htmlFor={`wa-rename-${account.id}`}
          >
            Label for this number
          </label>
          <div className="mt-1.5 flex flex-col gap-2 sm:flex-row sm:items-center">
            <input
              autoFocus
              className="h-9 min-w-0 flex-1 rounded-lg border border-input bg-background px-3 text-sm text-foreground shadow-xs outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/30"
              disabled={busy !== null}
              id={`wa-rename-${account.id}`}
              maxLength={60}
              onChange={(event) => setLabelDraft(event.target.value)}
              placeholder="e.g. Sales line"
              type="text"
              value={labelDraft}
            />
            <div className="flex gap-2">
              <Button disabled={busy !== null} size="sm" type="submit">
                {busy === "rename" ? (
                  <LoaderCircle className="animate-spin" aria-hidden="true" />
                ) : null}
                Save
              </Button>
              <Button
                disabled={busy !== null}
                onClick={() => {
                  setRenaming(false);
                  setLabelDraft(account.label ?? "");
                }}
                size="sm"
                type="button"
                variant="ghost"
              >
                Cancel
              </Button>
            </div>
          </div>
          <p className="mt-1.5 text-[12px] leading-relaxed text-muted-foreground">
            Leave it blank to show the phone number instead. The label is only
            for people in this workspace.
          </p>
        </form>
      ) : null}

      {owner && confirming ? (
        <div className="mt-4 rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-3">
          <p className="text-[13px] leading-relaxed text-foreground">
            Disconnect {title}? Its token, app secret and webhook proof are
            deleted. Its conversations stay in the Inbox, and connecting this
            number again brings them back. Other numbers are untouched.
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            <Button
              disabled={busy !== null}
              onClick={() => void disconnect()}
              size="sm"
              type="button"
              variant="destructive"
            >
              {busy === "disconnect" ? (
                <LoaderCircle className="animate-spin" aria-hidden="true" />
              ) : (
                <Unplug aria-hidden="true" />
              )}
              Yes, disconnect
            </Button>
            <Button
              disabled={busy !== null}
              onClick={() => setConfirming(false)}
              size="sm"
              type="button"
              variant="ghost"
            >
              Keep it
            </Button>
          </div>
        </div>
      ) : null}

      {owner && !renaming && !confirming ? (
        <div className="mt-4 flex flex-wrap gap-2 border-t border-border/70 pt-4">
          {!disconnected ? (
            <Button
              disabled={busy !== null}
              onClick={() => void check()}
              size="sm"
              type="button"
              variant="outline"
            >
              {busy === "check" ? (
                <LoaderCircle className="animate-spin" aria-hidden="true" />
              ) : (
                <RotateCcw aria-hidden="true" />
              )}
              Check again
            </Button>
          ) : null}

          <Button
            disabled={busy !== null}
            onClick={() => onReconnect?.(account)}
            size="sm"
            type="button"
            variant={disconnected ? "brand" : "outline"}
          >
            <PlugZap aria-hidden="true" />
            Reconnect
          </Button>

          {!account.isDefault && !disconnected ? (
            <Button
              disabled={busy !== null}
              onClick={() => void makeDefault()}
              size="sm"
              type="button"
              variant="outline"
            >
              {busy === "default" ? (
                <LoaderCircle className="animate-spin" aria-hidden="true" />
              ) : (
                <Star aria-hidden="true" />
              )}
              Make default
            </Button>
          ) : null}

          <Button
            disabled={busy !== null}
            onClick={() => {
              setLabelDraft(account.label ?? "");
              setRenaming(true);
            }}
            size="sm"
            type="button"
            variant="ghost"
          >
            <Pencil aria-hidden="true" />
            Rename
          </Button>

          {!disconnected ? (
            <Button
              className="text-destructive hover:bg-destructive/10 hover:text-destructive"
              disabled={busy !== null}
              onClick={() => setConfirming(true)}
              size="sm"
              type="button"
              variant="ghost"
            >
              <Unplug aria-hidden="true" />
              Disconnect
            </Button>
          ) : null}
        </div>
      ) : null}

      {owner && expanded ? (
        <div
          className="mt-5 border-t border-border pt-5"
          id={`account-detail-${account.id}`}
        >
          {children}
        </div>
      ) : null}
    </article>
  );
}

function Fact({
  label,
  value,
  mono = false,
}: {
  label: string;
  value: string;
  mono?: boolean;
}) {
  return (
    <div className="min-w-0">
      <dt className="text-[10.5px] font-semibold tracking-[0.1em] text-muted-foreground uppercase">
        {label}
      </dt>
      <dd
        className={cn(
          "mt-0.5 truncate text-sm text-foreground",
          mono && "font-mono",
        )}
        title={value}
      >
        {value}
      </dd>
    </div>
  );
}
