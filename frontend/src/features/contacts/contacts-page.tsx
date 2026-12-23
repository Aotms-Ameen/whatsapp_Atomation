"use client";

import * as React from "react";
import Link from "next/link";
import {
  BookUser,
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  Download,
  FileSpreadsheet,
  HelpCircle,
  Inbox,
  Loader2,
  MessageCircle as WhatsApp,
  Pencil,
  Phone,
  Plus,
  RefreshCw,
  Search,
  SlidersHorizontal,
  Trash2,
  X,
} from "lucide-react";

import { Button } from "@/components/ui/button";
import { useToast } from "@/components/ui/toast";
import { useAccess } from "@/components/workspace/access-provider";
import { EmptyState } from "@/components/workspace/empty-state";
import { PageHeader } from "@/components/workspace/page-header";
import { getNavItem } from "@/config/workspace-nav";
import { subscribeContactsChanged } from "@/lib/contacts-sync";
import { cn } from "@/lib/utils";

import {
  contactErrorMessage,
  deleteContact,
  fetchContacts,
  type Contact,
} from "./api";
import { ContactDrawer, ImportContactsDrawer } from "./contact-drawer";
import {
  collectLabels,
  displayName,
  filterContacts,
  formatPhone,
  groupContacts,
  hasContactFilters,
  initialsOf,
  isLegacyLabel,
  labelsOf,
  toCsv,
  type AddedFilter,
  type ContactFilterOptions,
  type EmailFilter,
  type LastSeenFilter,
} from "./contacts-logic";
import ContactsGuide, {
  ADDRESS_BOOK_GUIDE_STEPS,
  type GuideStep,
} from "./contacts-guide";
import { downloadTextFile } from "./download";

const nav = getNavItem("/workspace/contacts");

const GUIDE_SEEN_KEY = "aotms_workspace_contacts_guide_v1";

type FormState = { mode: "add" } | { mode: "edit"; contact: Contact } | null;

