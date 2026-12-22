import { ApiError, request } from "@/lib/api/http";
import { emitContactsChanged } from "@/lib/contacts-sync";

export { ApiError };

/**
 * The workspace's own contact list.
 *
 * Shapes mirror `ContactView` on the server (`Backend/src/contacts`). Contacts
 * arrive from the WhatsApp webhook, campaign list imports, or this screen.
 * Every write broadcasts a change so an open Inbox refreshes its contact
 * suggestions and recommended list immediately.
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

/** What the address-book form sends. The server validates every field again. */
export interface ContactDraft {
  name?: string;
  phone?: string;
  email?: string;
  tags?: string[];
}

/** One spreadsheet row as the import endpoint reads it. */
export interface ContactImportRow {
  name?: string;
  phone: string;
  email?: string;
  tags?: string[];
}

export function fetchContacts(): Promise<{ contacts: Contact[] }> {
  return request<{ contacts: Contact[] }>("/v1/contacts", { method: "GET" });
}

export async function createContact(draft: ContactDraft): Promise<{ contact: Contact }> {
  const result = await request<{ contact: Contact }>("/v1/contacts", {
    method: "POST",
    body: JSON.stringify(draft),
  });

  emitContactsChanged("contacts:create");
  return result;
}

export async function updateContact(
  id: string,
  draft: ContactDraft,
): Promise<{ contact: Contact }> {
  const result = await request<{ contact: Contact }>(`/v1/contacts/${id}`, {
    method: "PATCH",
    body: JSON.stringify(draft),
  });

  emitContactsChanged("contacts:update");
  return result;
}

export async function deleteContact(id: string): Promise<{ deleted: true }> {
  const result = await request<{ deleted: true }>(`/v1/contacts/${id}`, {
    method: "DELETE",
  });

  emitContactsChanged("contacts:delete");
  return result;
}

/** Import a spreadsheet's rows. Duplicates and invalid rows come back in the report. */
export async function importContacts(
  contacts: ContactImportRow[],
): Promise<ContactImportReport> {
  const result = await request<ContactImportReport>("/v1/contacts/import", {
    method: "POST",
    body: JSON.stringify({ contacts }),
  });

  emitContactsChanged("contacts:import");
  return result;
}

/** The sentence to show for a failed contact request. */
export function contactErrorMessage(caught: unknown, fallback: string): string {
  if (caught instanceof ApiError) return caught.message || fallback;
  if (caught instanceof Error) return caught.message || fallback;
  return fallback;
}
