import { CrmOnly } from "@/features/aotms-crm/crm-only";
import View from "@/features/aotms-crm/contacts";

export const metadata = { title: "CRM Contacts" };

export default function Page() {
  return <CrmOnly><View /></CrmOnly>;
}
