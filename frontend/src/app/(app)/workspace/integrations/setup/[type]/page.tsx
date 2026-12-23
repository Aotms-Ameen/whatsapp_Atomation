import type { Metadata } from "next";

import { IntegrationSetupView } from "@/features/aotms-crm/integrations/integration-setup-view";

export const metadata: Metadata = { title: "Activate integration" };

export const instant = false;

export default async function IntegrationSetupPage({ params }: { params: Promise<{ type: string }> }) {
  const { type } = await params;
  return <IntegrationSetupView type={decodeURIComponent(type)} />;
}
