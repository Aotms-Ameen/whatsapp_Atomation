import type { Metadata } from "next";

import { CrmOnly } from "@/features/aotms-crm/crm-only";
import { IntegrationSetupView } from "@/features/aotms-crm/integrations/integration-setup-view";

export const metadata: Metadata = { title: "Activate integration" };

export const instant = false;

export default async function IntegrationSetupPage({ params }: { params: Promise<{ type: string }> }) {
  const { type } = await params;
  return (
    <CrmOnly>
      <IntegrationSetupView type={decodeURIComponent(type)} />
    </CrmOnly>
  );
}
