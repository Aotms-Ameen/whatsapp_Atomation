import type { Metadata } from "next";

import { ContactsPage } from "@/features/contacts/contacts-page";
import { getNavItem } from "@/config/workspace-nav";

const nav = getNavItem("/workspace/contacts");

export const metadata: Metadata = { title: nav.title };

export default function Page() {
  return <ContactsPage />;
}