/**
 * The workspace address book: a split-pane directory with labels, a contact
 * card and a slide-over form. Deliberately separate from the AOTMS CRM
 * contacts screen. Reads are open to every member with Contacts; writes are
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
  const [labelFilter, setLabelFilter] = React.useState("");
  const [emailFilter, setEmailFilter] = React.useState<EmailFilter>("any");
  const [addedFilter, setAddedFilter] = React.useState<AddedFilter>("any");
  const [lastSeenFilter, setLastSeenFilter] = React.useState<LastSeenFilter>("any");
  const [filtersOpen, setFiltersOpen] = React.useState(false);
  const [selectedId, setSelectedId] = React.useState<string | null>(null);

  const [form, setForm] = React.useState<FormState>(null);
  const [importOpen, setImportOpen] = React.useState(false);
  const [guideOpen, setGuideOpen] = React.useState(false);
  const [deletingId, setDeletingId] = React.useState<string | null>(null);

  const reload = React.useCallback((options: { quiet?: boolean } = {}) => {
    if (!options.quiet) setLoading(true);
    setRefreshing(true);
    setError(null);
    setAttempt((count) => count + 1);
  }, []);

  React.useEffect(() => {
    let active = true;

    fetchContacts()
      .then((next) => {
        if (!active) return;
        setContacts(next.contacts);
        setError(null);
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

  // Refresh when contacts are saved anywhere (this tab, another tab, or when
  // the window regains focus), so the directory never drifts.
  React.useEffect(
    () => subscribeContactsChanged(() => reload({ quiet: true })),
    [reload],
  );

  // First visit: open the tips once the initial load settles.
  React.useEffect(() => {
    if (loading) return undefined;
    try {
      if (window.localStorage.getItem(GUIDE_SEEN_KEY)) return undefined;
    } catch {
      return undefined;
    }
    const timer = window.setTimeout(() => {
      try {
        if (window.localStorage.getItem(GUIDE_SEEN_KEY)) return;
      } catch {
        return;
      }
      setGuideOpen(true);
    }, 350);
    return () => window.clearTimeout(timer);
  }, [loading]);

  const closeGuide = React.useCallback(() => {
    setGuideOpen(false);
    try {
      window.localStorage.setItem(GUIDE_SEEN_KEY, "1");
    } catch {
      // Storage can be off (private mode); the tips still close for this visit.
    }
  }, []);

  const labels = React.useMemo(() => collectLabels(contacts ?? []), [contacts]);

  const labelCounts = React.useMemo(() => {
    const counts = new Map<string, number>();
    for (const contact of contacts ?? []) {
      for (const tag of contact.tags ?? []) {
        const key = tag.trim().toLowerCase();
        if (!key) continue;
        counts.set(key, (counts.get(key) ?? 0) + 1);
      }
    }
    return counts;
  }, [contacts]);

  // A label filter whose label is gone (last labelled contact deleted or
  // relabelled elsewhere) falls back to "All" instead of an empty list; the
  // canonical spelling from the current labels is what the chips compare to.
  const activeLabelFilter = React.useMemo(() => {
    if (!labelFilter) return "";
    return (
      labels.find(
        (label) => label.toLowerCase() === labelFilter.toLowerCase(),
      ) ?? ""
    );
  }, [labelFilter, labels]);

  const filterOptions = React.useMemo<ContactFilterOptions>(
    () => ({
      email: emailFilter,
      added: addedFilter,
      lastSeen: lastSeenFilter,
    }),
    [emailFilter, addedFilter, lastSeenFilter],
  );

  const extraFiltersActive = hasContactFilters(filterOptions);
  const activeFilterCount =
    (activeLabelFilter ? 1 : 0) +
    (emailFilter !== "any" ? 1 : 0) +
    (addedFilter !== "any" ? 1 : 0) +
    (lastSeenFilter !== "any" ? 1 : 0);

  const filtered = React.useMemo(
    () => filterContacts(contacts ?? [], searchQuery, activeLabelFilter, filterOptions),
    [contacts, searchQuery, activeLabelFilter, filterOptions],
  );

  const activeFilterSummary = [
    activeLabelFilter ? `label ${activeLabelFilter}` : "",
    emailFilter === "with" ? "has email" : emailFilter === "without" ? "no email" : "",
    addedFilter === "7d"
      ? "added in the last 7 days"
      : addedFilter === "30d"
        ? "added in the last 30 days"
        : addedFilter === "90d"
          ? "added in the last 90 days"
          : "",
    lastSeenFilter === "seen"
      ? "seen on WhatsApp"
      : lastSeenFilter === "never"
        ? "never seen on WhatsApp"
        : "",
  ].filter(Boolean);

  const groups = React.useMemo(() => groupContacts(filtered), [filtered]);

  const selected = React.useMemo(
    () => (contacts ?? []).find((contact) => contact.id === selectedId) ?? null,
    [contacts, selectedId],
  );

  const stats = React.useMemo(() => {
    const list = contacts ?? [];
    return {
      total: list.length,
      labelled: list.filter((contact) => labelsOf(contact).length > 0).length,
      labels: labels.length,
    };
  }, [contacts, labels.length]);

  const guideSteps = React.useMemo<GuideStep[]>(
    () =>
      ADDRESS_BOOK_GUIDE_STEPS.map((step, index) =>
        index === 0 && !canWrite
          ? {
              ...step,
              body: "Export whatever the list is currently showing, or reopen these tips from here.",
            }
          : step,
      ),
    [canWrite],
  );

  function clearFilters() {
    setSearchQuery("");
    setLabelFilter("");
    setEmailFilter("any");
    setAddedFilter("any");
    setLastSeenFilter("any");
  }

  function handleSearchChange(value: string) {
    setSearchQuery(value);
  }

  function handleExport() {
    if (filtered.length === 0) return;
    const filename =
      filtered.length === (contacts?.length ?? 0)
        ? "contacts.csv"
        : "contacts-filtered.csv";

    downloadTextFile(
      filename,
      toCsv(
        filtered.map((contact) => ({
          name: contact.name,
          phone: contact.phone,
          email: contact.email,
          tags: labelsOf(contact),
        })),
      ),
    );
    toast.push({
      title: `Exported ${filtered.length} contact${filtered.length === 1 ? "" : "s"}.`,
      description: `Saved as ${filename}.`,
      tone: "success",
    });
  }

  function handleSaved(contact: Contact) {
    setContacts((previous) => {
      if (!previous) return [contact];
      const exists = previous.some((item) => item.id === contact.id);
      return exists
        ? previous.map((item) => (item.id === contact.id ? contact : item))
        : [contact, ...previous];
    });
    setForm(null);
    setSelectedId(contact.id);
  }

  async function handleDelete(contact: Contact) {
    if (!canWrite || deletingId) return;
    const label = displayName(contact);

    if (
      !window.confirm(
        `Delete ${label}? This cannot be undone.\n\nA contact with conversations or campaign history cannot be deleted.`,
      )
    ) {
      return;
    }

    setDeletingId(contact.id);
    try {
      await deleteContact(contact.id);
      setContacts((previous) =>
        previous ? previous.filter((item) => item.id !== contact.id) : previous,
      );
      setSelectedId((previous) => (previous === contact.id ? null : previous));
      toast.push({ title: `“${label}” deleted.`, tone: "success" });
    } catch (caught) {
      const message = contactErrorMessage(caught, "The contact could not be deleted.");
      toast.push({ title: "Contact not deleted", description: message, tone: "error" });
    } finally {
      setDeletingId(null);
    }
  }

  const countLabel = contacts
    ? filtered.length === contacts.length
      ? `${contacts.length} contact${contacts.length === 1 ? "" : "s"}`
      : `${filtered.length} of ${contacts.length} contacts`
    : "Loading…";

  return (
    <div className="space-y-3.5">
      <PageHeader
        actions={
          <div className="flex flex-wrap items-center gap-2" data-tour="address-actions">
            <button
              disabled={filtered.length === 0}
              onClick={handleExport}
              title="Export the contacts currently shown as a CSV file"
              type="button"
              className="dash-glass-btn inline-flex h-8 items-center gap-1.5 rounded-lg px-3 text-[12px] font-medium text-slate-700 transition hover:-translate-y-0.5 hover:text-slate-950 active:scale-95 disabled:pointer-events-none disabled:opacity-45"
            >
              <Download className="size-3.5" />
              Export
            </button>
            {canWrite ? (
              <>
                <button
                  onClick={() => setImportOpen(true)}
                  type="button"
                  className="dash-glass-btn inline-flex h-8 items-center gap-1.5 rounded-lg px-3 text-[12px] font-medium text-slate-700 transition hover:-translate-y-0.5 hover:text-[#3b69c7] active:scale-95"
                >
                  <FileSpreadsheet className="size-3.5" />
                  Import CSV
                </button>
                <button
                  onClick={() => setForm({ mode: "add" })}
                  type="button"
                  className="dash-glass-btn-orange inline-flex h-8 items-center gap-1.5 rounded-lg px-3.5 text-[12px] font-semibold transition hover:-translate-y-0.5 hover:brightness-105 active:scale-95"
                >
                  <Plus className="size-3.5" />
                  Add contact
                </button>
              </>
            ) : null}
            <button
              onClick={() => setGuideOpen(true)}
              title="Show address book tips"
              type="button"
              className="inline-flex h-8 items-center gap-1.5 rounded-lg px-2.5 text-[12px] font-medium text-slate-500 transition hover:bg-slate-100 hover:text-slate-900"
            >
              <HelpCircle className="size-3.5" />
              Guide
            </button>
          </div>
        }
        description="A private address book for the numbers this workspace talks to. Group people with labels, keep emails handy, and jump straight into an Inbox chat."
        eyebrow={nav.group}
        title={nav.title}
      />

      {role !== null && !canWrite ? (
        <p className="rounded-lg border border-border bg-card px-3 py-2 text-[12.5px] leading-relaxed text-muted-foreground">
          You can browse and export the address book. Adding, editing and deleting is
          limited to owners, admins and managers.
        </p>
      ) : null}

      {error ? (
        <div className="flex flex-col gap-2 rounded-lg border border-destructive/35 bg-destructive/5 px-3 py-2.5 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-[12.5px] leading-relaxed text-foreground" role="alert">
            {error}
          </p>
          <Button onClick={() => reload()} size="sm" type="button" variant="outline">
            <RefreshCw />
            Try again
          </Button>
        </div>
      ) : null}

      {loading && contacts === null ? (
        <div
          aria-hidden="true"
          className="dash-glass-card flex h-[calc(100dvh-15rem)] min-h-[420px] max-h-[640px] overflow-hidden rounded-2xl"
        >
          <div className="w-full space-y-3 border-r border-slate-200/80 p-3.5 lg:w-[310px] lg:shrink-0 xl:w-[340px]">
            <div className="h-9 animate-pulse rounded-lg bg-slate-100" />
            <div className="flex gap-2">
              <div className="h-6 w-14 animate-pulse rounded-full bg-slate-100" />
              <div className="h-6 w-20 animate-pulse rounded-full bg-slate-100" />
            </div>
            {[0, 1, 2, 3, 4, 5].map((i) => (
              <div key={i} className="flex items-center gap-3 py-1.5">
                <div className="size-10 shrink-0 animate-pulse rounded-full bg-slate-100" />
                <div className="flex-1 space-y-2">
                  <div className="h-3.5 w-2/3 animate-pulse rounded bg-slate-100" />
                  <div className="h-3 w-1/2 animate-pulse rounded bg-slate-100/70" />
                </div>
              </div>
            ))}
          </div>
          <div className="hidden flex-1 flex-col items-center justify-center gap-4 bg-[#f8fafc] p-8 lg:flex">
            <div className="size-14 animate-pulse rounded-2xl bg-slate-200/70" />
            <div className="h-5 w-48 animate-pulse rounded bg-slate-200/70" />
            <div className="grid w-full max-w-sm grid-cols-3 gap-3">
              {[0, 1, 2].map((i) => (
                <div key={i} className="h-20 animate-pulse rounded-2xl bg-white" />
              ))}
            </div>
          </div>
        </div>
      ) : contacts === null ? null : contacts.length === 0 ? (
        <EmptyState
          action={
            canWrite ? (
              <div className="flex flex-wrap justify-center gap-2">
                <Button onClick={() => setForm({ mode: "add" })} type="button" variant="brand">
                  <Plus />
                  Add contact
                </Button>
                <Button onClick={() => setImportOpen(true)} type="button" variant="outline">
                  <FileSpreadsheet />
                  Import CSV
                </Button>
              </div>
            ) : undefined
          }
          description="Add one by hand or import a CSV with Name, Phone, Email and Labels columns. Contacts from WhatsApp chats and campaign imports also land here."
          icon={BookUser}
          title="Your address book is empty"
        />
      ) : (
        <div className="dash-glass-card overflow-hidden rounded-2xl">
          <div className="flex h-[calc(100dvh-15rem)] min-h-[420px] max-h-[660px]">
            {/* Directory pane */}
            <section
              aria-label="Contact directory"
              className={cn(
                "min-h-0 min-w-0 flex-col border-slate-200/80 bg-white lg:flex lg:w-[310px] lg:shrink-0 lg:border-r xl:w-[340px]",
                selected ? "hidden lg:flex" : "flex",
              )}
            >
              <div className="shrink-0 space-y-2 border-b border-slate-200/80 bg-white/90 p-3 backdrop-blur-md">
                <div className="relative" data-tour="address-search">
                  <Search
                    aria-hidden="true"
                    className="pointer-events-none absolute top-1/2 left-3 size-3.5 -translate-y-1/2 text-slate-400"
                  />
                  <input
                    aria-label="Search contacts"
                    className="h-9 w-full rounded-lg border border-slate-200/85 bg-slate-50/80 pr-8 pl-9 text-[12.5px] text-slate-900 placeholder:text-slate-400 focus:border-[#3b69c7]/60 focus:bg-white focus:ring-[3px] focus:ring-[#3b69c7]/12 focus:outline-none"
                    onChange={(event) => handleSearchChange(event.target.value)}
                    placeholder="Search name, number, email or label…"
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

                {labels.length > 0 ? (
                  <div
                    className="flex items-center gap-1.5 overflow-x-auto pb-0.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
                    data-tour="address-labels"
                  >
                    <FilterChip
                      active={!activeLabelFilter}
                      count={contacts.length}
                      label="All"
                      onClick={() => setLabelFilter("")}
                    />
                    {labels.map((label) => (
                      <FilterChip
                        active={
                          activeLabelFilter.toLowerCase() === label.toLowerCase()
                        }
                        count={labelCounts.get(label.toLowerCase()) ?? 0}
                        key={label}
                        label={label}
                        onClick={() =>
                          setLabelFilter(
                            activeLabelFilter.toLowerCase() === label.toLowerCase()
                              ? ""
                              : label,
                          )
                        }
                      />
                    ))}
                  </div>
                ) : null}

                <div className="flex items-center justify-between gap-2">
                  <p
                    aria-live="polite"
                    className="min-w-0 truncate text-[11.5px] text-muted-foreground"
                    title={activeFilterSummary.join(" · ") || undefined}
                  >
                    {countLabel}
                    {activeFilterSummary.length > 0 ? (
                      <> · {activeFilterSummary.join(" · ")}</>
                    ) : null}
                  </p>
                  <div className="flex shrink-0 items-center gap-2">
                    {refreshing ? (
                      <span className="flex items-center gap-1 text-[10px] text-muted-foreground">
                        <Loader2 aria-hidden="true" className="size-3 animate-spin" />
                        Syncing
                      </span>
                    ) : null}
                    <button
                      aria-expanded={filtersOpen}
                      className={cn(
                        "inline-flex h-7 cursor-pointer items-center gap-1.5 rounded-full border px-2.5 text-[11px] font-medium transition-colors",
                        filtersOpen || activeFilterCount > 0
                          ? "border-[#3b69c7] bg-[#edf4ff] text-[#3b69c7]"
                          : "border-slate-200/80 bg-white text-slate-600 hover:border-blue-300 hover:text-[#3b69c7]",
                      )}
                      data-tour="address-filters"
                      onClick={() => setFiltersOpen((open) => !open)}
                      type="button"
                    >
                      <SlidersHorizontal aria-hidden="true" className="size-3.5" />
                      Filters
                      {activeFilterCount > 0 ? (
                        <span className="grid size-4 place-items-center rounded-full bg-[#3b69c7] font-mono text-[9px] text-white">
                          {activeFilterCount}
                        </span>
                      ) : null}
                    </button>
                  </div>
                </div>

                {filtersOpen ? (
                  <div className="space-y-2.5 rounded-2xl border border-slate-200/80 bg-slate-50/70 p-2.5">
                    <FilterRow label="Email">
                      <OptionChip
                        active={emailFilter === "any"}
                        label="Any"
                        onClick={() => setEmailFilter("any")}
                      />
                      <OptionChip
                        active={emailFilter === "with"}
                        label="With email"
                        onClick={() => setEmailFilter("with")}
                      />
                      <OptionChip
                        active={emailFilter === "without"}
                        label="Without email"
                        onClick={() => setEmailFilter("without")}
                      />
                    </FilterRow>
                    <FilterRow label="Added">
                      <OptionChip
                        active={addedFilter === "any"}
                        label="Any time"
                        onClick={() => setAddedFilter("any")}
                      />
                      <OptionChip
                        active={addedFilter === "7d"}
                        label="7 days"
                        onClick={() => setAddedFilter("7d")}
                      />
                      <OptionChip
                        active={addedFilter === "30d"}
                        label="30 days"
                        onClick={() => setAddedFilter("30d")}
                      />
                      <OptionChip
                        active={addedFilter === "90d"}
                        label="90 days"
                        onClick={() => setAddedFilter("90d")}
                      />
                    </FilterRow>
                    <FilterRow label="Last seen">
                      <OptionChip
                        active={lastSeenFilter === "any"}
                        label="Any"
                        onClick={() => setLastSeenFilter("any")}
                      />
                      <OptionChip
                        active={lastSeenFilter === "seen"}
                        label="Seen"
                        onClick={() => setLastSeenFilter("seen")}
                      />
                      <OptionChip
                        active={lastSeenFilter === "never"}
                        label="Never seen"
                        onClick={() => setLastSeenFilter("never")}
                      />
                    </FilterRow>
                    {activeFilterCount > 0 ? (
                      <button
                        className="cursor-pointer text-[11px] font-medium text-[#3b69c7] hover:underline"
                        onClick={clearFilters}
                        type="button"
                      >
                        Clear all filters
                      </button>
                    ) : null}
                  </div>
                ) : null}
              </div>

              <div className="min-h-0 flex-1 overflow-y-auto" data-tour="address-list">
                {filtered.length === 0 ? (
                  <div className="p-4">
                    <div className="rounded-xl border border-dashed border-border bg-background/60 p-5 text-center">
                      <p className="text-sm font-semibold text-foreground">No matches</p>
                      <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
                        Nothing matches
                        {searchQuery ? ` “${searchQuery}”` : ""}
                        {activeLabelFilter ? ` in “${activeLabelFilter}”` : ""}
                        {!searchQuery && !activeLabelFilter && !extraFiltersActive
                          ? " this filter"
                          : extraFiltersActive
                            ? " with the selected filters"
                            : ""}
                        .
                      </p>
                      <Button
                        className="mt-3"
                        onClick={clearFilters}
                        size="sm"
                        type="button"
                        variant="outline"
                      >
                        Clear filters
                      </Button>
                    </div>
                  </div>
                ) : (
                  groups.map((group) => (
                    <div key={group.letter}>
                      <div className="sticky top-0 z-10 bg-card/95 px-3.5 py-1.5 text-[10px] font-semibold tracking-[0.14em] text-muted-foreground uppercase backdrop-blur">
                        {group.letter}
                      </div>
                      <ul>
                        {group.items.map((contact) => {
                          const active = contact.id === selected?.id;
                          const contactLabels = labelsOf(contact);
                          const legacy = isLegacyLabel(contact);
                          return (
                            <li key={contact.id} className="px-2 py-0.5">
                              <button
                                aria-current={active ? "true" : undefined}
                                className={cn(
                                  "group relative flex w-full items-center gap-3 rounded-2xl px-3 py-2.5 text-left transition-all duration-150",
                                  active
                                    ? "bg-[#edf4ff] ring-1 ring-blue-200/80"
                                    : "hover:bg-slate-50",
                                )}
                                onClick={() => setSelectedId(contact.id)}
                                type="button"
                              >
                                {active ? (
                                  <span
                                    aria-hidden="true"
                                    className="absolute top-3 bottom-3 left-0.5 w-[3px] rounded-full bg-[#3b69c7]"
                                  />
                                ) : null}
                                <span
                                  aria-hidden="true"
                                  className={cn(
                                    "grid size-9.5 shrink-0 place-items-center rounded-full text-[11.5px] font-semibold shadow-2xs",
                                    active
                                      ? "bg-linear-to-br from-[#4a7cde] to-[#3662c2] text-white"
                                      : "bg-slate-100 text-slate-600 group-hover:bg-blue-50 group-hover:text-[#3b69c7]",
                                  )}
                                >
                                  {initialsOf(contact.name, Boolean(contact.phone))}
                                </span>
                                <span className="min-w-0 flex-1">
                                  <span className="block truncate text-[13.5px] font-semibold tracking-[-0.01em] text-slate-900">
                                    {displayName(contact)}
                                  </span>
                                  <span className="mt-0.5 block truncate font-mono text-[11.5px] text-slate-500">
                                    {formatPhone(contact.phone)}
                                  </span>
                                  {contactLabels.length > 0 ? (
                                    <span className="mt-1 flex flex-wrap items-center gap-1">
                                      {contactLabels.slice(0, 2).map((label) => (
                                        <LabelChip key={label} label={label} legacy={legacy} />
                                      ))}
                                      {contactLabels.length > 2 ? (
                                        <span className="text-[10px] text-slate-400">
                                          +{contactLabels.length - 2}
                                        </span>
                                      ) : null}
                                    </span>
                                  ) : null}
                                </span>
                                <ChevronRight
                                  aria-hidden="true"
                                  className={cn(
                                    "size-3.5 shrink-0 text-slate-400 transition-opacity",
                                    active ? "text-[#3b69c7] opacity-100" : "opacity-0 group-hover:opacity-100",
                                  )}
                                />
                              </button>
                            </li>
                          );
                        })}
                      </ul>
                    </div>
                  ))
                )}
              </div>
            </section>

            {/* Contact card pane */}
            <section
              aria-label="Contact details"
              className={cn(
                "min-h-0 min-w-0 flex-1 flex-col bg-[#f8fafc]",
                selected ? "flex" : "hidden lg:flex",
              )}
              data-tour="address-detail"
            >
              {selected ? (
                <ContactInspector
                  canWrite={canWrite}
                  contact={selected}
                  deleting={deletingId === selected.id}
                  key={selected.id}
                  onBack={() => setSelectedId(null)}
                  onDelete={() => void handleDelete(selected)}
                  onEdit={() => setForm({ mode: "edit", contact: selected })}
                />
              ) : (
                <DirectoryOverview
                  canWrite={canWrite}
                  onAdd={() => setForm({ mode: "add" })}
                  onImport={() => setImportOpen(true)}
                  stats={stats}
                />
              )}
            </section>
          </div>
        </div>
      )}

      {form ? (
        <ContactDrawer
          contact={form.mode === "edit" ? form.contact : undefined}
          key={form.mode === "edit" ? form.contact.id : "new"}
          mode={form.mode}
          onClose={() => setForm(null)}
          onSaved={handleSaved}
          suggestions={labels}
        />
      ) : null}

      {importOpen ? (
        <ImportContactsDrawer
          onClose={() => setImportOpen(false)}
          onImported={() => reload({ quiet: true })}
        />
      ) : null}

      {guideOpen ? <ContactsGuide onClose={closeGuide} steps={guideSteps} /> : null}
    </div>
  );
}

