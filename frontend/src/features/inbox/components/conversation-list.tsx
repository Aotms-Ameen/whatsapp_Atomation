"use client";

import * as React from "react";
import Link from "next/link";
import {
  Check,
  ChevronDown,
  ListFilter,
  Loader2,
  Plus,
  Search,
  Smartphone,
  X,
} from "lucide-react";

import { StatusDot } from "@/components/ui/status-dot";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  INTEREST_LABELS,
  type LeadInterest,
} from "@/features/crm/api";
import { cn } from "@/lib/utils";

import {
  type Conversation,
  type ConversationFilters,
  type ConversationStatus,
  type InboxDirectoryContact,
  type InboxNumber,
} from "../api";
import { dayKey, dayLabel, displayPhone, initials, relativeTime } from "../format";
import { numberSubtitle, numberTitle } from "../numbers";

const STATUSES: { value: ConversationStatus | ""; label: string }[] = [
  { value: "", label: "All statuses" },
  { value: "OPEN", label: "Open" },
  { value: "PENDING", label: "Pending" },
  { value: "CLOSED", label: "Closed" },
];

const ASSIGNEES: { value: string; label: string }[] = [
  { value: "", label: "Anyone" },
  { value: "me", label: "Assigned to me" },
  { value: "unassigned", label: "Unassigned" },
];

/**
 * How close to the bottom counts as "read to the end". Roughly a screen ahead,
 * so the next page is already arriving by the time the agent gets there.
 */
const LOAD_MORE_PX = 240;

/**
 * The stage menu. Every row but "Follow-up" is a stored interest; that row is
 * the derived pair of an interested lead and the task it still owes, so it
 * travels as its own query parameter rather than pretending to be a stage.
 */
const STAGES: {
  key: string;
  label: string;
  interest?: LeadInterest;
  followUp?: "open";
}[] = [
  { key: "", label: "Any stage" },
  { key: "UNKNOWN", label: INTEREST_LABELS.UNKNOWN, interest: "UNKNOWN" },
  { key: "INTERESTED", label: INTEREST_LABELS.INTERESTED, interest: "INTERESTED" },
  { key: "FOLLOW_UP", label: "Follow-up", followUp: "open" },
  {
    key: "NOT_INTERESTED",
    label: INTEREST_LABELS.NOT_INTERESTED,
    interest: "NOT_INTERESTED",
  },
];

/** Whether one stage row is the filter in force. */
function stageInForce(
  row: (typeof STAGES)[number],
  filters: ConversationFilters,
): boolean {
  if (row.key === "") return !filters.interest && !filters.followUp;

  return row.followUp
    ? filters.followUp === row.followUp
    : filters.interest === row.interest;
}

/**
 * The queue. Filters are owned by the parent so a refresh keeps them, and the
 * row is a button — not a div with a click handler — so keyboard navigation
 * works without extra ARIA.
 *
 * The list is read as pages, 50 at a time: reaching the bottom asks for the
 * next one, and a button says so for anyone who reaches the end with the
 * keyboard or a finger rather than a scroll wheel.
 *
 * Both filters live behind one icon menu in the header, which is what keeps the
 * search box the only piece of chrome competing for width in the left pane.
 */
