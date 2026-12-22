import { Suspense } from "react";
import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { AutomationTimelineOverview } from "@/components/workspace/dashboard/automation-timeline-overview";
import { getSessionUser } from "@/lib/auth/session";

export const metadata: Metadata = { title: "Overview" };

/**
 * Single clean WhatsApp Automation Overview: replaces the previous stacked
 * widgets with the unified warm-stone / charcoal / electric-lime workflow
 * timeline dashboard.
 */
async function Overview() {
  const user = await getSessionUser();
  if (!user) redirect("/login");

  const firstName =
    user.name?.trim().split(/\s+/)[0] || user.email.split("@")[0] || "there";

  return (
    <AutomationTimelineOverview firstName={firstName} userEmail={user.email} />
  );
}

function OverviewSkeleton() {
  return (
    <div
      aria-hidden="true"
      className="h-[640px] animate-pulse rounded-[2rem] bg-muted/70"
    />
  );
}

export default function WorkspaceOverviewPage() {
  return (
    <Suspense fallback={<OverviewSkeleton />}>
      <Overview />
    </Suspense>
  );
}
