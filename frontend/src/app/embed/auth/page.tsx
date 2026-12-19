import type { Metadata } from "next";

import { EmbedAuth } from "@/components/embed/embed-auth";

export const metadata: Metadata = {
  title: "Sign-in bridge",
  robots: { index: false, follow: false },
};

/**
 * The business sign-in bridge for whatsapp.aotms.com. It shows nothing: the
 * parent site sends the credentials a business typed into its own login form,
 * and this page signs in here so the workspace frames open signed in. Opened
 * anywhere but in a frame on an allowed aotms.com page, it does nothing.
 */
export default function EmbedAuthPage() {
  return <EmbedAuth />;
}
