import type { Metadata } from "next";

import { PageHeader } from "@/components/workspace/page-header";
import { CrmOnly } from "@/features/aotms-crm/crm-only";
import { MoveNumber } from "@/features/aotms-crm/move-number";

export const metadata: Metadata = { title: "Move number" };

/** Owner-only, reached from Client Accounts; the API checks the owner again. */
export default function MoveNumberPage() {
  return (
    <div className="space-y-6">
      <PageHeader
        description="Bring AOTMS's WhatsApp number and its old chats into this workspace."
        eyebrow="AOTMS CRM"
        title="Move number"
      />
      <CrmOnly>
        <MoveNumber />
      </CrmOnly>
    </div>
  );
}
