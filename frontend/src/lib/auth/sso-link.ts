/**
 * Reads a one-time sign-in link from the CRM: `/sso#code=…&next=/path`.
 * The code sits in the fragment, so it never reaches a server log.
 *
 * `next` uses the CRM's own rule (letters, digits, "-" and "/" only), so a
 * crafted link cannot send anyone to another site. The CRM sends "/" for "open
 * WhatsApp", which here is the dashboard rather than the public home page.
 */
const SAFE_NEXT = /^\/[a-z0-9\-/]*$/i;

export function readSsoLink(hash: string): { code: string; next: string } {
  const params = new URLSearchParams(hash.replace(/^#/, ""));
  const next = params.get("next") ?? "/";
  const safe = SAFE_NEXT.test(next) && !next.startsWith("//");
  return {
    code: params.get("code") ?? "",
    next: safe && next !== "/" ? next : "/workspace",
  };
}
