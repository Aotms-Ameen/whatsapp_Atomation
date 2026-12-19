import type { Metadata } from "next";

import { PageHeader } from "@/components/workspace/page-header";
import { getNavItem } from "@/config/workspace-nav";
import { CrmOnly } from "@/features/aotms-crm/crm-only";
import { IntegrationsView } from "@/features/aotms-crm/integrations/integrations-view";

const nav = getNavItem("/workspace/aotms/integrations");

export const metadata: Metadata = { title: nav.title };

/** AOTMS's lead sources in the CRM, read live with the staff member's CRM token. */
export default function IntegrationsPage() {
  return (
    <div className="space-y-6">
      <PageHeader
        description="AOTMS's lead sources: Google Sheets, Facebook lead forms, JustDial, 99acres and more. Their leads appear as campaigns in Blasting."
        eyebrow={nav.group}
        title={nav.title}
      />
      <CrmOnly>
        <IntegrationsView />
      </CrmOnly>
    </div>
  );
}
