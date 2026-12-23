"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowRight, KeyRound, Loader2, Lock, Mail } from "lucide-react";

import {
  CARD,
  FieldShell,
  FormMessages,
  GHOST_BUTTON,
  GoogleIcon,
  INPUT,
  PasswordInput,
  SUBMIT,
  friendly,
  nextPath,
} from "@/components/auth/form-bits";
import {
  GOOGLE_TAB_NOTICE,
  startGoogleSignIn,
} from "@/components/auth/google-sign-in";
import { invalidateWorkspaceRole } from "@/lib/api/workspace";
import {
  NotStaffError,
  clearCrmToken,
  crmSignIn,
  crmVerifyCode,
  openSessionFromCrm,
  storeCrmToken,
} from "@/lib/auth/crm-staff";
import { createClient } from "@/lib/supabase/client";
import { cn } from "@/lib/utils";

type Mode = "password" | "email-code";

function ModeButton({
  active,
  icon: Icon,
  onClick,
  children,
}: {
  active: boolean;
  icon: React.ComponentType<{ className?: string; "aria-hidden"?: boolean }>;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      aria-selected={active}
      className={cn(
        "inline-flex h-8 items-center justify-center gap-1.5 rounded-md text-xs font-semibold transition-all duration-200",
        active
          ? "bg-card text-foreground shadow-sm"
          : "text-muted-foreground hover:text-foreground",
      )}
      onClick={onClick}
      role="tab"
      type="button"
    >
      <Icon aria-hidden className="size-3.5" />
      {children}
    </button>
  );
}

/**
 * Real Supabase sign-in. Two paths share one form: password, and an emailed
 * one-time code (codes expire after an hour). Google is offered through OAuth
 * and lands on /auth/callback.
 */
