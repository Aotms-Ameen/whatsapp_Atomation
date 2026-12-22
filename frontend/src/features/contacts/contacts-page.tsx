"use client";

import * as React from "react";
import {
  BookUser,
  ChevronLeft,
  ChevronRight,
  Download,
  FileSpreadsheet,
  HelpCircle,
  Loader2,
  Mail,
  MessageCircle as WhatsApp,
  Pencil,
  Phone,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  X,
} from "lucide-react";

import { Button } from "@/components/ui/button";
import { useToast } from "@/components/ui/toast";
import { useAccess } from "@/components/workspace/access-provider";
import { EmptyState } from "@/components/workspace/empty-state";
import { PageHeader } from "@/components/workspace/page-header";
import { getNavItem } from "@/config/workspace-nav";
import { cn } from "@/lib/utils";

import {
  contactErrorMessage,
  deleteContact,
  fetchContacts,
  type Contact,
} from "./api";
import { ContactFormDialog, ImportContactsDialog } from "./contact-dialogs";
import {
  filterContacts,
  formatPhone,
  isAllSelected,
  isSomeSelected,
  pruneSelection,
  setPageSelected,
  toCsv,
  toWaId,
  toggleSelection,
} from "./contacts-logic";
import ContactsTour, { type TourStep } from "./contacts-tour";
import { CONTACT_TEMPLATE_CSV, downloadTextFile } from "./download";

const nav = getNavItem("/workspace/contacts");

const TOUR_SEEN_KEY = "aotms_workspace_contacts_tour_seen_v1";
const ITEMS_PER_PAGE = 12;

/**
 * The workspace contact list: the same audience the campaign builder reads
 * from. Reads are open to every member with the Contacts module; writes are
 * limited to owners, admins and managers, matching the API's role gate.
 */
