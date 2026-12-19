import type { Metadata } from "next";

import { PageHeader } from "@/components/workspace/page-header";
import { getNavItem } from "@/config/workspace-nav";
import { BlastingView } from "@/features/aotms-crm/blasting-view";
import { CrmOnly } from "@/features/aotms-crm/crm-only";

const nav = getNavItem("/workspace/aotms/blasting");

export const metadata: Metadata = { title: nav.title };

/**
 * Thin server shell. AOTMS's campaigns live in the CRM and are read with the
 * staff member's CRM token, which only the browser holds.
 */
export default function BlastingPage() {
  return (
    <div className="space-y-6">
      <PageHeader
        description="Send an approved WhatsApp template to AOTMS's CRM, Meta and uploaded campaigns, from AOTMS's own number."
        eyebrow={nav.group}
        title={nav.title}
      />
      <CrmOnly>
        <BlastingView />
      </CrmOnly>
    </div>
  );
}
