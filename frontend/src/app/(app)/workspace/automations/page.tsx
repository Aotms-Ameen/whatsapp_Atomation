import type { Metadata } from "next";

import { PageHeader } from "@/components/workspace/page-header";
import { getNavItem } from "@/config/workspace-nav";
import { AutomationsView } from "@/features/automations/components/automations-view";

const nav = getNavItem("/workspace/automations");

export const metadata: Metadata = { title: nav.title };

export default function AutomationsPage() {
  return (
    <div className="space-y-6">
      <PageHeader
        description="Event and schedule based rules that run in-house, not in an external workflow tool. Every job carries your workspace context."
        eyebrow={nav.group}
        title={nav.title}
      />

      <AutomationsView />
    </div>
  );
}
