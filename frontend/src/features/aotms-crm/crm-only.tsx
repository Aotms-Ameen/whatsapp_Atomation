"use client";

import type { ReactNode } from "react";
import { Building2, Loader2 } from "lucide-react";

import { useAccess } from "@/components/workspace/access-provider";
import { EmptyState } from "@/components/workspace/empty-state";

/**
 * The AOTMS CRM screens open only in AOTMS's own workspace. The sidebar
 * already hides them elsewhere; this covers a typed or bookmarked address,
 * so a client can never reach AOTMS's campaigns. The CRM itself still checks
 * every request against the staff member's CRM token.
 */
export function CrmOnly({ children }: { children: ReactNode }) {
  const { modules, crmLinked, failed } = useAccess();

  if (modules === null && !failed) {
    return (
      <div className="flex items-center justify-center gap-2 py-16 text-sm text-muted-foreground">
        <Loader2 aria-hidden className="size-4 animate-spin" /> Checking access…
      </div>
    );
  }

  if (!crmLinked) {
    return (
      <EmptyState
        description="This screen is part of AOTMS's own CRM and is not available in this workspace."
        icon={Building2}
        title="Not available here"
      />
    );
  }

  return <>{children}</>;
}
