import { CrmOnly } from "@/features/aotms-crm/crm-only";
import View from "@/features/aotms-crm/inbox";

export const metadata = { title: "Demo & Team Inbox" };

export default function Page() {
  return <CrmOnly><View /></CrmOnly>;
}
