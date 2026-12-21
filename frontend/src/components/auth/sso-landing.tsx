"use client";

import * as React from "react";
import { Loader2 } from "lucide-react";

import { CARD, SUBMIT } from "@/components/auth/form-bits";
import { invalidateWorkspaceRole } from "@/lib/api/workspace";
import { crmRedeemCode, openSessionFromCrm } from "@/lib/auth/crm-staff";
import { readSsoLink } from "@/lib/auth/sso-link";

export function SsoLanding() {
  const [error, setError] = React.useState<string | null>(null);
  // The code works once; React may run an effect twice in development.
  const started = React.useRef(false);

  React.useEffect(() => {
    if (started.current) return;
    started.current = true;

    const { code, next } = readSsoLink(window.location.hash);
    // Out of the address bar and history straight away.
    window.history.replaceState(null, "", "/sso");

    // Opened without a code (a bookmark, a refresh): the workspace opens for
    // anyone signed in, and asks everyone else to sign in.
    if (!code) {
      window.location.replace(next);
      return;
    }

    crmRedeemCode(code)
      .then(openSessionFromCrm)
      .then(() => {
        invalidateWorkspaceRole();
        // A full page load, so the server sees the new session's cookies.
        window.location.replace(next);
      })
      .catch((reason: unknown) => {
        setError(
          reason instanceof Error
            ? reason.message
            : "We could not sign you in with this link. Please sign in again.",
        );
      });
  }, []);

  if (error) {
    return (
      <div className={CARD} role="alert">
        <h1 className="text-2xl font-semibold tracking-tight text-foreground">
          Could not open WhatsApp
        </h1>
        <p className="mt-1.5 text-sm text-muted-foreground">{error}</p>
        <a className={`${SUBMIT} mt-6`} href="/login">
          Sign in
        </a>
      </div>
    );
  }

  return (
    <p
      className="flex items-center gap-2 text-sm font-medium text-muted-foreground"
      role="status"
    >
      <Loader2 aria-hidden="true" className="size-4 animate-spin" />
      Opening your WhatsApp dashboard…
    </p>
  );
}
