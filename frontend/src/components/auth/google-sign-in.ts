"use client";

import { isFramed } from "@/lib/embed";
import { createClient } from "@/lib/supabase/client";

export type GoogleSignInResult =
  | { kind: "redirecting" }
  | { kind: "opened-tab" }
  | { kind: "error"; message: string };

/**
 * Starts "Continue with Google".
 *
 * On a normal page the browser goes to Google and comes back to
 * `redirectTo`. Inside the AOTMS WhatsApp app the page is framed, and Google
 * refuses to show its consent screen in a frame, so the sign-in opens in a new
 * tab instead. The session cookie it sets is shared with the frame (same
 * site), and the frame moves on to `landing` as soon as the person comes back
 * to it.
 *
 * Must be called straight from the click handler: the new tab is opened
 * before the first `await`, while the browser still counts it as the
 * person's own click and does not block it as a pop-up.
 */
export async function startGoogleSignIn(
  redirectTo: string,
  landing: string,
): Promise<GoogleSignInResult> {
  const framed = isFramed();
  const tab = framed ? window.open("about:blank", "_blank") : null;

  const { data, error } = await createClient().auth.signInWithOAuth({
    provider: "google",
    options: { redirectTo, skipBrowserRedirect: framed },
  });

  if (error) {
    tab?.close();
    return { kind: "error", message: error.message };
  }

  if (!framed) return { kind: "redirecting" };

  if (!data?.url) {
    tab?.close();
    return { kind: "error", message: "Google sign-in could not start." };
  }

  if (tab) {
    tab.opener = null;
    tab.location.href = data.url;
  } else {
    return {
      kind: "error",
      message:
        "The browser blocked the Google sign-in tab. Allow pop-ups for this site, or sign in with email.",
    };
  }

  const onReturn = () => {
    window.removeEventListener("focus", onReturn);
    window.location.assign(landing);
  };
  window.addEventListener("focus", onReturn);

  return { kind: "opened-tab" };
}

export const GOOGLE_TAB_NOTICE =
  "Google sign-in opened in a new tab. Finish there, then come back here — this screen continues on its own.";
