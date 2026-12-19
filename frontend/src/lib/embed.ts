/**
 * Embedded mode: the workspace running inside the AOTMS WhatsApp app
 * (whatsapp.aotms.com), which opens these screens in a frame under its own
 * menu. That app already has its own Inbox, Contacts and Blasting screens, so
 * in a frame this workspace shows only the page itself: no sidebar and no top
 * bar of its own.
 *
 * The browser decides who may frame us (`frame-ancestors` in next.config.ts);
 * this file only answers "am I framed?" and "may I tell this parent where I
 * am?".
 */

/** Set on <html> before first paint when the page is framed. */
export const EMBED_ATTRIBUTE = "data-embed";

/** The message a framed page sends its parent after every navigation. */
export const EMBED_PATH_MESSAGE = "aotms-automation:path";

/**
 * Business sign-in on whatsapp.aotms.com (see /embed/auth).
 *
 * The parent loads /embed/auth in a hidden frame, waits for READY, then sends
 * one AUTH request (`op`: "sign-in", "session" or "sign-out", plus an `id`)
 * and gets one RESULT with the same `id`. The session is written here, on this
 * site's own cookies, so the workspace frames that follow are already signed in.
 */
export const EMBED_AUTH_READY = "aotms-automation:auth-ready";
export const EMBED_AUTH_REQUEST = "aotms-automation:auth";
export const EMBED_AUTH_RESULT = "aotms-automation:auth-result";

/**
 * Runs inline in <head>, before React, so the chrome is hidden on the first
 * paint instead of flashing in and out. Kept tiny and dependency-free.
 */
export const EMBED_BOOT_SCRIPT = `try{if(window.self!==window.top){document.documentElement.setAttribute("${EMBED_ATTRIBUTE}","1")}}catch(e){document.documentElement.setAttribute("${EMBED_ATTRIBUTE}","1")}`;

export function isFramed(): boolean {
  if (typeof window === "undefined") return false;
  try {
    return window.self !== window.top;
  } catch {
    // A cross-origin parent can make the comparison itself throw.
    return true;
  }
}

/** Extra parent origins, comma separated, for a deployment outside aotms.com. */
const EXTRA_PARENTS = (process.env.NEXT_PUBLIC_EMBED_PARENT_ORIGINS ?? "")
  .split(",")
  .map((value) => value.trim().replace(/\/+$/, ""))
  .filter(Boolean);

/** aotms.com and its subdomains over https, plus any configured origin. */
export function isAllowedParentOrigin(origin: string): boolean {
  if (EXTRA_PARENTS.includes(origin)) return true;
  try {
    const url = new URL(origin);
    if (url.protocol !== "https:") return false;
    return url.hostname === "aotms.com" || url.hostname.endsWith(".aotms.com");
  } catch {
    return false;
  }
}

/** The framing page's origin, when the browser tells us and it is allowed. */
export function parentOrigin(): string | null {
  if (!isFramed()) return null;

  const ancestors = window.location.ancestorOrigins;
  const fromAncestors = ancestors && ancestors.length > 0 ? ancestors[0] : null;

  let fromReferrer: string | null = null;
  try {
    fromReferrer = document.referrer ? new URL(document.referrer).origin : null;
  } catch {
    fromReferrer = null;
  }

  const origin = fromAncestors ?? fromReferrer;
  return origin && isAllowedParentOrigin(origin) ? origin : null;
}
