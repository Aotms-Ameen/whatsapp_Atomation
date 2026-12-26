import type { Metadata } from "next";

import { getNavItem } from "@/config/workspace-nav";
import { IntegrationsView } from "@/features/integrations/integrations-view";

const nav = getNavItem("/workspace/apps");

export const metadata: Metadata = { title: nav.title };

/** Standalone Integrations showcase — separate from the AOTMS CRM lead sources. */
export default function IntegrationsAppsPage() {
  return <IntegrationsView />;
}