function ContactInspector({
  contact,
  canWrite,
  deleting,
  onBack,
  onEdit,
  onDelete,
}: {
  contact: Contact;
  canWrite: boolean;
  deleting: boolean;
  onBack: () => void;
  onEdit: () => void;
  onDelete: () => void;
}) {
  const toast = useToast();
  const [copied, setCopied] = React.useState(false);

  const name = displayName(contact);
  const contactLabels = labelsOf(contact);
  const legacy = isLegacyLabel(contact);
  const phoneText = formatPhone(contact.phone);
  const phoneDigits = contact.phone.replace(/\D/g, "");

  React.useEffect(() => {
    if (!copied) return undefined;
    const timer = window.setTimeout(() => setCopied(false), 1600);
    return () => window.clearTimeout(timer);
  }, [copied]);

  async function copyNumber() {
    try {
      await navigator.clipboard.writeText(phoneText);
      setCopied(true);
      toast.push({ title: "Number copied.", description: phoneText, tone: "success" });
    } catch {
      toast.push({
        title: "Could not copy the number",
        description: "Select the number and copy it manually.",
        tone: "error",
      });
    }
  }

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex shrink-0 items-center justify-between gap-2 border-b border-border px-4 py-2.5 sm:px-5">
        <Button
          className="lg:hidden"
          onClick={onBack}
          size="sm"
          type="button"
          variant="ghost"
        >
          <ChevronLeft />
          All contacts
        </Button>
        <span className="hidden text-[10px] font-semibold tracking-[0.14em] text-muted-foreground uppercase lg:inline">
          Contact card
        </span>
        <div className="flex items-center gap-1.5">
          {canWrite ? (
            <>
              <Button onClick={onEdit} size="sm" type="button" variant="outline">
                <Pencil />
                Edit
              </Button>
              <Button
                className="text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
                disabled={deleting}
                onClick={onDelete}
                size="sm"
                type="button"
                variant="ghost"
              >
                {deleting ? <Loader2 className="animate-spin" /> : <Trash2 />}
                {deleting ? "Deleting…" : "Delete"}
              </Button>
            </>
          ) : null}
        </div>
      </div>

      <div className="min-h-0 flex-1 space-y-5 overflow-y-auto p-5 sm:p-6">
        <div className="dash-glass-card rounded-[1.5rem] p-5">
          <div className="flex items-start gap-4">
            <span
              aria-hidden="true"
              className="grid size-16 shrink-0 place-items-center rounded-2xl bg-linear-to-br from-[#4a7cde] to-[#3662c2] text-lg font-semibold text-white shadow-sm"
            >
              {initialsOf(contact.name, Boolean(contact.phone))}
            </span>
            <div className="min-w-0 pt-0.5">
              <h2 className="truncate text-[19px] font-semibold tracking-[-0.015em] text-slate-900">
                {name}
              </h2>
              <div className="mt-1 flex items-center gap-1.5">
                <p className="font-mono text-[13px] text-slate-500">{phoneText}</p>
                <button
                  aria-label="Copy number"
                  className="grid size-6 shrink-0 cursor-pointer place-items-center rounded-md text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-900"
                  onClick={() => void copyNumber()}
                  title="Copy number"
                  type="button"
                >
                  {copied ? (
                    <Check aria-hidden="true" className="size-3.5 text-[#3b69c7]" />
                  ) : (
                    <Copy aria-hidden="true" className="size-3.5" />
                  )}
                </button>
              </div>
              <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
                {contactLabels.length > 0 ? (
                  contactLabels.map((label) => (
                    <LabelChip key={label} label={label} legacy={legacy} size="md" />
                  ))
                ) : (
                  <span className="text-[11.5px] text-slate-400">No labels yet</span>
                )}
              </div>
            </div>
          </div>

          <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-3">
            <Link
              href={`/workspace/inbox?contactId=${encodeURIComponent(contact.id)}`}
              className="col-span-2 inline-flex h-8.5 items-center justify-center gap-1.5 rounded-lg bg-linear-to-b from-[#4a7cde] to-[#3662c2] px-3.5 text-[12px] font-semibold text-white shadow-xs transition hover:-translate-y-0.5 hover:brightness-105 active:scale-95 sm:col-span-1"
            >
              <Inbox className="size-3.5" />
              Open in Inbox
            </Link>
            <a
              aria-label={`Chat with ${name} on WhatsApp`}
              href={`https://wa.me/${phoneDigits}`}
              rel="noreferrer"
              target="_blank"
              className="dash-glass-btn inline-flex h-8.5 items-center justify-center gap-1.5 rounded-lg px-3.5 text-[12px] font-medium text-slate-700 transition hover:-translate-y-0.5 hover:text-slate-950 active:scale-95"
            >
              <WhatsApp className="size-3.5" />
              WhatsApp
            </a>
            <a
              aria-label={`Call ${name}`}
              href={`tel:+${phoneDigits}`}
              className="dash-glass-btn inline-flex h-8.5 items-center justify-center gap-1.5 rounded-lg px-3.5 text-[12px] font-medium text-slate-700 transition hover:-translate-y-0.5 hover:text-slate-950 active:scale-95"
            >
              <Phone className="size-3.5" />
              Call
            </a>
          </div>
        </div>

        <dl className="dash-glass-card divide-y divide-slate-200/70 overflow-hidden rounded-[1.5rem]">
          <div className="px-4 py-3">
            <dt className="text-[10px] font-semibold tracking-[0.12em] text-muted-foreground uppercase">
              Email
            </dt>
            <dd
              className={cn(
                "mt-0.5 truncate text-[13px]",
                contact.email ? "text-foreground" : "text-muted-foreground",
              )}
            >
              {contact.email || "Not added"}
            </dd>
          </div>

          <div className="px-4 py-3">
            <dt className="text-[10px] font-semibold tracking-[0.12em] text-muted-foreground uppercase">
              Labels
            </dt>
            <dd className="mt-1.5">
              {contactLabels.length > 0 ? (
                <span className="flex flex-wrap items-center gap-1.5">
                  {contactLabels.map((label) => (
                    <LabelChip key={label} label={label} legacy={legacy} size="md" />
                  ))}
                </span>
              ) : (
                <span className="text-[12px] text-muted-foreground">
                  No labels yet — edit to add some.
                </span>
              )}
              {legacy ? (
                <p className="mt-2 text-[11px] leading-relaxed text-muted-foreground">
                  Carried over as a legacy reference from the old contact form. Edit
                  to replace it with labels.
                </p>
              ) : null}
              {contact.identity && !legacy ? (
                <p className="mt-2 flex items-center gap-2 text-[11px] text-muted-foreground">
                  <span className="text-[10px] tracking-[0.12em] uppercase">
                    Legacy reference
                  </span>
                  <span className="rounded-md border border-dashed border-border px-1.5 py-0.5">
                    {contact.identity}
                  </span>
                </p>
              ) : null}
            </dd>
          </div>

          <div className="grid grid-cols-2 gap-3 px-4 py-3">
            <div>
              <dt className="text-[10px] font-semibold tracking-[0.12em] text-muted-foreground uppercase">
                Added
              </dt>
              <dd className="mt-0.5 text-[12.5px] text-foreground">
                {dateLabel(contact.createdAt)}
              </dd>
            </div>
            <div>
              <dt className="text-[10px] font-semibold tracking-[0.12em] text-muted-foreground uppercase">
                Last seen on WhatsApp
              </dt>
              <dd className="mt-0.5 text-[12.5px] text-foreground">
                {contact.lastSeenAt ? dateLabel(contact.lastSeenAt) : "Not recorded"}
              </dd>
            </div>
          </div>
        </dl>
      </div>
    </div>
  );
}

