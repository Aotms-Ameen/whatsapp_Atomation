"use client";

import * as React from "react";
import { CircleAlert, Clock, LoaderCircle, ShieldCheck, Sparkles } from "lucide-react";

import { Button } from "@/components/ui/button";
import { useToast } from "@/components/ui/toast";

import {
  ApiError,
  connectEmbeddedSignup,
  type EmbeddedSignupInput,
  type SignupConfig,
  type WhatsAppAccount,
} from "./api";
import { preloadSignupSdk, runEmbeddedSignup } from "./facebook-sdk";
import {
  numberChoiceLabel,
  parseNumberChoice,
  type NumberChoice,
  type NumberChoiceRequired,
} from "./number-choice";

/**
 * #80008 is Meta's quota on the whole WhatsApp Business account. The API tells
 * the customer to wait about half an hour; the button stays off for five
 * minutes so repeated clicks stop feeding the throttle, then lets them retry.
 */
const COOLDOWN_SECONDS = 5 * 60;

/**
 * The path almost everyone should take: one button, no keys to copy.
 *
 * Everything the customer could get wrong — the token, the ids, the webhook —
 * is either collected by Meta's dialog or done by the API afterwards, so the
 * only decision left on this screen is "connect".
 */
export function EmbeddedSignup({
  config,
  onConnected,
  mode = "add",
  knownAccountIds,
  targetAccountId,
}: {
  config: SignupConfig;
  onConnected: (account: WhatsAppAccount) => void;
  /** `add` connects another number; `reconnect` refreshes an existing one. */
  mode?: "add" | "reconnect";
  /** Numbers already listed here, so a returned existing one reads as a refresh. */
  knownAccountIds?: readonly string[];
  /** The row being reconnected; choosing another number adds it instead. */
  targetAccountId?: string;
}) {
  const toast = useToast();
  const [sdk, setSdk] = React.useState<"loading" | "ready" | "failed">("loading");
  const [busy, setBusy] = React.useState<"dialog" | "saving" | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [cooldown, setCooldown] = React.useState(0);
  /**
   * A coexistence finish over a WABA holding several numbers comes back as a
   * choice instead of a connection. The sealed token inside it is what the
   * picker resubmits — Meta's signup code is already spent by then.
   */
  const [choice, setChoice] = React.useState<NumberChoiceRequired | null>(null);

  // One timeout per second rather than an interval, same as the signup code's
  // resend timer: nothing to clear early and no two ticks racing one state.
  React.useEffect(() => {
    if (cooldown <= 0) return;

    const timer = window.setTimeout(() => setCooldown(cooldown - 1), 1000);

    return () => window.clearTimeout(timer);
  }, [cooldown]);

  React.useEffect(() => {
    let active = true;

    preloadSignupSdk().then(
      () => {
        if (active) setSdk("ready");
      },
      (reason: unknown) => {
        if (!active) return;
        setSdk("failed");
        setError(reason instanceof Error ? reason.message : "Meta's script did not load.");
      },
    );

    return () => {
      active = false;
    };
  }, []);

  const appId = config.appId;
  const configId = config.configId;
  const canStart =
    Boolean(appId && configId) && sdk === "ready" && busy === null && cooldown === 0;

  async function start() {
    if (!appId || !configId || cooldown > 0) return;

    setError(null);
    setChoice(null);
    setBusy("dialog");

    const result = await runEmbeddedSignup({
      appId,
      configId,
      version: config.graphVersion,
    });

    if (!result.ok) {
      setBusy(null);
      setError(result.message);
      return;
    }

    setBusy("saving");
    await submit({
      code: result.code,
      wabaId: result.wabaId,
      phoneNumberId: result.phoneNumberId,
    });
  }

  /** Resubmits the picked number; the single-use signup code is not replayed. */
  async function choose(number: NumberChoice) {
    if (!choice || busy !== null) return;

    setError(null);
    setBusy("saving");
    await submit({
      selectionToken: choice.selectionToken,
      phoneNumberId: number.phoneNumberId,
    });
  }

  /**
   * Turns the API's answer into screen state. Shared by the first request and
   * the picker's resubmission so both show the same failures the same way.
   */
  async function submit(input: EmbeddedSignupInput) {
    try {
      const { account, summary } = await connectEmbeddedSignup(input);
      const existing = knownAccountIds?.includes(account.id) ?? false;
      const sameTarget =
        mode === "reconnect" &&
        (!targetAccountId || account.id === targetAccountId);

      setChoice(null);
      setBusy(null);

      toast.push({
        tone: "success",
        title: sameTarget
          ? "WhatsApp reconnected"
          : existing
            ? "WhatsApp connection refreshed"
            : "WhatsApp number added",
        description: summary,
        duration: 10_000,
      });

      onConnected(account);
    } catch (failure) {
      setBusy(null);

      if (!(failure instanceof ApiError)) {
        setError("The connection could not be saved.");
        return;
      }

      const pending = parseNumberChoice(failure.code, failure.details);

      if (pending) {
        setChoice(pending);
        setError(null);
        return;
      }

      // A stale choice is cleared so the customer starts the dialog again.
      // Another refusal (e.g. NUMBER_TAKEN) keeps the list up so a different
      // number can be picked without redoing the whole dialog.
      if (
        failure.code === "SELECTION_EXPIRED" ||
        failure.code === "META_RATE_LIMIT"
      ) {
        setChoice(null);
      }

      setError(failure.message);

      if (failure.code === "META_RATE_LIMIT") {
        setCooldown(COOLDOWN_SECONDS);
      }
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex items-start gap-3">
        <span className="grid size-10 shrink-0 place-items-center rounded-full bg-brand/10">
          <Sparkles className="size-5 text-brand" aria-hidden="true" />
        </span>
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-sm font-semibold text-foreground">
              {mode === "reconnect"
                ? "Reconnect through Meta"
                : "Connect a number in one step"}
            </h2>
            {mode === "reconnect" ? null : (
              <span className="rounded-full bg-lime-soft px-2 py-0.5 text-[10px] font-semibold tracking-wide text-lime uppercase">
                Recommended
              </span>
            )}
          </div>
          <p className="mt-1 text-[12px] leading-relaxed text-muted-foreground">
            {mode === "reconnect"
              ? "Sign in to Facebook and pick the WhatsApp Business account and number again. Meta issues a fresh token, and the number's inbox and history stay as they are."
              : "Sign in to Facebook and pick the WhatsApp Business account and number — including one already in use in the WhatsApp Business app. Meta verifies them and sends the result straight here: no tokens, ids or callbacks to copy."}
          </p>
        </div>
      </div>

      <ul className="space-y-2">
        {(mode === "reconnect"
          ? [
              "About a minute, and you can stop halfway without leaving anything half-connected.",
              "Meta keeps the credentials; this workspace only ever holds a reference.",
              "The number comes back live the moment the window closes; its history is unchanged.",
              "Picking a number that is already connected here refreshes it in place instead of making a duplicate.",
            ]
          : [
              "About a minute, and you can stop halfway without leaving anything half-connected.",
              "Meta keeps the credentials; this workspace only ever holds a reference.",
              "The new number is live the moment the window closes, and existing numbers stay untouched.",
              "If you keep answering from the WhatsApp Business app, what you send there appears in this inbox too.",
            ]
        ).map((line) => (
          <li key={line} className="flex gap-2">
            <ShieldCheck
              aria-hidden="true"
              className="mt-0.5 size-3.5 shrink-0 text-lime"
            />
            <span className="text-[11.5px] leading-relaxed text-muted-foreground">
              {line}
            </span>
          </li>
        ))}
      </ul>

      {choice ? (
        <div className="border-t border-border pt-4">
          <p className="text-sm font-semibold text-foreground">
            Choose which number to connect
          </p>
          <p className="mt-1 text-[11.5px] leading-relaxed text-muted-foreground">
            {choice.message} The other numbers stay in Meta and can be added
            one at a time later.
          </p>

          <ul className="mt-3 space-y-2">
            {choice.numbers.map((number) => (
              <li key={number.phoneNumberId}>
                <button
                  className="flex w-full items-center justify-between gap-3 rounded-lg border border-border bg-card px-3 py-2.5 text-left transition-colors hover:border-brand/50 hover:bg-brand/5 disabled:cursor-not-allowed disabled:opacity-60"
                  disabled={busy !== null}
                  onClick={() => void choose(number)}
                  type="button"
                >
                  <span className="min-w-0">
                    <span className="block truncate text-sm font-medium text-foreground">
                      {numberChoiceLabel(number)}
                    </span>
                    {number.verifiedName ? (
                      <span className="mt-0.5 block truncate text-[11.5px] text-muted-foreground">
                        {number.verifiedName}
                      </span>
                    ) : null}
                  </span>
                </button>
              </li>
            ))}
          </ul>

          {busy === "saving" ? (
            <p className="mt-3 flex items-center gap-2 text-[11.5px] text-muted-foreground">
              <LoaderCircle
                aria-hidden="true"
                className="size-3.5 animate-spin"
              />
              Connecting the chosen number…
            </p>
          ) : null}

          <Button
            className="mt-3"
            disabled={busy !== null}
            onClick={() => {
              setChoice(null);
              setError(null);
            }}
            size="sm"
            type="button"
            variant="ghost"
          >
            Start again
          </Button>
        </div>
      ) : (
        <div className="border-t border-border pt-4">
          <Button
            className="w-full sm:w-auto"
            disabled={!canStart}
            onClick={() => void start()}
            size="lg"
            type="button"
            variant="brand"
          >
            {busy === "dialog" ? (
              <>
                <LoaderCircle className="animate-spin" aria-hidden="true" />
                Waiting for Meta…
              </>
            ) : busy === "saving" ? (
              <>
                <LoaderCircle className="animate-spin" aria-hidden="true" />
                Finishing…
              </>
            ) : sdk === "loading" ? (
              <>
                <LoaderCircle className="animate-spin" aria-hidden="true" />
                Preparing…
              </>
            ) : cooldown > 0 ? (
              <>
                <Clock aria-hidden="true" />
                Try again in {countdown(cooldown)}
              </>
            ) : (
              <>
                <FacebookMark className="size-4" />
                Continue with Facebook
              </>
            )}
          </Button>

          <p className="mt-2.5 text-[11px] leading-relaxed text-muted-foreground">
            A Meta window opens over this page. If nothing appears, allow
            pop-ups for this site.
          </p>
        </div>
      )}

      {error ? (
        <div
          className="flex items-start gap-2.5 rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2.5"
          role="alert"
        >
          <CircleAlert
            aria-hidden="true"
            className="mt-0.5 size-4 shrink-0 text-destructive"
          />
          <p className="text-[11.5px] leading-relaxed text-foreground">{error}</p>
        </div>
      ) : null}
    </div>
  );
}

/** `m:ss`, so the wait reads as a timer instead of a raw second count. */
function countdown(seconds: number): string {
  const minutes = Math.floor(seconds / 60);
  const rest = seconds % 60;

  return `${minutes}:${String(rest).padStart(2, "0")}`;
}

/** Meta's mark; lucide dropped brand icons, and a generic plug reads worse here. */
function FacebookMark({ className }: { className?: string }) {
  return (
    <svg
      aria-hidden="true"
      className={className}
      fill="currentColor"
      viewBox="0 0 24 24"
    >
      <path d="M22 12.06C22 6.5 17.52 2 12 2S2 6.5 2 12.06c0 5.02 3.66 9.18 8.44 9.94v-7.03H7.9v-2.91h2.54V9.85c0-2.5 1.49-3.89 3.77-3.89 1.09 0 2.23.2 2.23.2v2.46h-1.26c-1.24 0-1.63.77-1.63 1.56v1.88h2.78l-.45 2.91h-2.33V22c4.78-.76 8.45-4.92 8.45-9.94Z" />
    </svg>
  );
}
