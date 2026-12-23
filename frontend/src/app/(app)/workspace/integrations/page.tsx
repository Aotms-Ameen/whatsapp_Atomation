import type { Metadata } from "next";

import { PageHeader } from "@/components/workspace/page-header";
import { getNavItem } from "@/config/workspace-nav";
import { IntegrationsView } from "@/features/aotms-crm/integrations/integrations-view";

const nav = getNavItem("/workspace/integrations");

export const metadata: Metadata = { title: nav.title };

/** CRM lead sources, read live with the signed-in user's CRM token. */
export default function IntegrationsPage() {
  return (
    <div className="space-y-6">
      <PageHeader
        description="CRM lead sources: Google Sheets, Facebook lead forms, JustDial, 99acres and more. Their leads appear as campaigns."
        eyebrow={nav.group}
        title={nav.title}
      />
      <IntegrationsView />
    </div>
  );
}
