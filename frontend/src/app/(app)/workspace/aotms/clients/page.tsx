import { WorkspaceDirectory } from "@/features/aotms-crm/workspace-directory";
import { Suspense } from "react";
import type { Metadata } from "next";

import { PageHeader } from "@/components/workspace/page-header";
import { getNavItem } from "@/config/workspace-nav";
import { ClientAccountsView } from "@/features/aotms-crm/client-accounts/client-accounts-view";
import { CrmOnly } from "@/features/aotms-crm/crm-only";

const nav = getNavItem("/workspace/aotms/clients");

export const metadata: Metadata = { title: nav.title };

/**
 * AOTMS's client businesses, their employees and packages, read live from the
 * CRM with the staff member's CRM token. The CRM decides who may open it.
 */
export default function ClientAccountsPage() {
  return (
    <div className="space-y-6">
      <PageHeader
        description="Clients, employees and packages. Assign a plan to a whole client or to one account."
        eyebrow={nav.group}
        title={nav.title}
      />
      <CrmOnly>
        <WorkspaceDirectory />
        <Suspense fallback={null}>
          <ClientAccountsView />
        </Suspense>
      </CrmOnly>
    </div>
  );
}
