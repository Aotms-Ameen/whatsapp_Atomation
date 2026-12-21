import type { Metadata } from "next";

import { AuthShell } from "../_components/auth-shell";
import { SsoLanding } from "@/components/auth/sso-landing";

export const metadata: Metadata = {
  title: "Signing in",
  robots: { index: false, follow: false },
};

/** Where the CRM's WhatsApp menu lands: opens the workspace already signed in. */
export default function SsoPage() {
  return (
    <AuthShell>
      <SsoLanding />
    </AuthShell>
  );
}