export function ConversationList({
  conversations,
  selectedId,
  loading,
  loadingMore,
  hasMore,
  filters,
  search,
  contacts,
  contactsLoading,
  startingContactId,
  numbers,
  numbersLoading,
  selectedAccountId,
  owner,
  unread,
  onSearchChange,
  onPickContact,
  onFiltersChange,
  onLoadMore,
  onSelect,
  onSelectAccount,
}: {
  conversations: Conversation[];
  selectedId: string | null;
  loading: boolean;
  /** A page is in flight; the footer says so rather than going blank. */
  loadingMore: boolean;
  /** Another page exists below the rows on screen. */
  hasMore: boolean;
  filters: ConversationFilters;
  search: string;
  /** Workspace contacts matching the search, or the recommended ones. */
  contacts: InboxDirectoryContact[];
  /** The address-book lookup that fills the dropdown is in flight. */
  contactsLoading: boolean;
  /** A contact whose chat is being opened or started right now. */
  startingContactId: string | null;
  /** Live numbers the switcher offers, default first. */
  numbers: InboxNumber[];
  /** The numbers lookup is in flight; the switcher stays neutral. */
  numbersLoading: boolean;
  selectedAccountId: string | null;
  /** Owners get the "Add number" entry that opens the WhatsApp screen. */
  owner: boolean;
  unread: number;
  onSearchChange: (value: string) => void;
  /** The agent picked a contact to open or start a chat with. */
  onPickContact: (contact: InboxDirectoryContact) => void;
  onFiltersChange: (next: ConversationFilters) => void;
  onLoadMore: () => void;
  onSelect: (id: string) => void;
  /** The agent chose another number's inbox. */
  onSelectAccount: (accountId: string) => void;
}) {
  const statusLabel =
    STATUSES.find((row) => row.value === (filters.status ?? ""))?.label ?? "All statuses";
  const assigneeLabel =
    ASSIGNEES.find((row) => row.value === (filters.assignee ?? ""))?.label ?? "Anyone";
  const stageLabel =
    STAGES.find((row) => stageInForce(row, filters))?.label ?? "Any stage";

  // Clearing unmounts the button that had focus, so focus is handed back to
  // the field rather than dropped on the body.
  const field = React.useRef<HTMLInputElement>(null);

  // The contact picker drops under the search pill while the field has focus:
  // typing filters the address book, an empty box shows the recommended ones.
  // It stays local to the field; picking a row hands the contact up, and the
  // inbox owns the conversation and the error banner.
  const [pickerOpen, setPickerOpen] = React.useState(false);
  const [highlight, setHighlight] = React.useState(0);
  const searchBox = React.useRef<HTMLDivElement>(null);

  // The list shrinks while typing; clamping keeps Enter aimed at a real row.
  const activeIndex = Math.min(highlight, Math.max(contacts.length - 1, 0));

  React.useEffect(() => {
    if (!pickerOpen) return;

    const close = (event: MouseEvent) => {
      if (!searchBox.current?.contains(event.target as Node)) {
        setPickerOpen(false);
        setHighlight(0);
      }
    };

    document.addEventListener("mousedown", close);

    return () => document.removeEventListener("mousedown", close);
  }, [pickerOpen]);

  function pickContact(contact: InboxDirectoryContact): void {
    setPickerOpen(false);
    setHighlight(0);
    field.current?.blur();
    // The term found the contact; once the chat opens it would only keep the
    // queue narrowed to a search nobody is running any more.
    onSearchChange("");
    onPickContact(contact);
  }

  function handleSearchKey(event: React.KeyboardEvent<HTMLInputElement>): void {
    if (event.key === "Escape") {
      setPickerOpen(false);
      setHighlight(0);
      return;
    }

    if (event.key === "ArrowDown") {
      event.preventDefault();
      if (!pickerOpen) {
        setPickerOpen(true);
        return;
      }
      setHighlight((index) =>
        Math.min(index + 1, Math.max(contacts.length - 1, 0)),
      );
      return;
    }

    if (event.key === "ArrowUp") {
      if (!pickerOpen) return;
      event.preventDefault();
      setHighlight((index) => Math.max(index - 1, 0));
      return;
    }

    if (event.key === "Enter" && pickerOpen) {
      const contact = contacts[activeIndex];

      if (contact) {
        event.preventDefault();
        pickContact(contact);
      }
    }
  }

  // Only the filters that are doing something, so the pill says "Interested"
  // rather than "All statuses · Anyone · Interested".
  const active = [
    filters.status ? statusLabel : null,
    filters.assignee ? assigneeLabel : null,
    filters.interest || filters.followUp ? stageLabel : null,
  ].filter((value): value is string => Boolean(value));

  const filtered = active.length > 0;
  const summary = filtered ? active.join(" · ") : "All chats";

  const selectedNumber =
    numbers.find((number) => number.id === selectedAccountId) ?? null;

  /**
   * The next page is asked for on the way down, not only at the very bottom:
   * a list that waits for the last pixel shows its spinner every time.
   */
  function handleScroll(event: React.UIEvent<HTMLDivElement>): void {
    if (!hasMore || loadingMore) return;

    const box = event.currentTarget;

    if (box.scrollHeight - box.scrollTop - box.clientHeight < LOAD_MORE_PX) {
      onLoadMore();
    }
  }

  // One label per calendar day, in the order the rows arrive (newest first).
  // A queue that is a day old reads as two stacks instead of an undated list.
  const groups = React.useMemo(() => {
    const buckets: { key: string; label: string; rows: Conversation[] }[] = [];

    for (const conversation of conversations) {
      const key = dayKey(conversation.lastMessageAt);
      const last = buckets[buckets.length - 1];

      if (last && last.key === key) {
        last.rows.push(conversation);
      } else {
        buckets.push({
          key,
          label: dayLabel(conversation.lastMessageAt),
          rows: [conversation],
        });
      }
    }

    return buckets;
  }, [conversations]);

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex h-15 shrink-0 items-center gap-2 pr-2.5 pl-4">
        <p className="text-[15px] font-semibold tracking-[-0.015em] text-slate-900">
          Chats
        </p>
        <span
          className="rounded-full bg-blue-50 px-2 py-0.5 text-[10.5px] font-semibold text-[#3b69c7] tabular-nums"
          title={hasMore ? "More chats below" : undefined}
        >
          {conversations.length}
          {hasMore ? "+" : ""}
        </span>

        <div className="ml-auto flex items-center gap-1">
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button
                type="button"
                aria-label={`Filter conversations — ${summary}`}
                className={cn(
                  "inline-flex h-8.5 items-center gap-1.5 rounded-full border px-3 text-[11.5px] font-medium outline-none transition-all duration-200",
                  "hover:border-slate-300 hover:bg-slate-50 hover:text-slate-900 focus-visible:ring-[3px] focus-visible:ring-ring/25",
                  filtered
                    ? "border-blue-200 bg-blue-50 text-[#3b69c7]"
                    : "border-slate-200/80 bg-white text-slate-600",
                )}
              >
                <ListFilter aria-hidden="true" className="size-3.5" />
                <span className="hidden min-w-0 truncate sm:inline">{summary}</span>
                <ChevronDown aria-hidden="true" className="size-3.5 opacity-60" />
              </button>
            </DropdownMenuTrigger>

            {/* The menu is portalled to the body, so it leaves the card that
                carries the inbox palette. Passing the attribute here puts the
                menu back inside that scope. */}
            <DropdownMenuContent align="end" className="w-64" data-theme="inbox">
              <DropdownMenuLabel>Status</DropdownMenuLabel>
              {STATUSES.map((row) => (
                <DropdownMenuItem
                  key={row.label}
                  onSelect={() =>
                    onFiltersChange({
                      ...filters,
                      status: row.value || undefined,
                    })
                  }
                >
                  {row.label}
                  {!filters.status && row.value === "" ? <Check className="ml-auto" /> : null}
                  {filters.status === row.value ? <Check className="ml-auto" /> : null}
                </DropdownMenuItem>
              ))}

              <DropdownMenuSeparator />
              <DropdownMenuLabel>Assigned to</DropdownMenuLabel>
              {ASSIGNEES.map((row) => (
                <DropdownMenuItem
                  key={row.label}
                  onSelect={() =>
                    onFiltersChange({
                      ...filters,
                      assignee: row.value || undefined,
                    })
                  }
                >
                  {row.label}
                  {!filters.assignee && row.value === "" ? <Check className="ml-auto" /> : null}
                  {filters.assignee === row.value ? <Check className="ml-auto" /> : null}
                </DropdownMenuItem>
              ))}

              <DropdownMenuSeparator />
              <DropdownMenuLabel>Stage</DropdownMenuLabel>
              {STAGES.map((row) => (
                <DropdownMenuItem
                  key={row.key}
                  onSelect={() =>
                    onFiltersChange({
                      ...filters,
                      interest: row.interest,
                      followUp: row.followUp,
                    })
                  }
                >
                  {row.label}
                  {stageInForce(row, filters) ? (
                    <Check className="ml-auto" />
                  ) : null}
                </DropdownMenuItem>
              ))}

              {filtered ? (
                <>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem
                    onSelect={() =>
                      onFiltersChange({ search: filters.search })
                    }
                  >
                    Clear filters
                  </DropdownMenuItem>
                </>
              ) : null}
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>

      {/* The number switcher. Pills on wider panes put every inbox one click
          away; on a phone the same list hides behind a dropdown so the
          header keeps its height. A loading list is a neutral placeholder
          rather than a control that jumps once numbers arrive. */}
      <div className="shrink-0 px-3 pb-2">
        {numbersLoading ? (
          <div
            aria-busy="true"
            className="flex h-8 items-center gap-2 rounded-full border border-slate-200/80 bg-slate-50 px-3 text-[11.5px] font-medium text-slate-400"
          >
            <Loader2 aria-hidden="true" className="size-3.5 animate-spin" />
            Loading numbers…
          </div>
        ) : (
          <>
            <div className="hidden items-center gap-1.5 overflow-x-auto pb-0.5 sm:flex">
              {numbers.map((number) => {
                const selected = number.id === selectedAccountId;
                const badge = selected ? unread : number.unread;
                const subtitle = numberSubtitle(number);

                return (
                  <button
                    key={number.id}
                    type="button"
                    aria-pressed={selected}
                    title={[
                      numberTitle(number),
                      subtitle,
                      number.live ? "Receiving" : "Waiting for Meta",
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                    className={cn(
                      "inline-flex h-7.5 max-w-48 shrink-0 items-center gap-1.5 rounded-full border px-2.5 text-[11.5px] font-medium outline-none transition-all duration-200",
                      "hover:border-slate-300 hover:bg-slate-50 hover:text-slate-900 focus-visible:ring-[3px] focus-visible:ring-ring/25",
                      selected
                        ? "border-blue-200 bg-blue-50 text-[#3b69c7]"
                        : "border-slate-200/80 bg-white text-slate-600",
                    )}
                    onClick={() => {
                      if (!selected) onSelectAccount(number.id);
                    }}
                  >
                    <StatusDot
                      label={number.live ? "Receiving" : "Waiting for Meta"}
                      tone={number.live ? "live" : "pending"}
                    />
                    <span className="truncate">{numberTitle(number)}</span>
                    {badge > 0 ? (
                      <span className="grid h-4.5 min-w-4.5 shrink-0 place-items-center rounded-full bg-[#fdba74] px-1.5 text-[10px] font-bold text-slate-950 tabular-nums">
                        {badge > 99 ? "99+" : badge}
                      </span>
                    ) : null}
                  </button>
                );
              })}

              {owner ? (
                <Link
                  href="/workspace/whatsapp"
                  className="inline-flex h-7.5 shrink-0 items-center gap-1 rounded-full border border-dashed border-slate-300 px-2.5 text-[11.5px] font-medium text-slate-500 outline-none transition-colors hover:border-[#3b69c7]/50 hover:bg-blue-50/50 hover:text-[#3b69c7] focus-visible:ring-[3px] focus-visible:ring-ring/25"
                >
                  <Plus aria-hidden="true" className="size-3.5" />
                  Add number
                </Link>
              ) : null}
            </div>

            <div className="sm:hidden">
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <button
                    type="button"
                    aria-label={`WhatsApp number — ${
                      selectedNumber ? numberTitle(selectedNumber) : "choose a number"
                    }`}
                    className="inline-flex h-8 w-full items-center gap-2 rounded-full border border-slate-200/80 bg-white px-3 text-[12px] font-medium text-slate-700 outline-none transition-colors hover:border-slate-300 focus-visible:ring-[3px] focus-visible:ring-ring/25"
                  >
                    {selectedNumber ? (
                      <StatusDot
                        label={
                          selectedNumber.live
                            ? "Receiving"
                            : "Waiting for Meta"
                        }
                        tone={selectedNumber.live ? "live" : "pending"}
                      />
                    ) : (
                      <Smartphone
                        aria-hidden="true"
                        className="size-3.5 shrink-0 text-slate-400"
                      />
                    )}
                    <span className="min-w-0 truncate">
                      {selectedNumber
                        ? numberTitle(selectedNumber)
                        : "Choose a number"}
                    </span>
                    {selectedNumber && unread > 0 ? (
                      <span className="grid h-4.5 min-w-4.5 shrink-0 place-items-center rounded-full bg-[#fdba74] px-1.5 text-[10px] font-bold text-slate-950 tabular-nums">
                        {unread > 99 ? "99+" : unread}
                      </span>
                    ) : null}
                    <ChevronDown
                      aria-hidden="true"
                      className="ml-auto size-3.5 shrink-0 opacity-60"
                    />
                  </button>
                </DropdownMenuTrigger>

                <DropdownMenuContent
                  align="start"
                  className="w-72"
                  data-theme="inbox"
                >
                  <DropdownMenuLabel>WhatsApp numbers</DropdownMenuLabel>
                  {numbers.map((number) => {
                    const selected = number.id === selectedAccountId;
                    const badge = selected ? unread : number.unread;
                    const subtitle = numberSubtitle(number);

                    return (
                      <DropdownMenuItem
                        key={number.id}
                        onSelect={() => {
                          if (!selected) onSelectAccount(number.id);
                        }}
                      >
                        <StatusDot
                          label={
                            number.live ? "Receiving" : "Waiting for Meta"
                          }
                          tone={number.live ? "live" : "pending"}
                        />
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-[12.5px] font-medium text-foreground">
                            {numberTitle(number)}
                          </span>
                          {subtitle ? (
                            <span className="mt-0.5 block truncate text-[11px] text-muted-foreground">
                              {subtitle}
                            </span>
                          ) : null}
                        </span>
                        {badge > 0 ? (
                          <span className="grid h-4.5 min-w-4.5 shrink-0 place-items-center rounded-full bg-[#fdba74] px-1.5 text-[10px] font-bold text-slate-950 tabular-nums">
                            {badge > 99 ? "99+" : badge}
                          </span>
                        ) : null}
                        {selected ? <Check className="size-3.5" /> : null}
                      </DropdownMenuItem>
                    );
                  })}

                  {owner ? (
                    <>
                      <DropdownMenuSeparator />
                      <DropdownMenuItem asChild>
                        <Link href="/workspace/whatsapp">
                          <Plus aria-hidden="true" className="size-3.5" />
                          Add number
                        </Link>
                      </DropdownMenuItem>
                    </>
                  ) : null}
                </DropdownMenuContent>
              </DropdownMenu>
            </div>
          </>
        )}
      </div>

      {/* The header and the search pill are one block, the same height
          as the thread's header, so the hairline between the panes runs
          straight across instead of stepping down at the divider. */}
      <div className="shrink-0 px-3 pb-2">
        <div ref={searchBox} className="relative">
          <Search
            aria-hidden="true"
            className="pointer-events-none absolute top-1/2 left-3 size-3.5 -translate-y-1/2 text-muted-foreground"
          />
          <input
            ref={field}
            aria-label="Search conversations"
            aria-activedescendant={
              pickerOpen && contacts[activeIndex]
                ? `inbox-contact-${contacts[activeIndex].id}`
                : undefined
            }
            aria-autocomplete="list"
            aria-controls="inbox-contact-picker"
            aria-expanded={pickerOpen}
            autoComplete="off"
            className="h-10 w-full rounded-full border border-slate-200/80 bg-slate-50/80 pr-9 pl-9.5 text-[12.5px] text-slate-900 outline-none transition-all placeholder:text-slate-400 focus-visible:border-[#3b69c7]/50 focus-visible:bg-white focus-visible:ring-[3px] focus-visible:ring-[#3b69c7]/12"
            placeholder="Search name, number or message"
            role="combobox"
            type="text"
            value={search}
            onChange={(event) => {
              onSearchChange(event.target.value);
              setHighlight(0);
              setPickerOpen(true);
            }}
            onFocus={() => setPickerOpen(true)}
            onKeyDown={handleSearchKey}
          />
          {search ? (
            <button
              type="button"
              aria-label="Clear search"
              className="absolute top-1/2 right-1.5 grid size-6 -translate-y-1/2 place-items-center rounded-full text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
              onClick={() => {
                onSearchChange("");
                setHighlight(0);
                field.current?.focus();
              }}
            >
              <X aria-hidden="true" className="size-3.5" />
            </button>
          ) : null}

          {pickerOpen ? (
            <div
              id="inbox-contact-picker"
              role="listbox"
              aria-label="Contacts"
              className="absolute top-full right-0 left-0 z-30 mt-1.5 overflow-hidden rounded-xl border border-border bg-card shadow-lg"
            >
              <div className="flex items-center justify-between px-3 pt-2 pb-1">
                <p className="text-[10px] font-semibold tracking-[0.08em] text-muted-foreground uppercase">
                  {search.trim() ? "Contacts" : "Recommended"}
                </p>
                {contactsLoading ? (
                  <Loader2
                    aria-hidden="true"
                    className="size-3 animate-spin text-muted-foreground"
                  />
                ) : null}
              </div>

              {contacts.length === 0 ? (
                <p className="px-3 py-4 text-center text-[11.5px] leading-relaxed text-muted-foreground">
                  {contactsLoading
                    ? "Looking up contacts…"
                    : search.trim()
                      ? `No contacts match “${search.trim()}”.`
                      : "No contacts in the address book yet."}
                </p>
              ) : (
                <ul className="max-h-64 overflow-y-auto pb-1.5">
                  {contacts.map((contact, index) => {
                    const starting = startingContactId === contact.id;

                    return (
                      <li key={contact.id} role="presentation">
                        <button
                          id={`inbox-contact-${contact.id}`}
                          type="button"
                          role="option"
                          aria-selected={index === activeIndex}
                          disabled={startingContactId !== null}
                          tabIndex={-1}
                          className={cn(
                            "flex w-full items-center gap-2.5 px-3 py-2 text-left transition-colors disabled:cursor-progress",
                            index === activeIndex ? "bg-accent" : "hover:bg-accent",
                            startingContactId !== null && !starting
                              ? "opacity-50"
                              : null,
                          )}
                          onClick={() => pickContact(contact)}
                          onMouseEnter={() => setHighlight(index)}
                        >
                          <span className="grid size-8 shrink-0 place-items-center rounded-full bg-secondary text-[10.5px] font-semibold text-muted-foreground">
                            {initials(contact.name, contact.waId)}
                          </span>

                          <span className="min-w-0 flex-1">
                            <span className="flex items-center gap-1.5">
                              <span className="truncate text-[12.5px] font-medium text-foreground">
                                {contact.name || displayPhone(contact.waId)}
                              </span>
                              {contact.tags.slice(0, 2).map((tag) => (
                                <span
                                  key={tag}
                                  className="hidden shrink-0 rounded-full bg-brand-soft px-1.5 py-px text-[9.5px] font-medium text-brand sm:inline"
                                >
                                  {tag}
                                </span>
                              ))}
                            </span>
                            <span className="mt-0.5 block truncate text-[11px] text-muted-foreground">
                              {contact.phone || displayPhone(contact.waId)}
                            </span>
                          </span>

                          <span className="shrink-0 text-[10px] font-semibold text-brand">
                            {starting ? (
                              <Loader2
                                aria-hidden="true"
                                className="size-3.5 animate-spin"
                              />
                            ) : contact.conversationId ? (
                              "Open chat"
                            ) : (
                              "New chat"
                            )}
                          </span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}

              <p className="border-t border-border px-3 py-1.5 text-[10px] text-muted-foreground">
                {search.trim()
                  ? "Pick a contact to open or start a chat."
                  : "Recently updated contacts. Type to search the address book."}
              </p>
            </div>
          ) : null}
        </div>
      </div>

      <div
        className="min-h-0 flex-1 overflow-y-auto border-t border-border"
        onScroll={handleScroll}
      >
        {loading && conversations.length === 0 ? (
          <div aria-hidden="true" className="space-y-2 p-3">
            {[0, 1, 2, 3, 4, 5].map((row) => (
              <div
                key={row}
                className="flex items-center gap-3 rounded-2xl p-2.5"
              >
                <div className="size-10 shrink-0 animate-pulse rounded-full bg-slate-100" />
                <div className="flex-1 space-y-2">
                  <div className="h-3.5 w-2/3 animate-pulse rounded bg-slate-100" />
                  <div className="h-3 w-4/5 animate-pulse rounded bg-slate-100/70" />
                </div>
              </div>
            ))}
          </div>
        ) : null}

        {!loading && conversations.length === 0 ? (
          <p className="px-4 py-8 text-center text-[12.5px] leading-relaxed text-muted-foreground">
            {filters.search ||
            filters.status ||
            filters.assignee ||
            filters.interest ||
            filters.followUp
              ? "No conversation matches these filters."
              : "No conversations yet. A customer's first message opens one."}
          </p>
        ) : null}

        <ul className="pb-2">
          {groups.map((group) => (
            <li key={group.key}>
              <p className="px-3.5 pt-3 pb-1 text-[10px] font-semibold tracking-[0.08em] text-muted-foreground uppercase">
                {group.label}
              </p>

              <ul>
                {group.rows.map((conversation) => {
                  const selected = conversation.id === selectedId;
                  const unread = conversation.unreadCount > 0;

                  return (
                    <li key={conversation.id} className="px-2 py-0.5">
                      <button
                        type="button"
                        aria-current={selected ? "true" : undefined}
                        className={cn(
                          "relative flex w-full items-center gap-3 rounded-2xl py-2.5 pr-3 pl-3 text-left transition-all duration-150",
                          selected
                            ? "bg-[#edf4ff] ring-1 ring-blue-200/80"
                            : "hover:bg-slate-50",
                        )}
                        onClick={() => onSelect(conversation.id)}
                      >
                        {selected ? (
                          <span
                            aria-hidden="true"
                            className="absolute top-3 bottom-3 left-0.5 w-[3px] rounded-full bg-[#3b69c7]"
                          />
                        ) : null}

                        <span
                          className={cn(
                            "grid size-10 shrink-0 place-items-center rounded-full text-[11.5px] font-semibold shadow-2xs",
                            unread
                              ? "bg-linear-to-br from-[#4a7cde] to-[#3662c2] text-white"
                              : selected
                                ? "bg-white text-[#3b69c7] ring-1 ring-blue-200/80"
                                : "bg-slate-100 text-slate-600",
                          )}
                        >
                          {initials(
                            conversation.contact.name,
                            conversation.contact.waId,
                          )}
                        </span>

                        <span className="min-w-0 flex-1">
                          <span className="flex items-baseline justify-between gap-2">
                            <span
                              className={cn(
                                "truncate text-[13.5px] leading-tight tracking-[-0.01em] text-slate-900",
                                unread ? "font-semibold" : "font-medium",
                              )}
                            >
                              {conversation.contact.name ??
                                displayPhone(conversation.contact.waId)}
                            </span>
                            <span
                              className={cn(
                                "shrink-0 text-[10.5px] tabular-nums",
                                unread
                                  ? "font-semibold text-[#3b69c7]"
                                  : "text-slate-400",
                              )}
                            >
                              {relativeTime(conversation.lastMessageAt)}
                            </span>
                          </span>

                          <span className="mt-1 flex items-center gap-1.5">
                            <span
                              className={cn(
                                "truncate text-[12px]",
                                unread
                                  ? "font-medium text-slate-700"
                                  : "text-slate-500",
                              )}
                            >
                              {conversation.lastMessagePreview ??
                                "No messages yet"}
                            </span>

                            {conversation.interest !== "UNKNOWN" ? (
                              <span
                                className={cn(
                                  "shrink-0 rounded-full px-1.5 py-0.5 text-[10px] font-medium",
                                  conversation.interest === "INTERESTED"
                                    ? "bg-blue-50 text-[#3b69c7]"
                                    : "bg-slate-100 text-slate-500",
                                )}
                              >
                                {INTEREST_LABELS[conversation.interest]}
                              </span>
                            ) : null}

                            {unread ? (
                              <span className="ml-auto grid h-4.5 min-w-4.5 shrink-0 place-items-center rounded-full bg-[#fdba74] px-1.5 text-[10px] font-bold text-slate-950 tabular-nums">
                                {conversation.unreadCount > 99
                                  ? "99+"
                                  : conversation.unreadCount}
                              </span>
                            ) : conversation.status !== "OPEN" ? (
                              <span
                                className={cn(
                                  "ml-auto shrink-0 rounded-full px-1.5 py-0.5 text-[10px] font-medium",
                                  conversation.status === "PENDING"
                                    ? "bg-orange-50 text-orange-600"
                                    : "bg-slate-100 text-slate-500",
                                )}
                              >
                                {conversation.status === "PENDING"
                                  ? "Pending"
                                  : "Closed"}
                              </span>
                            ) : null}
                          </span>
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </li>
          ))}
        </ul>

        {hasMore ? (
          <div className="px-3 pb-3">
            <button
              type="button"
              aria-label="Load older chats"
              className="inline-flex h-9 w-full items-center justify-center gap-1.5 rounded-full border border-border text-[12px] font-medium text-muted-foreground transition-colors hover:bg-accent hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring/40 disabled:opacity-60"
              disabled={loadingMore}
              onClick={onLoadMore}
            >
              {loadingMore ? (
                <>
                  <Loader2 aria-hidden="true" className="size-3.5 animate-spin" />
                  Loading older chats
                </>
              ) : (
                "Load older chats"
              )}
            </button>
          </div>
        ) : null}
      </div>
    </div>
  );
}
