import type { Metadata } from "next";

import { CrmOnly } from "@/features/aotms-crm/crm-only";
import { IntegrationDetailView } from "@/features/aotms-crm/integrations/integration-detail-view";

export const metadata: Metadata = { title: "Integration" };

/** The id exists only at request time and the data needs the browser's CRM token. */
export const instant = false;

export default async function IntegrationDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <CrmOnly>
      <IntegrationDetailView id={id} />
    </CrmOnly>
  );
}
