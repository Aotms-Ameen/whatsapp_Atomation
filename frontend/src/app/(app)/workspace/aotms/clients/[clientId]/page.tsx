import type { Metadata } from "next";

import { ClientDetailView } from "@/features/aotms-crm/client-accounts/client-detail-view";
import { CrmOnly } from "@/features/aotms-crm/crm-only";

export const metadata: Metadata = { title: "Client" };

/** The id exists only at request time and the data needs the browser's CRM token. */
export const instant = false;

export default async function ClientDetailPage({ params }: { params: Promise<{ clientId: string }> }) {
  const { clientId } = await params;
  return (
    <CrmOnly>
      <ClientDetailView clientId={clientId} />
    </CrmOnly>
  );
}