function DirectoryOverview({
  stats,
  canWrite,
  onAdd,
  onImport,
}: {
  stats: { total: number; labelled: number; labels: number };
  canWrite: boolean;
  onAdd: () => void;
  onImport: () => void;
}) {
  const tiles = [
    { label: "Contacts", value: stats.total },
    { label: "Labelled", value: stats.labelled },
    { label: "Labels", value: stats.labels },
  ];

  return (
    <div className="aurora-sidebar-shell relative flex h-full flex-col items-center justify-center gap-5 overflow-hidden p-6 text-center text-white">
      <span
        aria-hidden="true"
        className="grid size-13 place-items-center rounded-2xl bg-white/15 text-white ring-1 ring-white/30 backdrop-blur-md shadow-sm"
      >
        <BookUser className="size-5.5" />
      </span>
      <div className="max-w-sm space-y-1.5">
        <h2 className="text-[18px] font-semibold tracking-[-0.015em] text-white">
          Pick a contact to open their card
        </h2>
        <p className="text-[12.5px] leading-relaxed text-blue-100/85">
          Choose someone from the directory to see their number, email, labels and
          quick ways to reach them — or check the address book at a glance.
        </p>
      </div>

      <div className="grid w-full max-w-sm grid-cols-3 gap-2.5">
        {tiles.map((tile, idx) => (
          <div
            className="rounded-xl border border-white/20 bg-white/12 px-2 py-3.5 backdrop-blur-md transition hover:bg-white/18"
            key={tile.label}
          >
            <p
              className={cn(
                "font-mono text-[21px] font-bold tabular-nums",
                idx === 2 ? "text-[#fed7aa]" : "text-white",
              )}
            >
              {tile.value}
            </p>
            <p className="mt-0.5 text-[10px] font-semibold tracking-[0.12em] text-blue-100/75 uppercase">
              {tile.label}
            </p>
          </div>
        ))}
      </div>

      {canWrite ? (
        <div className="flex flex-wrap items-center justify-center gap-2.5">
          <button
            onClick={onAdd}
            type="button"
            className="inline-flex h-8.5 items-center gap-1.5 rounded-lg bg-linear-to-r from-[#fed7aa] via-[#fdba74] to-[#fb923c] px-4 text-[12px] font-semibold text-slate-950 shadow-[0_6px_16px_-6px_rgba(251,146,60,0.65)] transition hover:-translate-y-0.5 hover:brightness-105 active:scale-95"
          >
            <Plus className="size-3.5" />
            Add contact
          </button>
          <button
            onClick={onImport}
            type="button"
            className="inline-flex h-8.5 items-center gap-1.5 rounded-lg bg-white/15 px-4 text-[12px] font-medium text-white ring-1 ring-white/25 backdrop-blur-md transition hover:-translate-y-0.5 hover:bg-white/25 active:scale-95"
          >
            <FileSpreadsheet className="size-3.5" />
            Import CSV
          </button>
        </div>
      ) : null}

      <p className="text-[11px] text-blue-100/70">
        New here? Open <span className="font-semibold text-white">Guide</span> for a
        quick tour.
      </p>
    </div>
  );
}