export function ContactsPage() {
  const toast = useToast();
  const { role } = useAccess();

  // While access is still in flight the controls stay visible; the API is the
  // real gate and a button that flashes away is worse than a 403 toast.
  const canWrite =
    role === null ||
    role === "OWNER" ||
    role === "ADMIN" ||
    role === "MANAGER";

  const [contacts, setContacts] = React.useState<Contact[] | null>(null);
  const [loading, setLoading] = React.useState(true);
  const [refreshing, setRefreshing] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [attempt, setAttempt] = React.useState(0);

  const [searchQuery, setSearchQuery] = React.useState("");
  const [currentPage, setCurrentPage] = React.useState(1);
  const [selectedIds, setSelectedIds] = React.useState<Set<string>>(() => new Set());
  const [bulkDeleting, setBulkDeleting] = React.useState(false);

  const [tourOpen, setTourOpen] = React.useState(false);
  const [addOpen, setAddOpen] = React.useState(false);
  const [editing, setEditing] = React.useState<Contact | null>(null);
  const [importOpen, setImportOpen] = React.useState(false);

  const selectAllRef = React.useRef<HTMLInputElement>(null);

  React.useEffect(() => {
    let active = true;

    fetchContacts()
      .then((next) => {
        if (!active) return;
        setContacts(next.contacts);
        setError(null);
        setSelectedIds((previous) => {
          const pruned = pruneSelection(
            previous,
            next.contacts.map((contact) => contact.id),
          );
          return pruned.size === previous.size ? previous : pruned;
        });
      })
      .catch((caught: unknown) => {
        if (!active) return;
        setError(readError(caught));
      })
      .finally(() => {
        if (!active) return;
        setLoading(false);
        setRefreshing(false);
      });

    return () => {
      active = false;
    };
  }, [attempt]);

  function reload(options: { quiet?: boolean } = {}) {
    if (!options.quiet) setLoading(true);
    setRefreshing(true);
    setError(null);
    setAttempt((count) => count + 1);
  }

  // First visit: open the guided tour once the initial load settles.
  React.useEffect(() => {
    if (loading) return undefined;
    try {
      if (window.localStorage.getItem(TOUR_SEEN_KEY)) return undefined;
    } catch {
      return undefined;
    }
    const timer = window.setTimeout(() => {
      try {
        if (window.localStorage.getItem(TOUR_SEEN_KEY)) return;
      } catch {
        return;
      }
      setTourOpen(true);
    }, 350);
    return () => window.clearTimeout(timer);
  }, [loading]);

  const closeTour = React.useCallback(() => {
    setTourOpen(false);
    try {
      window.localStorage.setItem(TOUR_SEEN_KEY, "1");
    } catch {
      // Storage can be off (private mode); the tour still closes for this visit.
    }
  }, []);

  const filtered = React.useMemo(
    () => filterContacts(contacts ?? [], searchQuery),
    [contacts, searchQuery],
  );

  const totalPages = Math.max(1, Math.ceil(filtered.length / ITEMS_PER_PAGE));
  const page = Math.min(currentPage, totalPages);
  const paginated = filtered.slice(
    (page - 1) * ITEMS_PER_PAGE,
    page * ITEMS_PER_PAGE,
  );
  const pageIds = paginated.map((contact) => contact.id);
  const allOnPageSelected = isAllSelected(selectedIds, pageIds);
  const someOnPageSelected = isSomeSelected(selectedIds, pageIds);

  React.useEffect(() => {
    if (selectAllRef.current) {
      selectAllRef.current.indeterminate = someOnPageSelected;
    }
  }, [someOnPageSelected]);

  const tourSteps = React.useMemo<TourStep[]>(
    () => [
      {
        id: "header-actions",
        title: "Add or import contacts",
        body: canWrite
          ? "Download the CSV template, import a whole sheet, or add one contact by hand."
          : "Reopen this tour any time from here.",
      },
      {
        id: "filters",
        title: "Find a contact fast",
        body: "Search by name, phone, email or identity, or refresh the list from the API.",
      },
      {
        id: "grid",
        title: "Your contact list",
        body: "Every contact this workspace can message. Tick the checkboxes to export or delete several at once.",
      },
      {
        id: "card-actions",
        title: "Contact actions",
        body: "Edit the profile, open a WhatsApp chat, start a call, or delete this contact.",
      },
      {
        id: "pagination",
        title: "Page controls",
        body: "Use Previous and Next to browse the list, 12 contacts at a time.",
      },
    ],
    [canWrite],
  );

  function handleSearchChange(value: string) {
    setSearchQuery(value);
    setCurrentPage(1);
    setSelectedIds((previous) => (previous.size ? new Set() : previous));
  }

  function handleToggleContact(id: string) {
    setSelectedIds((previous) => toggleSelection(previous, id));
  }

  function handleSelectPage(checked: boolean) {
    setSelectedIds((previous) => setPageSelected(previous, pageIds, checked));
  }

  function handleDownloadTemplate() {
    downloadTextFile("contacts_template.csv", CONTACT_TEMPLATE_CSV);
    toast.push({
      title: "Template downloaded",
      description: "Columns: First name, Phone, Email, Identity.",
      tone: "success",
    });
  }

  function handleExportSelected() {
    const rows = (contacts ?? []).filter((contact) => selectedIds.has(contact.id));
    if (rows.length === 0) return;

    downloadTextFile(
      "contacts_selected.csv",
      toCsv(
        rows.map((contact) => ({
          name: contact.name,
          phone: contact.phone,
          email: contact.email,
          identity: contact.identity,
          segment: "",
        })),
      ),
    );
    toast.push({
      title: `Exported ${rows.length} contact${rows.length === 1 ? "" : "s"}.`,
      description: "Saved as contacts_selected.csv.",
      tone: "success",
    });
  }

  async function handleDelete(contact: Contact) {
    if (!canWrite) return;
    const label = contact.name || formatPhone(contact.phone);

    if (
      !window.confirm(
        `Delete ${label}? This cannot be undone.\n\nA contact with conversations or campaign history cannot be deleted.`,
      )
    ) {
      return;
    }

    try {
      await deleteContact(contact.id);
      setContacts((previous) =>
        previous ? previous.filter((item) => item.id !== contact.id) : previous,
      );
      setSelectedIds((previous) => {
        if (!previous.has(contact.id)) return previous;
        const next = new Set(previous);
        next.delete(contact.id);
        return next;
      });
      toast.push({ title: `“${label}” deleted.`, tone: "success" });
      reload({ quiet: true });
    } catch (caught) {
      const message = contactErrorMessage(caught, "The contact could not be deleted.");
      toast.push({ title: "Contact not deleted", description: message, tone: "error" });
    }
  }

  async function handleBulkDelete() {
    if (!canWrite || bulkDeleting || selectedIds.size === 0) return;

    const ids = Array.from(selectedIds);
    if (
      !window.confirm(
        `Delete ${ids.length} selected contact${ids.length === 1 ? "" : "s"}? This cannot be undone.\n\nContacts with conversations or campaign history are kept.`,
      )
    ) {
      return;
    }

    setBulkDeleting(true);
    const failed: { id: string; message: string }[] = [];
    let deleted = 0;

    for (const id of ids) {
      try {
        await deleteContact(id);
        deleted += 1;
      } catch (caught) {
        failed.push({
          id,
          message: contactErrorMessage(caught, "Delete failed."),
        });
      }
    }

    setSelectedIds(new Set(failed.map((entry) => entry.id)));
    setBulkDeleting(false);

    if (failed.length === 0) {
      toast.push({
        title: `Deleted ${deleted} contact${deleted === 1 ? "" : "s"}.`,
        tone: "success",
      });
    } else {
      toast.push({
        title: `Deleted ${deleted} of ${ids.length} contacts.`,
        description: `${failed.length} kept — ${failed[0].message}`,
        tone: "error",
      });
    }

    reload({ quiet: true });
  }

  const countLabel = contacts
    ? filtered.length === contacts.length
      ? `${contacts.length} contact${contacts.length === 1 ? "" : "s"}`
      : `${filtered.length} of ${contacts.length} contacts`
    : "Loading…";

  return (
    <div className="space-y-5">
      <PageHeader
        actions={
          <div className="flex flex-wrap items-center gap-2" data-tour="header-actions">
            {canWrite ? (
              <>
                <Button onClick={handleDownloadTemplate} size="sm" type="button" variant="outline">
                  <Download />
                  Template
                </Button>
                <Button
                  onClick={() => setImportOpen(true)}
                  size="sm"
                  type="button"
                  variant="outline"
                >
                  <FileSpreadsheet />
                  Import CSV
                </Button>
                <Button
                  onClick={() => setAddOpen(true)}
                  size="sm"
                  type="button"
                  variant="brand"
                >
                  <Plus />
                  Add contact
                </Button>
              </>
            ) : null}
            <Button
              onClick={() => setTourOpen(true)}
              size="sm"
              title="Show the guided tour"
              type="button"
              variant="ghost"
            >
              <HelpCircle />
              Tour
            </Button>
          </div>
        }
        description="Import, search and manage the numbers this workspace can message. Contacts from WhatsApp chats and campaign imports land in the same list."
        eyebrow={nav.group}
        title={nav.title}
      />

      {role !== null && !canWrite ? (
        <p className="rounded-lg border border-border bg-card px-3 py-2 text-[12.5px] leading-relaxed text-muted-foreground">
          You can view and export contacts. Adding, editing and deleting is limited
          to owners, admins and managers.
        </p>
      ) : null}

      <div
        className="flex flex-col gap-3 rounded-xl border border-border bg-card p-3 sm:flex-row sm:items-center sm:justify-between"
        data-tour="filters"
      >
        <div className="relative w-full sm:max-w-sm">
          <Search
            aria-hidden="true"
            className="pointer-events-none absolute top-1/2 left-3 size-3.5 -translate-y-1/2 text-muted-foreground"
          />
          <input
            aria-label="Search contacts"
            className="h-9 w-full rounded-lg border border-border bg-background pr-8 pl-9 text-[13px] text-foreground placeholder:text-muted-foreground focus:border-brand focus:ring-2 focus:ring-brand/20 focus:outline-none"
            onChange={(event) => handleSearchChange(event.target.value)}
            placeholder="Search name, phone, email, identity…"
            type="text"
            value={searchQuery}
          />
          {searchQuery ? (
            <button
              aria-label="Clear search"
              className="absolute top-1/2 right-2 grid size-6 -translate-y-1/2 cursor-pointer place-items-center rounded-md text-muted-foreground hover:bg-accent hover:text-foreground"
              onClick={() => handleSearchChange("")}
              type="button"
            >
              <X className="size-3.5" />
            </button>
          ) : null}
        </div>

        <div className="flex items-center justify-between gap-3 sm:justify-end">
          <span aria-live="polite" className="text-[12px] text-muted-foreground">
            {countLabel}
          </span>
          <Button
            disabled={loading || refreshing}
            onClick={() => reload()}
            size="sm"
            type="button"
            variant="outline"
          >
            <RefreshCw className={cn((loading || refreshing) && "animate-spin")} />
            Refresh
          </Button>
        </div>
      </div>

      {error ? (
        <div className="rounded-lg border border-destructive/35 bg-destructive/5 px-3 py-2.5">
          <p className="text-[12.5px] leading-relaxed text-foreground" role="alert">
            {error}
          </p>
          <Button
            className="mt-2"
            onClick={() => reload()}
            size="sm"
            type="button"
            variant="outline"
          >
            <RefreshCw />
            Try again
          </Button>
        </div>
      ) : null}

      {loading && contacts === null ? (
        <div className="grid h-56 place-items-center rounded-xl border border-border bg-card">
          <Loader2 className="size-5 animate-spin text-muted-foreground" />
        </div>
      ) : contacts === null ? null : contacts.length === 0 ? (
        <EmptyState
          action={
            canWrite ? (
              <div className="flex flex-wrap justify-center gap-2">
                <Button onClick={() => setAddOpen(true)} type="button" variant="brand">
                  <Plus />
                  Add contact
                </Button>
                <Button
                  onClick={() => setImportOpen(true)}
                  type="button"
                  variant="outline"
                >
                  <FileSpreadsheet />
                  Import CSV
                </Button>
              </div>
            ) : undefined
          }
          description="Add one by hand, or import a CSV with First name, Phone, Email and Identity columns. Contacts from WhatsApp chats also appear here automatically."
          icon={BookUser}
          title="No contacts yet"
        />
      ) : filtered.length === 0 ? (
        <EmptyState
          action={
            <Button
              onClick={() => handleSearchChange("")}
              size="sm"
              type="button"
              variant="outline"
            >
              Clear search
            </Button>
          }
          description={`No contact matches “${searchQuery}”. Try a name, phone, email or identity.`}
          icon={Search}
          title="No matching contacts"
        />
      ) : (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-card px-3 py-2">
            <label className="flex cursor-pointer items-center gap-2 py-1 text-xs text-muted-foreground select-none">
              <input
                aria-label="Select all contacts on this page"
                checked={allOnPageSelected}
                className="size-4 cursor-pointer rounded border-border accent-brand"
                onChange={(event) => handleSelectPage(event.target.checked)}
                ref={selectAllRef}
                type="checkbox"
              />
              <span>Select page ({pageIds.length})</span>
            </label>

            {selectedIds.size > 0 ? (
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-xs font-medium text-foreground">
                  {selectedIds.size} selected
                </span>
                <Button
                  onClick={handleExportSelected}
                  size="sm"
                  type="button"
                  variant="outline"
                >
                  <Download />
                  Export CSV
                </Button>
                {canWrite ? (
                  <Button
                    disabled={bulkDeleting}
                    onClick={() => void handleBulkDelete()}
                    size="sm"
                    type="button"
                    variant="destructive"
                  >
                    {bulkDeleting ? <Loader2 className="animate-spin" /> : <Trash2 />}
                    {bulkDeleting ? "Deleting…" : "Delete selected"}
                  </Button>
                ) : null}
                <button
                  className="cursor-pointer px-1.5 py-1 text-xs text-muted-foreground underline underline-offset-2 hover:text-foreground"
                  onClick={() => setSelectedIds(new Set())}
                  type="button"
                >
                  Clear
                </button>
              </div>
            ) : (
              <span className="text-[11.5px] text-muted-foreground">
                Select contacts to export or delete in bulk
              </span>
            )}
          </div>

          <div
            className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4"
            data-tour="grid"
          >
            {paginated.map((contact, index) => {
              const displayName = contact.name || formatPhone(contact.phone);
              const initials = contact.name.trim() ? initialsOf(contact.name) : "WA";
              const phone = toWaId(contact.phone);

              return (
                <article
                  className="flex flex-col justify-between gap-3 rounded-xl border border-border bg-card p-4 transition-shadow hover:shadow-md"
                  key={contact.id}
                >
                  <div className="space-y-3">
                    <div className="flex items-start justify-between gap-2">
                      <span
                        aria-hidden="true"
                        className="grid size-9 shrink-0 place-items-center rounded-xl bg-brand-soft text-sm font-semibold text-brand"
                      >
                        {initials}
                      </span>
                      <div className="flex min-w-0 items-center gap-1.5">
                        <span className="max-w-35 truncate rounded-md border border-border bg-secondary px-2 py-0.5 font-mono text-[10px] text-muted-foreground">
                          {contact.identity || "General"}
                        </span>
                        <label
                          className="-m-1 flex cursor-pointer items-center p-1"
                          title={`Select ${displayName}`}
                        >
                          <input
                            aria-label={`Select ${displayName}`}
                            checked={selectedIds.has(contact.id)}
                            className="size-4 cursor-pointer rounded border-border accent-brand"
                            onChange={() => handleToggleContact(contact.id)}
                            type="checkbox"
                          />
                        </label>
                      </div>
                    </div>

                    <div className="min-w-0">
                      <h3 className="truncate text-sm font-semibold text-foreground">
                        {displayName}
                      </h3>
                      <p className="mt-0.5 text-[11px] text-muted-foreground">
                        Added {dateLabel(contact.createdAt)}
                      </p>
                    </div>

                    <div className="space-y-1 font-mono text-[11.5px]">
                      <p className="flex items-center gap-1.5 text-foreground">
                        <Phone aria-hidden="true" className="size-3 shrink-0 text-whatsapp" />
                        <span>{formatPhone(contact.phone)}</span>
                      </p>
                      {contact.email ? (
                        <p className="flex items-center gap-1.5 text-muted-foreground">
                          <Mail aria-hidden="true" className="size-3 shrink-0" />
                          <span className="truncate">{contact.email}</span>
                        </p>
                      ) : null}
                    </div>
                  </div>

                  <div
                    className="flex items-center justify-between gap-1.5 border-t border-border pt-2.5"
                    data-tour={index === 0 ? "card-actions" : undefined}
                  >
                    {canWrite ? (
                      <Button
                        className="flex-1"
                        onClick={() => setEditing(contact)}
                        size="sm"
                        title="Edit contact"
                        type="button"
                        variant="outline"
                      >
                        <Pencil />
                        Edit
                      </Button>
                    ) : (
                      <span className="flex-1" />
                    )}
                    <Button asChild size="sm" title="Chat on WhatsApp" variant="ghost">
                      <a
                        aria-label={`Chat with ${displayName} on WhatsApp`}
                        href={`https://wa.me/${phone}`}
                        rel="noreferrer"
                        target="_blank"
                      >
                        <WhatsApp />
                      </a>
                    </Button>
                    <Button asChild size="sm" title="Call" variant="ghost">
                      <a aria-label={`Call ${displayName}`} href={`tel:+${phone}`}>
                        <Phone />
                      </a>
                    </Button>
                    {canWrite ? (
                      <Button
                        aria-label={`Delete ${displayName}`}
                        className="text-muted-foreground hover:text-destructive"
                        onClick={() => void handleDelete(contact)}
                        size="sm"
                        title="Delete contact"
                        type="button"
                        variant="ghost"
                      >
                        <Trash2 />
                      </Button>
                    ) : null}
                  </div>
                </article>
              );
            })}
          </div>

          <div
            className="flex flex-col items-center justify-between gap-3 rounded-xl border border-border bg-card px-3.5 py-3 sm:flex-row"
            data-tour="pagination"
          >
            <p className="text-xs text-muted-foreground">
              Showing{" "}
              <span className="font-medium text-foreground">
                {(page - 1) * ITEMS_PER_PAGE + 1}
              </span>{" "}
              to{" "}
              <span className="font-medium text-foreground">
                {Math.min(page * ITEMS_PER_PAGE, filtered.length)}
              </span>{" "}
              of <span className="font-medium text-foreground">{filtered.length}</span>{" "}
              contact{filtered.length === 1 ? "" : "s"}
            </p>

            <div className="flex items-center gap-1.5">
              <Button
                disabled={page <= 1}
                onClick={() => setCurrentPage(Math.max(1, page - 1))}
                size="sm"
                type="button"
                variant="outline"
              >
                <ChevronLeft />
                Previous
              </Button>
              <span className="rounded-md bg-secondary px-2.5 py-1.5 font-mono text-xs text-foreground">
                Page {page} of {totalPages}
              </span>
              <Button
                disabled={page >= totalPages}
                onClick={() => setCurrentPage(Math.min(totalPages, page + 1))}
                size="sm"
                type="button"
                variant="outline"
              >
                Next
                <ChevronRight />
              </Button>
            </div>
          </div>
        </div>
      )}

      {addOpen ? (
        <ContactFormDialog
          mode="add"
          onClose={() => setAddOpen(false)}
          onSaved={() => {
            setAddOpen(false);
            reload({ quiet: true });
          }}
        />
      ) : null}

      {editing ? (
        <ContactFormDialog
          contact={editing}
          key={editing.id}
          mode="edit"
          onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null);
            reload({ quiet: true });
          }}
        />
      ) : null}

      {importOpen ? (
        <ImportContactsDialog
          onClose={() => setImportOpen(false)}
          onImported={() => reload({ quiet: true })}
        />
      ) : null}

      {tourOpen ? (
        <ContactsTour onClose={closeTour} steps={tourSteps} />
      ) : null}
    </div>
  );
}

function initialsOf(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return "WA";
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
  return `${words[0][0]}${words[1][0]}`.toUpperCase();
}

function dateLabel(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "—";
  return date.toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

function readError(caught: unknown): string {
  return caught instanceof Error && caught.message
    ? caught.message
    : "The contacts could not be read.";
}
