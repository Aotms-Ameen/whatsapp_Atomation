/**
 * AOTMS staff sign in here with their CRM email and password.
 *
 * The browser signs in to the CRM directly (so the password goes only to the
 * CRM, and the CRM's own two-step code works as it does on crm.aotms.com).
 * The CRM token is then traded with this platform's API for a one-time
 * Supabase token, which `verifyOtp` turns into an ordinary session here.
 *
 * The CRM token is kept in this browser so the CRM screens (Blasting, Leads,
 * Integrations) can read AOTMS's data live from the CRM.
 */

import type { EmailOtpType } from "@supabase/supabase-js";

import { BASE_URL } from "@/lib/api/http";
import { createClient } from "@/lib/supabase/client";

export const CRM_API_URL = (
  process.env.NEXT_PUBLIC_CRM_API_URL ?? "https://crm.aotms.com/api"
).replace(/\/+$/, "");

const CRM_TOKEN_KEY = "aotms_crm_token";

export type CrmSignIn =
  /** The CRM accepted the password. */
  | { kind: "token"; token: string }
  /** Right password; the account also needs its authenticator code. */
  | { kind: "two-factor"; challengeToken: string; message: string }
  /** Not a CRM account, or the CRM could not be reached: try the business sign-in. */
  | { kind: "not-crm"; message: string | null };

async function crmPost(path: string, body: unknown) {
  try {
    const response = await fetch(`${CRM_API_URL}${path}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    const data = (await response.json().catch(() => ({}))) as Record<string, unknown>;
    return { status: response.status, data };
  } catch {
    return { status: 0, data: {} as Record<string, unknown> };
  }
}

const messageOf = (data: Record<string, unknown>) =>
  typeof data.message === "string" ? data.message : null;

export async function crmSignIn(email: string, password: string): Promise<CrmSignIn> {
  const { status, data } = await crmPost("/auth/login", { email, password });
  if (status === 200 && typeof data.token === "string") return { kind: "token", token: data.token };
  if (status === 403 && data.twoFactorRequired && typeof data.challengeToken === "string") {
    return {
      kind: "two-factor",
      challengeToken: data.challengeToken,
      message: messageOf(data) ?? "Enter the code from your authenticator app.",
    };
  }
  // 401 is "not a CRM password". A 403 (pending, rejected, deactivated) keeps
  // its message in case the business sign-in fails too.
  return { kind: "not-crm", message: status === 403 ? messageOf(data) : null };
}

export async function crmVerifyCode(challengeToken: string, code: string): Promise<string> {
  const { status, data } = await crmPost("/auth/login/2fa", { challengeToken, code });
  if (status === 200 && typeof data.token === "string") return data.token;
  throw new Error(messageOf(data) ?? "That code is not right. Try again.");
}

/**
 * Swaps the one-time code from a "WhatsApp" click in the CRM (see `/sso`) for a
 * CRM token. The CRM accepts each code once, within a minute of issuing it.
 */
export async function crmRedeemCode(code: string): Promise<string> {
  const { status, data } = await crmPost("/auth/handoff/redeem", { code });
  if (status === 200 && typeof data.token === "string") return data.token;
  if (status === 0) throw new Error("The CRM could not be reached. Check your connection and try again.");
  throw new Error(messageOf(data) ?? "We could not sign you in with this link. Please sign in again.");
}

export class NotStaffError extends Error {}

/**
 * Trades a CRM token for a session on this platform. Throws `NotStaffError`
 * when the CRM account belongs to a client business, so the caller can fall
 * back to the business sign-in.
 */
export async function openSessionFromCrm(crmToken: string): Promise<void> {
  const response = await fetch(`${BASE_URL}/v1/auth/crm/exchange`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ crmToken }),
  });
  const data = (await response.json().catch(() => ({}))) as Record<string, unknown>;
  if (response.status === 403) throw new NotStaffError(messageOf(data) ?? "Not an AOTMS staff account.");
  if (!response.ok || typeof data.tokenHash !== "string") {
    throw new Error(messageOf(data) ?? "Sign-in is unavailable. Try again in a moment.");
  }

  const { error } = await createClient().auth.verifyOtp({
    token_hash: data.tokenHash,
    type: (typeof data.verificationType === "string" ? data.verificationType : "magiclink") as EmailOtpType,
  });
  if (error) throw new Error("Sign-in is unavailable. Try again in a moment.");

  try {
    storeCrmToken(crmToken);
  } catch {
    // Sign-in already succeeded; only the CRM screens need the token.
  }
}

/** Keeps a CRM token in this browser for the CRM screens (Integrations). */
export function storeCrmToken(crmToken: string) {
  clearCrmToken();
  const temporary = document.cookie.split("; ").includes("aotms_session_mode=browser");
  (temporary ? sessionStorage : localStorage).setItem(CRM_TOKEN_KEY, crmToken);
}

export function storedCrmToken(): string | null {
  try {
    return localStorage.getItem(CRM_TOKEN_KEY) || sessionStorage.getItem(CRM_TOKEN_KEY);
  } catch {
    return null;
  }
}

export function clearCrmToken() {
  try {
    localStorage.removeItem(CRM_TOKEN_KEY);
    sessionStorage.removeItem(CRM_TOKEN_KEY);
  } catch {
    // Nothing stored, nothing to clear.
  }
}