function FilterRow({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <div className="space-y-1.5">
      <p className="text-[10px] font-semibold tracking-[0.12em] text-slate-400 uppercase">
        {label}
      </p>
      <div className="flex flex-wrap gap-1.5">{children}</div>
    </div>
  );
}

function OptionChip({
  active,
  label,
  onClick,
}: {
  active: boolean;
  label: string;
  onClick: () => void;
}) {
  return (
    <button
      aria-pressed={active}
      className={cn(
        "inline-flex cursor-pointer items-center rounded-full border px-2.5 py-1 text-[11px] font-medium transition-colors",
        active
          ? "border-[#3b69c7] bg-[#3b69c7] text-white"
          : "border-slate-200/80 bg-white text-slate-600 hover:border-blue-300 hover:bg-blue-50/50 hover:text-[#3b69c7]",
      )}
      onClick={onClick}
      type="button"
    >
      {label}
    </button>
  );
}

function FilterChip({
  active,
  label,
  count,
  onClick,
}: {
  active: boolean;
  label: string;
  count: number;
  onClick: () => void;
}) {
  return (
    <button
      aria-pressed={active}
      className={cn(
        "inline-flex shrink-0 cursor-pointer items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-medium transition-colors",
        active
          ? "border-[#3b69c7] bg-[#3b69c7] text-white"
          : "border-slate-200/80 bg-white text-slate-600 hover:border-blue-300 hover:bg-blue-50/50 hover:text-[#3b69c7]",
      )}
      onClick={onClick}
      type="button"
    >
      {label}
      <span
        className={cn(
          "font-mono text-[10px]",
          active ? "text-white/80" : "text-slate-400",
        )}
      >
        {count}
      </span>
    </button>
  );
}

function LabelChip({
  label,
  legacy = false,
  size = "sm",
}: {
  label: string;
  legacy?: boolean;
  size?: "sm" | "md";
}) {
  return (
    <span
      className={cn(
        "inline-flex max-w-full items-center rounded-full border px-2 font-medium",
        size === "sm" ? "py-px text-[10px]" : "py-0.5 text-[11px]",
        legacy
          ? "border-dashed border-slate-200 bg-transparent text-slate-500"
          : "border-blue-200/60 bg-[#edf4ff] text-[#3b69c7]",
      )}
      title={legacy ? "Legacy label from the old contact form" : label}
    >
      <span className="truncate">{label}</span>
    </span>
  );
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
