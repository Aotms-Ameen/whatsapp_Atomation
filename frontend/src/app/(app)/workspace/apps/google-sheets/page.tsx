import type { Metadata } from "next";

import { GoogleSheetsConnectionsView } from "@/features/integrations/google-sheets-connections-view";

export const metadata: Metadata = { title: "Google Sheets" };

/** Google Sheets connections inside the standalone Integrations module. */
export default function GoogleSheetsConnectionsPage() {
  return <GoogleSheetsConnectionsView />;
}