export function LoginForm({
  initialError = null,
  initialNotice = null,
  next = null,
}: {
  initialError?: string | null;
  initialNotice?: string | null;
  /** Where the visitor was headed — an invitation link, when one was opened. */
  next?: string | null;
}) {
  const router = useRouter();
  const id = React.useId();
  const emailId = `${id}-email`;
  const passwordId = `${id}-password`;
  const codeId = `${id}-code`;

  const [mode, setMode] = React.useState<Mode>("password");
  const [pending, setPending] = React.useState<
    "password" | "code" | "verify" | "google" | null
  >(null);
  const [error, setError] = React.useState<string | null>(initialError);
  const [notice, setNotice] = React.useState<string | null>(initialNotice);
  const [email, setEmail] = React.useState("");
  const [password, setPassword] = React.useState("");
  const [codeSent, setCodeSent] = React.useState(false);
  const [code, setCode] = React.useState("");
  // Set when the CRM accepted the password and wants the authenticator code.
  const [crmChallenge, setCrmChallenge] = React.useState<string | null>(null);
  const [crmCode, setCrmCode] = React.useState("");

  // Sign-up is a second page, so the invitation has to ride along in its link:
  // an account created without it lands in a workspace of its own and can
  // never see the team that invited it.
  const signupHref = next
    ? `/signup?next=${encodeURIComponent(next)}`
    : "/signup";

  const [keep, setKeep] = React.useState(false);
  const [agreed, setAgreed] = React.useState(false);
  function prepareLogin() {
    if (!agreed) {
      setError("Please agree to the Terms & Conditions to continue.");
      return false;
    }
    document.cookie = "aotms_session_mode=" + (keep ? "remember" : "browser") +
      "; Path=/; SameSite=Lax" + (location.protocol === "https:" ? "; Secure" : "") +
      (keep ? "; Max-Age=31536000" : "");
    return true;
  }

  function reset() {
    setError(null);
    setNotice(null);
  }

  function finish() {
    // A successful sign-in may be a different account than the one this tab
    // served last; whatever role was cached belonged to that person — here and
    // in every other tab, which shares this session.
    invalidateWorkspaceRole();
    router.replace(nextPath());
    router.refresh();
  }

  /** Switching method must not carry a stale error from the other one. */
  function switchMode(next: Mode) {
    reset();
    setMode(next);
    setCrmChallenge(null);
    setCrmCode("");
    if (next === "password") {
      setCodeSent(false);
      setCode("");
    }
  }

  /**
   * One form for everyone, as on whatsapp.aotms.com: the CRM is asked first,
   * so AOTMS staff sign in with their CRM password and land in AOTMS's
   * workspace. When the CRM does not know the password, or the account is a
   * client business's, the same email and password are tried as a business's
   * own sign-in (e.g. Build Marque).
   */
  async function signInWithPassword(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!prepareLogin()) return;
    reset();
    setPending("password");

    if (crmChallenge) {
      await finishCrmTwoFactor();
      return;
    }

    const crm = await crmSignIn(email.trim(), password);
    let clientCrmToken: string | null = null;

    if (crm.kind === "two-factor") {
      setCrmChallenge(crm.challengeToken);
      setNotice(crm.message);
      setPending(null);
      return;
    }

    if (crm.kind === "token") {
      try {
        await openSessionFromCrm(crm.token);
        finish();
        return;
      } catch (staffError) {
        if (!(staffError instanceof NotStaffError)) {
          setError(staffError instanceof Error ? staffError.message : "Sign-in failed.");
          setPending(null);
          return;
        }
        // A client business's CRM user: their own sign-in follows, and their
        // CRM token lets the customer-side CRM screens read live data.
        clientCrmToken = crm.token;
      }
    }

    // A business sign-in never keeps a CRM token from an earlier staff login;
    // only the token the CRM just issued to this same user may be kept.
    clearCrmToken();
    const { error: signInError } = await createClient().auth.signInWithPassword(
      { email: email.trim(), password },
    );

    if (signInError) {
      setError(crm.kind === "not-crm" && crm.message ? crm.message : friendly(signInError.message));
      setPending(null);
      return;
    }

    if (clientCrmToken) {
      try {
        storeCrmToken(clientCrmToken);
      } catch {
        // Storage can be off; the CRM screens will ask for a CRM sign-in.
      }
    }

    // Keep the button busy: the redirect is in flight, and re-enabling it here
    // invites a double submit.
    finish();
  }

  async function finishCrmTwoFactor() {
    try {
      const token = await crmVerifyCode(crmChallenge!, crmCode);
      await openSessionFromCrm(token);
      finish();
    } catch (codeError) {
      setError(codeError instanceof Error ? codeError.message : "Sign-in failed.");
      setPending(null);
    }
  }

  async function requestCode(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!prepareLogin()) return;
    reset();
    setPending("code");

    const address = email.trim();
    const { error: otpError } = await createClient().auth.signInWithOtp({
      email: address,
      options: {
        // Accounts are provisioned with the paid plan, so an unknown address is
        // a support case, not a silent new tenant.
        shouldCreateUser: false,
      },
    });

    setPending(null);

    if (otpError) {
      setError(friendly(otpError.message));
      return;
    }

    setCodeSent(true);
    setNotice(
      `We emailed a sign-in code to ${address}. It expires in an hour.`,
    );
  }

  async function verifyCode(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!prepareLogin()) return;
    reset();
    setPending("verify");

    const { error: verifyError } = await createClient().auth.verifyOtp({
      email: email.trim(),
      token: code.trim(),
      type: "email",
    });

    if (verifyError) {
      setError(friendly(verifyError.message));
      setPending(null);
      return;
    }

    finish();
  }

  async function continueWithGoogle() {
    if (!prepareLogin()) return;
    reset();
    setPending("google");

    const redirectTo = `${window.location.origin}/auth/callback?next=${encodeURIComponent(
      nextPath(),
    )}`;

    // On success the browser navigates away, so `pending` intentionally stays
    // set — clearing it would flash the idle button during the redirect.
    // Framed inside whatsapp.aotms.com, Google opens in a new tab instead.
    const result = await startGoogleSignIn(redirectTo, nextPath());

    if (result.kind === "error") {
      setError(friendly(result.message));
      setPending(null);
    } else if (result.kind === "opened-tab") {
      setNotice(GOOGLE_TAB_NOTICE);
      setPending(null);
    }
  }

  const showCodeStep = mode === "email-code" && codeSent;
  const busy = pending !== null;
  const submitting =
    pending === "password" || pending === "code" || pending === "verify";

  const submitLabel =
    mode === "password"
      ? "Sign in"
      : showCodeStep
        ? "Verify code"
        : "Email me a code";

  // The busy label names the operation rather than restating the button, so a
  // slow round trip reads as work in progress instead of a dead control.
  const submitBusyLabel =
    mode === "password"
      ? "Signing in…"
      : showCodeStep
        ? "Verifying…"
        : "Sending code…";

  return (
    <div className={CARD}>
      <h1 className="text-2xl font-semibold tracking-tight text-foreground">
        Welcome back
      </h1>
      <p className="mt-1.5 text-sm text-muted-foreground">
        Sign in to manage your WhatsApp workspace.
      </p>

      <div
        aria-label="Sign-in method"
        className="mt-6 grid grid-cols-2 gap-1 rounded-lg bg-secondary p-1"
        role="tablist"
      >
        <ModeButton
          active={mode === "password"}
          icon={Lock}
          onClick={() => switchMode("password")}
        >
          Password
        </ModeButton>
        <ModeButton
          active={mode === "email-code"}
          icon={KeyRound}
          onClick={() => switchMode("email-code")}
        >
          Email code
        </ModeButton>
      </div>

      <form
        className="mt-5 space-y-4"
        onSubmit={
          mode === "password"
            ? signInWithPassword
            : showCodeStep
              ? verifyCode
              : requestCode
        }
      >
        <FieldShell htmlFor={emailId} label="Email address">
          <Mail
            aria-hidden="true"
            className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
          />
          <input
            autoComplete="email"
            className={INPUT}
            disabled={showCodeStep}
            id={emailId}
            name="email"
            onChange={(event) => setEmail(event.target.value)}
            placeholder="you@company.com"
            required
            type="email"
            value={email}
          />
        </FieldShell>

        {mode === "password" ? (
          <FieldShell htmlFor={passwordId} label="Password">
            <Lock
              aria-hidden="true"
              className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
            />
            <PasswordInput
              autoComplete="current-password"
              id={passwordId}
              name="password"
              onChange={setPassword}
              placeholder="Your password"
              value={password}
            />
          </FieldShell>
        ) : null}

        {mode === "password" && crmChallenge ? (
          <FieldShell htmlFor={`${codeId}-crm`} label="Authenticator code">
            <KeyRound
              aria-hidden="true"
              className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
            />
            <input
              autoComplete="one-time-code"
              autoFocus
              className={cn(INPUT, "font-mono tracking-[0.35em]")}
              id={`${codeId}-crm`}
              inputMode="numeric"
              maxLength={10}
              name="crm-code"
              onChange={(event) => setCrmCode(event.target.value.trim().slice(0, 10))}
              placeholder="Code from your app"
              required
              type="text"
              value={crmCode}
            />
          </FieldShell>
        ) : null}

        {showCodeStep ? (
          <FieldShell htmlFor={codeId} label="One-time code">
            <KeyRound
              aria-hidden="true"
              className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
            />
            <input
              autoComplete="one-time-code"
              className={cn(INPUT, "font-mono tracking-[0.35em]")}
              id={codeId}
              inputMode="numeric"
              maxLength={8}
              name="code"
              onChange={(event) =>
                setCode(event.target.value.replace(/\D/g, "").slice(0, 8))
              }
              placeholder="Code from the email"
              required
              type="text"
              value={code}
            />
          </FieldShell>
        ) : null}

        <div className="flex items-center justify-end gap-3 text-xs">
          {mode === "password" ? (
            <Link
              className="font-medium text-muted-foreground transition-colors hover:text-brand"
              href="/forgot-password"
            >
              Forgot password?
            </Link>
          ) : (
            <button
              className="font-medium text-muted-foreground transition-colors hover:text-brand disabled:opacity-50"
              disabled={busy}
              onClick={() => {
                setCodeSent(false);
                setCode("");
                reset();
              }}
              type="button"
            >
              Use a different address
            </button>
          )}
          <span className="text-[11px] text-muted-foreground">
            {mode === "email-code" ? "Codes expire after 1 hour" : null}
          </span>
        </div>

        <div className="wa-options">
          <label><input type="checkbox" checked={keep} disabled={busy} onChange={e=>setKeep(e.target.checked)} />Keep me signed in</label>
          <label><input type="checkbox" checked={agreed} disabled={busy} onChange={e=>setAgreed(e.target.checked)} />
            <span>I agree to the <a href="/legal/terms" target="_blank" rel="noopener noreferrer">Terms &amp; Conditions</a></span>
          </label>
        </div>
        <FormMessages error={error} notice={notice} />

        <button
          aria-busy={submitting || undefined}
          className={SUBMIT}
          disabled={busy}
          type="submit"
        >
          {submitting ? (
            <Loader2 className="size-4 animate-spin" aria-hidden="true" />
          ) : null}
          {submitting ? submitBusyLabel : submitLabel}
          {busy ? null : (
            <ArrowRight
              aria-hidden="true"
              className="size-4 transition-transform group-hover:translate-x-1"
            />
          )}
        </button>

        <div className="flex items-center">
          <span className="h-px flex-1 bg-border" />
          <span className="mx-3 text-[11px] tracking-wide text-muted-foreground">
            OR
          </span>
          <span className="h-px flex-1 bg-border" />
        </div>

        <button
          aria-busy={pending === "google" || undefined}
          className={GHOST_BUTTON}
          disabled={busy}
          onClick={continueWithGoogle}
          type="button"
        >
          {pending === "google" ? (
            <Loader2 className="size-4 animate-spin" aria-hidden="true" />
          ) : (
            <GoogleIcon />
          )}
          Continue with Google
        </button>
      </form>

      <p className="mt-6 text-center text-xs text-muted-foreground">
        No account yet?{" "}
        <Link
          className="font-semibold text-brand underline-offset-4 transition-colors hover:text-brand/80 hover:underline"
          href={signupHref}
        >
          Create an account
        </Link>
      </p>

    </div>
  );
}
