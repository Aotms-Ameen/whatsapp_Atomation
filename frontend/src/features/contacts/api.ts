import { ApiError, request } from "@/lib/api/http";

export { ApiError };

/**
 * The workspace's own contact list.
 *
 * Shapes mirror `ContactView` on the server (`Backend/src/contacts`). Contacts
 * arrive from the WhatsApp webhook, campaign list imports, or this screen.
 */
export interface Contact {
  id: string;
  name: string;
  /** `wa_id` digits with the country code: what Meta addresses. */
  phone: string;
  phoneDisplay: string | null;
  email: string;
  identity: string;
  tags: string[];
  createdAt: string;
  lastSeenAt: string | null;
}

export interface ContactImportReport {
  added: number;
  total: number;
  duplicates: { count: number; phones: string[] };
  invalid: { count: number; rows: { phone: string; reason: string }[] };
}

/** What the add/edit forms send. The server validates every field again. */
export interface ContactDraft {
  name?: string;
  phone?: string;
  email?: string;
  identity?: string;
}

export function fetchContacts(): Promise<{ contacts: Contact[] }> {
  return request<{ contacts: Contact[] }>("/v1/contacts", { method: "GET" });
}

export function createContact(draft: ContactDraft): Promise<{ contact: Contact }> {
  return request<{ contact: Contact }>("/v1/contacts", {
    method: "POST",
    body: JSON.stringify(draft),
  });
}

export function updateContact(
  id: string,
  draft: ContactDraft,
): Promise<{ contact: Contact }> {
  return request<{ contact: Contact }>(`/v1/contacts/${id}`, {
    method: "PATCH",
    body: JSON.stringify(draft),
  });
}

export function deleteContact(id: string): Promise<{ deleted: true }> {
  return request<{ deleted: true }>(`/v1/contacts/${id}`, { method: "DELETE" });
}

/** Import a spreadsheet's rows. Duplicates and invalid rows come back in the report. */
export function importContacts(
  contacts: { name?: string; phone: string; email?: string; identity?: string }[],
): Promise<ContactImportReport> {
  return request<ContactImportReport>("/v1/contacts/import", {
    method: "POST",
    body: JSON.stringify({ contacts }),
  });
}

/** The sentence to show for a failed contact request. */
export function contactErrorMessage(caught: unknown, fallback: string): string {
  if (caught instanceof ApiError) return caught.message || fallback;
  if (caught instanceof Error) return caught.message || fallback;
  return fallback;
}
