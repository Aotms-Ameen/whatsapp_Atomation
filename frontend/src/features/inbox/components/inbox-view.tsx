"use client";

import * as React from "react";
import { Inbox, Loader2 } from "lucide-react";

import { StatusDot } from "@/components/ui/status-dot";
import { useAccess } from "@/components/workspace/access-provider";
import { ConnectWhatsAppAction } from "@/components/workspace/connect-whatsapp";
import { EmptyState } from "@/components/workspace/empty-state";
import { subscribeContactsChanged } from "@/lib/contacts-sync";
import { cn } from "@/lib/utils";

import {
  ApiError,
  fetchAgents,
  fetchConversations,
  fetchInboxNumbers,
  fetchSummary,
  fetchThread,
  markRead,
  searchInboxContacts,
  startInboxConversation,
  type Conversation,
  type ConversationFilters,
  type InboxAgent,
  type InboxDirectoryContact,
  type InboxMessage,
  type InboxNote,
  type InboxNumber,
  type InboxSummary,
  type ThreadPayload,
} from "../api";
import {
  readRememberedAccountId,
  rememberInboxAccountId,
  resolveInboxAccountId,
  summaryFromNumber,
  threadBelongsToAccount,
  withInboxAccountQuery,
} from "../numbers";
import { ConversationList } from "./conversation-list";
import { MessageThread } from "./message-thread";

/** How often the open thread asks for new messages. */
const THREAD_POLL_MS = 3_000;
/** The queue and the header refresh on their own beat; both are heavier queries. */
const QUEUE_POLL_MS = 5_000;
const SEARCH_DEBOUNCE_MS = 300;
/** The address-book lookup is snappier than the queue's own filter. */
const CONTACT_DEBOUNCE_MS = 200;
/** How many recommended or matching contacts the search dropdown shows. */
const DIRECTORY_TAKE = 8;

/** Bounds for the queue pane. Narrower clips the preview; wider starves the thread. */
const LIST_DEFAULT = 392;
const LIST_MIN = 320;
const LIST_MAX = 640;

/**
 * The inbox's client boundary: it owns the queue, the open thread and the
 * polling, and each panel stays presentational.
 *
 * Realtime is polling because `EventSource` cannot carry the bearer token the
 * API requires; three seconds is below the point where a reply feels late.
 */
export function InboxView({
  initialAccountId,
  initialConversationId,
  initialContactId,
  viewerId,
}: {
  /** `/workspace/inbox?accountId=<id>`, the number whose inbox to open. */
  initialAccountId?: string;
  /** `/workspace/inbox?conversation=<id>`, from a run's `Open` link. */
  initialConversationId?: string;
  /** `/workspace/inbox?contactId=<id>`, from the address book's "Open in Inbox". */
  initialContactId?: string;
  /** The signed-in member; the thread's own queue is scoped by the server. */
  viewerId?: string | null;
}) {
  const { role } = useAccess();
  const owner = role === "OWNER";

  const [summary, setSummary] = React.useState<InboxSummary | null>(null);
  const [numbers, setNumbers] = React.useState<InboxNumber[] | null>(null);
  const [accountId, setAccountId] = React.useState<string | null>(null);
  const [agents, setAgents] = React.useState<InboxAgent[]>([]);
  const [conversations, setConversations] = React.useState<Conversation[]>([]);
  const [thread, setThread] = React.useState<ThreadPayload | null>(null);
  const [selectedId, setSelectedId] = React.useState<string | null>(
    initialConversationId ?? null,
  );

  const [search, setSearch] = React.useState("");
  const [filters, setFilters] = React.useState<ConversationFilters>({});

  const [booted, setBooted] = React.useState(false);
  const [listLoading, setListLoading] = React.useState(true);
  const [loadingMore, setLoadingMore] = React.useState(false);
  /**
   * Where the loaded queue currently ends, as the server's own token. Null
   * means every page has been read and the list has nothing left to ask for.
   */
  const [nextCursor, setNextCursor] = React.useState<string | null>(null);
  const [threadLoading, setThreadLoading] = React.useState(
    initialConversationId !== undefined,
  );
  const [error, setError] = React.useState<string | null>(null);

  // The address book behind the search dropdown, and the contact whose chat
  // is being opened or started right now.
  const [directory, setDirectory] = React.useState<InboxDirectoryContact[]>([]);
  const [directoryLoading, setDirectoryLoading] = React.useState(false);
  const [directoryTick, setDirectoryTick] = React.useState(0);
  const [startingContactId, setStartingContactId] = React.useState<string | null>(
    null,
  );
  const startingRef = React.useRef(false);

  // The queue's width belongs to the divider, so it lives in state rather than
  // CSS: dragging has to survive re-renders without snapping back.
  const [listWidth, setListWidth] = React.useState(LIST_DEFAULT);
  const drag = React.useRef<{ x: number; width: number } | null>(null);

  // The polling and action callbacks need the current filters without being
  // re-created every time a select changes.
  const filtersRef = React.useRef(filters);
  React.useEffect(() => {
    filtersRef.current = filters;
  }, [filters]);

  /**
   * The cursor the next page starts from. A ref as well as state because a
   * scroll can ask twice before an answer lands, and reading the state there
   * would hand the same cursor to both pages.
   */
  const cursorRef = React.useRef<string | null>(null);

  /** One page at a time, however hard the list is scrolled. */
  const loadingMoreRef = React.useRef(false);

  /**
   * The bubbles this agent hid, by id. The server already leaves them out, but
   * a poll that was in flight when the hide landed still carries them, so the
   * ids are filtered again after every merge and cleared when the thread
   * changes.
   */
  const hiddenRef = React.useRef<Set<string>>(new Set());

  /** The thread on screen. The polls read it without being re-created. */
  const selectedRef = React.useRef<string | null>(selectedId);

  /**
   * The selected number, mirrored for callbacks and polls so they can name it
   * without being re-created on every switch. Null means no number is chosen;
   * `numbers` being null means the list has not arrived yet.
   */
  const accountRef = React.useRef<string | null>(null);
  const numbersRef = React.useRef<InboxNumber[] | null>(null);
  const threadRef = React.useRef<ThreadPayload | null>(null);
  const listRef = React.useRef<Conversation[]>([]);
  const bootedRef = React.useRef(false);
  /** Orders summary reads against each other so a stale one cannot overwrite. */
  const summaryRevision = React.useRef(0);

  /**
   * Threads whose read receipt is in flight. Opening a conversation and a poll
   * landing in the same second must not send two receipts, nor lose the second.
   */
  const readingRef = React.useRef<Set<string>>(new Set());

  React.useEffect(() => {
    selectedRef.current = selectedId;
  }, [selectedId]);

  React.useEffect(() => {
    accountRef.current = accountId;
  }, [accountId]);

  React.useEffect(() => {
    numbersRef.current = numbers;
  }, [numbers]);

  React.useEffect(() => {
    threadRef.current = thread;
  }, [thread]);

  React.useEffect(() => {
    listRef.current = conversations;
  }, [conversations]);

  React.useEffect(() => {
    bootedRef.current = booted;
  }, [booted]);

  /**
   * Marks a conversation read — here and on the server — and takes its number
   * off the header count.
   *
   * The queue is its own snapshot, taken on a different beat: a customer who
   * writes while the thread is open puts the badge back, and a list read that
   * left before the first receipt landed puts it back too. Both are answered by
   * asking again whenever the server still says the open thread is unread — a
   * conversation you are looking at is read, and stays read.
   */
  const settleRead = React.useCallback((id: string, unread: number): void => {
    if (unread <= 0 || readingRef.current.has(id)) return;

    readingRef.current.add(id);

    void (async () => {
      try {
        await markRead(id).catch(() => undefined);

        setConversations((rows) =>
          rows.map((row) => (row.id === id ? { ...row, unreadCount: 0 } : row)),
        );
        setSummary((current) =>
          current && current.unread > 0
            ? { ...current, unread: Math.max(0, current.unread - unread) }
            : current,
        );
        setNumbers((rows) =>
          rows && accountRef.current
            ? rows.map((row) =>
                row.id === accountRef.current
                  ? { ...row, unread: Math.max(0, row.unread - unread) }
                  : row,
              )
            : rows,
        );
      } finally {
        readingRef.current.delete(id);
      }
    })();
  }, []);

  const refreshList = React.useCallback(async (): Promise<void> => {
    const asked = filtersRef.current;

    // No number chosen (none connected) means there is no inbox to poll.
    if (!asked.accountId) return;

    try {
      const next = await fetchConversations(asked);
      const open = selectedRef.current;

      // The filters changed while this was in flight, so these rows answer a
      // question the screen no longer asks: merging them would drop the queue
      // back to the unfiltered one.
      if (filtersRef.current !== asked) return;

      // Merged, not replaced. A poll only ever re-reads the first page, and
      // replacing with it is what used to throw away every page scrolled for.
      setConversations((rows) => mergeHead(rows, next.conversations, open));

      const row = next.conversations.find((item) => item.id === open);
      if (row) settleRead(row.id, row.unreadCount);
    } catch {
      // A failed background refresh keeps the rows already on screen.
    }
  }, [settleRead]);

  /**
   * The page below the one on screen, appended.
   *
   * Nothing already loaded is re-read: the head is the poll's job, and asking
   * for the top again would walk the queue back to where the agent began.
   */
  const loadMore = React.useCallback(async (): Promise<void> => {
    const cursor = cursorRef.current;

    if (!cursor || loadingMoreRef.current) return;

    const asked = filtersRef.current;
    loadingMoreRef.current = true;
    setLoadingMore(true);

    try {
      const next = await fetchConversations(asked, cursor);

      // Read under filters that have since changed: the page belongs to a
      // queue nobody is looking at, and its cursor would skip whatever the
      // new queue ended with.
      if (filtersRef.current !== asked) return;

      // `?? null` rather than the field as it arrives: a bundle deployed ahead
      // of its server is answered without a `nextCursor`, and `undefined`
      // would read on screen as "there is more" with no way to ask for it.
      const end = next.nextCursor ?? null;

      setConversations((rows) => appendPage(rows, next.conversations));
      cursorRef.current = end;
      setNextCursor(end);
    } catch {
      // The button and the scroll both ask again: a failed page is not a dead end.
    } finally {
      loadingMoreRef.current = false;
      setLoadingMore(false);
    }
  }, []);

  const refreshSummary = React.useCallback(async (): Promise<void> => {
    const asked = accountRef.current;

    if (!asked) return;

    const at = ++summaryRevision.current;

    try {
      const next = await fetchSummary(asked);

      // The switcher moved while this was in flight: these counters describe
      // a number the screen is no longer showing.
      if (accountRef.current !== asked || summaryRevision.current !== at) return;
      setSummary(next);
    } catch {
      // Same: the header may lag a moment rather than disappearing.
    }
  }, []);

  /**
   * Moves the whole screen to another number: URL, memory, queue, summary and
   * contacts follow the selection. The open thread stays only when it belongs
   * to the number being opened; otherwise it is cleared so the composer can
   * never sit on a conversation another number owns.
   */
  const switchAccount = React.useCallback(
    (
      nextId: string | null,
      options: {
        persist?: boolean;
        syncUrl?: boolean;
        provisional?: InboxNumber | null;
      } = {},
    ): void => {
      const previous = accountRef.current;

      if (previous === nextId) return;

      accountRef.current = nextId;
      setAccountId(nextId);

      if (options.persist !== false) rememberInboxAccountId(nextId);
      if (options.syncUrl !== false) syncAccountUrl(nextId);

      const openId = selectedRef.current;

      if (openId) {
        const openThread = threadRef.current;
        const ownerAccountId =
          openThread?.conversation.id === openId
            ? openThread.conversation.account?.id
            : listRef.current.find((row) => row.id === openId)?.account?.id;

        if (!threadBelongsToAccount(ownerAccountId, nextId)) {
          selectedRef.current = null;
          setSelectedId(null);
          setThread(null);
          setThreadLoading(false);
          hiddenRef.current = new Set();
        }
      }

      // A page belongs to the filters it was read under: start the new number
      // at page one with an empty queue, so the old number's rows never show
      // under the new number while its first page is in flight.
      cursorRef.current = null;
      setNextCursor(null);
      loadingMoreRef.current = false;
      setLoadingMore(false);
      setConversations([]);
      listRef.current = [];
      setListLoading(true);
      setError(null);

      // Other filters stay; only the number changed.
      setFilters((current) => ({
        ...current,
        accountId: nextId ?? undefined,
      }));

      summaryRevision.current += 1;

      if (!nextId) {
        setSummary(null);
        return;
      }

      const provisional =
        options.provisional ??
        numbersRef.current?.find((number) => number.id === nextId) ??
        null;

      if (provisional) setSummary(summaryFromNumber(provisional));

      const asked = nextId;
      const at = summaryRevision.current;

      fetchSummary(asked)
        .then((next) => {
          if (accountRef.current === asked && summaryRevision.current === at) {
            setSummary(next);
          }
        })
        .catch(() => {
          // The provisional facts stay until the next poll retries.
        });
    },
    [],
  );

  /**
   * The switcher's badges, re-read on the queue's own beat so a new message
   * shows on a number the agent is not looking at. A number that disappeared
   * (disconnected elsewhere) falls back to what is still live.
   */
  const refreshNumbers = React.useCallback(async (): Promise<void> => {
    try {
      const catalog = await fetchInboxNumbers();

      numbersRef.current = catalog.numbers;
      setNumbers(catalog.numbers);

      const current = accountRef.current;

      if (current && catalog.numbers.some((number) => number.id === current)) {
        return;
      }

      const nextId = resolveInboxAccountId(catalog.numbers, {
        rememberedAccountId: current,
        defaultAccountId: catalog.defaultAccountId,
      });

      if (nextId !== current) {
        switchAccount(nextId, {
          persist: nextId !== null,
          provisional:
            catalog.numbers.find((number) => number.id === nextId) ?? null,
        });
      }
    } catch {
      // The switcher keeps the last list; the next poll tries again.
    }
  }, [switchAccount]);

  // First paint: the numbers decide which inbox this is and the agents decide
  // who can be assigned inside it. The resolved number's summary is read
  // before the screen shows, so a workspace with a number never flashes the
  // "connect a number" state while its first summary is in flight.
  React.useEffect(() => {
    let active = true;

    void (async () => {
      try {
        const [catalog, agentList] = await Promise.all([
          fetchInboxNumbers(),
          fetchAgents(),
        ]);

        if (!active) return;

        const resolvedId = resolveInboxAccountId(catalog.numbers, {
          urlAccountId: initialAccountId,
          rememberedAccountId: readRememberedAccountId(),
          defaultAccountId: catalog.defaultAccountId,
        });

        numbersRef.current = catalog.numbers;
        accountRef.current = resolvedId;

        setNumbers(catalog.numbers);
        setAgents(agentList.agents);
        setAccountId(resolvedId);
        setFilters((current) => ({
          ...current,
          accountId: resolvedId ?? undefined,
        }));

        if (resolvedId) {
          rememberInboxAccountId(resolvedId);
          syncAccountUrl(resolvedId);
        }

        const nextSummary = resolvedId ? await fetchSummary(resolvedId) : null;

        if (!active) return;

        setSummary(nextSummary);
        setError(null);
      } catch (cause: unknown) {
        if (active) setError(readError(cause));
      } finally {
        if (active) {
          bootedRef.current = true;
          setBooted(true);
        }
      }
    })();

    return () => {
      active = false;
    };
  }, [initialAccountId]);

  // Typing is debounced; everything else filters immediately.
  React.useEffect(() => {
    const timer = window.setTimeout(() => {
      const term = search.trim() || undefined;

      setFilters((current) =>
        current.search === term ? current : { ...current, search: term },
      );
    }, SEARCH_DEBOUNCE_MS);

    return () => window.clearTimeout(timer);
  }, [search]);

  // The address-book lookup that feeds the search dropdown: an empty box asks
  // for the recently updated contacts ("Recommended"), a term asks for
  // matches by name, number, or email.
  const directoryTerm = search.trim();

  React.useEffect(() => {
    if (!booted || !accountId) return;

    let active = true;

    const timer = window.setTimeout(() => {
      setDirectoryLoading(true);

      searchInboxContacts(directoryTerm || undefined, DIRECTORY_TAKE, accountId)
        .then((next) => {
          if (active) setDirectory(next.contacts);
        })
        .catch(() => {
          // The dropdown keeps the last list; the next focus or keystroke asks again.
        })
        .finally(() => {
          if (active) setDirectoryLoading(false);
        });
    }, CONTACT_DEBOUNCE_MS);

    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [directoryTerm, directoryTick, accountId, booted]);

  // Saving, importing or deleting a contact in the address book — in this tab
  // or another one — refreshes the suggested contacts without a reload. The
  // bus also fires when the tab regains focus, so a sleeping tab catches up.
  React.useEffect(() => {
    return subscribeContactsChanged(() => {
      setDirectoryTick((value) => value + 1);
    });
  }, []);

  React.useEffect(() => {
    if (!booted || !filters.accountId) return;

    let active = true;

    // A page belongs to the filters it was read under. Until the first page of
    // the new queue lands there is nothing to continue from, so the list stops
    // offering a page that would come from the old one.
    cursorRef.current = null;

    fetchConversations(filters)
      .then((next) => {
        if (!active) return;

        const end = next.nextCursor ?? null;

        setConversations(next.conversations);
        cursorRef.current = end;
        setNextCursor(end);
      })
      .catch((cause: unknown) => {
        if (active) setError(readError(cause));
      })
      .finally(() => {
        if (active) setListLoading(false);
      });

    return () => {
      active = false;
    };
  }, [filters, booted]);

  /**
   * How many answers this screen has installed for the open thread. A read
   * remembers the value it saw when it was issued and drops its answer if the
   * screen moved on meanwhile: the write's own answer is newer than anything
   * a read that started before it could return. The poll moves the counter
   * when it starts as well as when it lands, so a poll arriving first is not
   * overwritten by a refresh that began before it. Without the stamp, a poll
   * or a re-read still in flight can put a status back that a colleague's
   * change (or our own) already replaced.
   */
  const revision = React.useRef(0);

  // While a thread is open, poll it. Stopping is part of the cleanup, so a
  // fast switch between conversations cannot leave two timers running.
  React.useEffect(() => {
    if (!selectedId) return;

    let active = true;
    let timer = 0;

    const tick = async (): Promise<void> => {
      // Starting the poll also moves the counter: every read issued before it
      // is older than what this poll will return, and must not land after it.
      const at = ++revision.current;

      try {
        const next = await fetchThread(selectedId);

        if (active && revision.current === at) {
          setThread((current) =>
            withoutHidden(hiddenRef.current, mergeThread(current, next)),
          );
          // A message that arrived while this thread was on screen is read.
          settleRead(selectedId, next.conversation.unreadCount);
        }
      } catch {
        // Polling is best effort; the next tick tries again.
      }

      if (active) timer = window.setTimeout(tick, THREAD_POLL_MS);
    };

    timer = window.setTimeout(tick, THREAD_POLL_MS);

    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [selectedId, settleRead]);

  // Nothing is pushed to the browser, so the queue and the unread counters
  // refresh themselves while the page is open. Without this, a message from a
  // customer who is not the open thread — and every new conversation — only
  // appeared after a reload.
  React.useEffect(() => {
    let active = true;
    let timer = 0;

    const tick = async (): Promise<void> => {
      if (bootedRef.current) {
        // The queue, its summary and the switcher's per-number badges share
        // one beat; the switcher also notices a number that disappeared.
        await Promise.all([refreshList(), refreshSummary(), refreshNumbers()]);
      }

      if (active) timer = window.setTimeout(tick, QUEUE_POLL_MS);
    };

    timer = window.setTimeout(tick, QUEUE_POLL_MS);

    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [refreshList, refreshSummary, refreshNumbers]);

  const openConversation = React.useCallback(
    async (id: string): Promise<void> => {
      setSelectedId(id);
      setThread(null);
      setThreadLoading(true);
      setError(null);
      hiddenRef.current = new Set();

      try {
        const next = await fetchThread(id);
        setThread(next);
        settleRead(id, next.conversation.unreadCount);
      } catch (cause) {
        setError(readError(cause));
      } finally {
        setThreadLoading(false);
      }
    },
    [settleRead],
  );

  // The link carries an id, not a loaded thread. It is opened from a timer
  // rather than straight from the effect for the same reason the polls above
  // are: opening sets the thread's own state, and React's lint rules reject a
  // state update inside an effect body. `openConversation` is memoised on a
  // stable callback, so this runs once per linked id.
  React.useEffect(() => {
    if (!initialConversationId) return;

    const timer = window.setTimeout(() => {
      void openConversation(initialConversationId);
    }, 0);

    return () => window.clearTimeout(timer);
  }, [initialConversationId, openConversation]);

  /**
   * Opens a contact's chat. With an existing conversation the thread is read
   * straight away; otherwise the server finds or creates an empty one. No
   * message is sent here, so the composer stays template-only until the
   * customer writes back.
   */
  const openContact = React.useCallback(
    async (
      contactId: string,
      conversationId?: string | null,
    ): Promise<void> => {
      if (conversationId) {
        await openConversation(conversationId);
        return;
      }

      // One start at a time: a double click or a replayed deep link must not
      // race two opens for the same contact.
      if (startingRef.current) return;

      startingRef.current = true;
      setStartingContactId(contactId);
      setError(null);

      try {
        const result = await startInboxConversation(
          contactId,
          accountRef.current ?? undefined,
        );

        // A brand-new thread may sit outside the first page the queue loaded.
        // Putting it at the head makes it visible in the list immediately; the
        // next poll merges the server's own ordering over it.
        setConversations((rows) =>
          mergeHead(rows, [result.conversation], result.conversation.id),
        );

        if (result.created) {
          void refreshSummary();
          // The contact now has a thread: refresh the "Open chat" hint.
          setDirectoryTick((value) => value + 1);
        }

        await openConversation(result.conversation.id);
      } catch (cause) {
        setError(readError(cause));
      } finally {
        startingRef.current = false;
        setStartingContactId(null);
      }
    },
    [openConversation, refreshSummary],
  );

  // `/workspace/inbox?contactId=<id>` comes from the address book's "Open in
  // Inbox" action. The parameter is stripped at once so a reload does not
  // replay the handoff, then the thread is found or created from the timer for
  // the same reason the `?conversation=` link above is.
  React.useEffect(() => {
    if (!initialContactId || !booted) return;

    const url = new URL(window.location.href);

    if (url.searchParams.has("contactId")) {
      url.searchParams.delete("contactId");
      window.history.replaceState(
        null,
        "",
        `${url.pathname}${url.search}${url.hash}`,
      );
    }

    // No live number to start the chat on: the empty state is the answer.
    if (!accountRef.current) return;

    const timer = window.setTimeout(() => {
      void openContact(initialContactId);
    }, 0);

    return () => window.clearTimeout(timer);
  }, [booted, initialContactId, openContact]);

  function handleSent(message: InboxMessage, ahead: InboxMessage[] = []): void {
    setThread((current) =>
      current
        ? {
            ...current,
            // The files and pictures arrive first, then the card that hands
            // them over, which is the order the customer's phone shows.
            messages: [...current.messages, ...ahead, message],
            conversation: {
              ...current.conversation,
              lastMessageAt: message.createdAt,
              lastMessagePreview: message.body ?? "[attachment]",
            },
          }
        : current,
    );

    void refreshList();
  }

  function handleStartContact(contact: InboxDirectoryContact): void {
    void openContact(contact.id, contact.conversationId);
  }

  function handleNoted(note: InboxNote): void {
    setThread((current) =>
      current ? { ...current, notes: [...current.notes, note] } : current,
    );
  }

  /**
   * Meta keeps one reaction per sender per message, so a new chip retires ours
   * on the same target and a removal leaves nothing at all. The server has
   * already made that change; this mirrors it so the bubble agrees before the
   * next poll catches up.
   */
  function handleReaction(targetId: string, message: InboxMessage | null): void {
    setThread((current) => {
      if (!current) return current;

      const kept = current.messages.filter(
        (row) =>
          !(
            row.direction === "OUTBOUND" &&
            row.kind === "REACTION" &&
            row.quotedMessageId === targetId
          ),
      );

      return { ...current, messages: message ? [...kept, message] : kept };
    });
  }

  function handleChanged(conversation: Conversation): void {
    // A write's answer is the newest thing this screen has seen: anything a
    // read started before it returns must not replace it.
    revision.current += 1;

    setThread((current) =>
      current?.conversation.id === conversation.id
        ? { ...current, conversation }
        : current,
    );

    const open = conversation.id === selectedRef.current;

    setConversations((rows) =>
      rows.map((row) =>
        row.id === conversation.id
          ? { ...conversation, unreadCount: open ? 0 : conversation.unreadCount }
          : row,
      ),
    );
  }

  /**
   * A write the thread made itself — a stage change, or a follow-up closed.
   *
   * The row is re-read here, in the component that owns the data, so the
   * answer can be sequenced against the poll: `revision` moves first, and any
   * read still in flight from before the write is dropped when it comes back.
   * The re-read is what keeps a manual "not interested" from showing the
   * follow-up it cancelled server-side.
   */
  async function handleWritten(): Promise<void> {
    revision.current += 1;

    const id = selectedRef.current;
    if (!id) return;

    const at = revision.current;

    try {
      const next = await fetchThread(id);
      if (revision.current !== at || selectedRef.current !== id) return;
      handleChanged(next.conversation);
    } catch {
      // The poll reads the row on its next beat.
    }
  }

  /**
   * A hidden bubble leaves now rather than at the next poll, and the queue is
   * re-read because the conversation's preview may have changed with it.
   */
  function handleMessageHidden(messageId: string): void {
    hiddenRef.current.add(messageId);

    setThread((current) =>
      current
        ? {
            ...current,
            messages: current.messages.filter((row) => row.id !== messageId),
          }
        : current,
    );

    void refreshList();
  }

  function handleDeleted(): void {
    setSelectedId(null);
    setThread(null);
    void refreshList();
    void refreshSummary();
    void refreshNumbers();
  }

  function startResize(event: React.PointerEvent<HTMLDivElement>): void {
    drag.current = { x: event.clientX, width: listWidth };
    event.currentTarget.setPointerCapture(event.pointerId);
  }

  function moveResize(event: React.PointerEvent<HTMLDivElement>): void {
    const origin = drag.current;

    if (!origin) return;

    setListWidth(clampWidth(origin.width + event.clientX - origin.x));
  }

  function stopResize(event: React.PointerEvent<HTMLDivElement>): void {
    if (!drag.current) return;

    drag.current = null;
    event.currentTarget.releasePointerCapture(event.pointerId);
  }

  /** The divider is focusable, so it must answer the keyboard too. */
  function nudge(event: React.KeyboardEvent<HTMLDivElement>): void {
    const step =
      event.key === "ArrowLeft" ? -16 : event.key === "ArrowRight" ? 16 : 0;

    if (step === 0) return;

    event.preventDefault();
    setListWidth((width) => clampWidth(width + step));
  }

  if (!booted) {
    return (
      <div className="grid h-full place-items-center bg-card">
        <Loader2 className="size-5 animate-spin text-muted-foreground" />
      </div>
    );
  }

  if (error && !summary) {
    return (
      <div className="grid h-full place-items-center p-6">
        <EmptyState
          className="w-full max-w-md"
          description={error}
          icon={Inbox}
          title="The inbox could not be loaded"
        />
      </div>
    );
  }

  if (!summary?.channel) {
    return (
      <div className="grid h-full place-items-center p-6">
        <EmptyState
          action={<ConnectWhatsAppAction />}
          className="w-full max-w-md"
          description={
            owner
              ? "The inbox reads and replies from the numbers you connect on the WhatsApp page. Connect one number, or several — each gets its own inbox here."
              : "The workspace owner has not connected a WhatsApp number yet. Once a number is in, customer messages land in its inbox — you work the owner's numbers, never one of your own."
          }
          icon={Inbox}
          title={
            owner ? "Connect a WhatsApp number" : "No WhatsApp number connected"
          }
        />
      </div>
    );
  }

  return (
    <div
      // One card for the whole screen, filling the height the route hands it.
      // `h-full` rather than a viewport sum of its own: the route already owns
      // the geometry, and two places computing the same height is how a card
      // ends up a few pixels short of its frame.
      //
      // No border and no radius. Flush against the top bar and the sidebar, the
      // shell's own hairlines are the only edges on screen; a rounded corner
      // here would read as a widget floating on the page instead.
      //
      // `data-theme="inbox"` is what makes this card read as WhatsApp rather
      // than as the rest of the app: the scope in `globals.css` swaps the warm
      // roles for white, chat grey and green, and it stops at the card's edge,
      // so the sidebar behind it keeps the teal palette.
      data-theme="inbox"
      className="flex h-full min-h-0 flex-col overflow-hidden bg-card"
      style={{ "--inbox-list": `${listWidth}px` } as React.CSSProperties}
    >
      {/* The channel and the counts used to float above the card as a loose
          line, which cost a whole band of height and left the panel reading as
          a widget on a page. As the card's own top bar they are the window's
          title strip instead. */}
      <div className="flex shrink-0 items-center justify-between gap-2.5 border-b border-slate-200/80 bg-white/90 px-4 py-2.5 text-[12px] text-slate-500 backdrop-blur-xl sm:px-5">
        <span className="inline-flex min-w-0 items-center gap-2.5">
          <StatusDot
            label={summary.channel.live ? "Receiving" : "Waiting for Meta"}
            tone={summary.channel.live ? "live" : "pending"}
          />
          <span className="truncate font-semibold tracking-[-0.01em] text-slate-900">
            {summary.channel.verifiedName ?? "WhatsApp"}
          </span>
          {summary.channel.display ? (
            <span className="hidden truncate rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-600 sm:inline">
              {summary.channel.display}
            </span>
          ) : null}
          <span
            className={cn(
              "hidden shrink-0 rounded-full px-2 py-0.5 text-[10.5px] font-semibold md:inline",
              summary.channel.live
                ? "bg-blue-50 text-[#3b69c7]"
                : "bg-orange-50 text-orange-600",
            )}
          >
            {summary.channel.live ? "Live webhook" : "Awaiting webhook"}
          </span>
        </span>

        <div className="flex shrink-0 items-center gap-1.5 text-[11px] font-medium tabular-nums">
          <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-slate-700">
            {summary.counts.open} open
          </span>
          <span className="hidden rounded-full bg-slate-100 px-2.5 py-0.5 text-slate-600 sm:inline">
            {summary.counts.pending} pending
          </span>
          <span
            className={cn(
              "rounded-full px-2.5 py-0.5 font-semibold",
              summary.unread > 0
                ? "bg-[#fdba74] text-slate-950"
                : "bg-slate-100 text-slate-500",
            )}
          >
            {summary.unread} unread
          </span>
        </div>
      </div>

      {error ? (
        <p className="shrink-0 border-b border-destructive/20 bg-destructive/10 px-3 py-2 text-[11.5px] leading-relaxed text-destructive sm:px-4">
          {error}
        </p>
      ) : null}

      <div className="flex min-h-0 flex-1">
        <div
          className={cn(
            // The split needs room for both panes, so it starts at xl; below
            // that one pane at a time, the way a phone reads it.
            "min-h-0 min-w-0 flex-col border-border",
            "w-full xl:w-[var(--inbox-list)] xl:flex-none xl:border-r",
            selectedId ? "hidden xl:flex" : "flex",
          )}
        >
          <ConversationList
            contacts={directory}
            contactsLoading={directoryLoading}
            conversations={conversations}
            filters={filters}
            hasMore={nextCursor !== null}
            loading={listLoading}
            loadingMore={loadingMore}
            numbers={numbers ?? []}
            numbersLoading={numbers === null}
            owner={owner}
            search={search}
            selectedAccountId={accountId}
            selectedId={selectedId}
            startingContactId={startingContactId}
            unread={summary.unread}
            onFiltersChange={setFilters}
            onLoadMore={() => void loadMore()}
            onPickContact={handleStartContact}
            onSearchChange={setSearch}
            onSelect={(id) => void openConversation(id)}
            onSelectAccount={(id) => switchAccount(id)}
          />
        </div>

        <div
          role="separator"
          aria-label="Resize the conversation list"
          aria-orientation="vertical"
          aria-valuemax={LIST_MAX}
          aria-valuemin={LIST_MIN}
          aria-valuenow={listWidth}
          tabIndex={0}
          className="group hidden w-2 shrink-0 cursor-col-resize touch-none items-center justify-center outline-none transition-colors focus-visible:bg-brand/10 xl:flex"
          onKeyDown={nudge}
          onPointerCancel={stopResize}
          onPointerDown={startResize}
          onPointerMove={moveResize}
          onPointerUp={stopResize}
        >
          <span
            aria-hidden="true"
            className="h-12 w-px rounded-full bg-border transition-colors group-hover:bg-brand/50 group-focus-visible:bg-brand/60"
          />
        </div>

        <div
          className={cn(
            "min-h-0 min-w-0 flex-1",
            selectedId ? "block" : "hidden xl:block",
          )}
        >
          <MessageThread
            agents={agents}
            loading={threadLoading}
            thread={thread}
            viewerId={viewerId}
            onBack={() => setSelectedId(null)}
            onChanged={handleChanged}
            onWritten={() => void handleWritten()}
            onDeleted={handleDeleted}
            onMessage={handleSent}
            onMessageHidden={handleMessageHidden}
            onNote={handleNoted}
            onReaction={handleReaction}
          />
        </div>
      </div>
    </div>
  );
}

/**
 * The queue after a poll: the fresh first page, then every row below it that
 * the page did not just hand back.
 *
 * By id, not by position — a chat deep in the list that has just received a
 * message moves up into the page, and matching on where rows sit would leave
 * it on screen twice. The open thread is drawn without its badge even when
 * this snapshot left the server before the receipt landed: the thread on
 * screen is being read either way.
 */
function mergeHead(
  loaded: Conversation[],
  head: Conversation[],
  openId: string | null,
): Conversation[] {
  const fresh = head.map((row) =>
    row.id === openId && row.unreadCount > 0 ? { ...row, unreadCount: 0 } : row,
  );

  if (loaded.length === 0) return fresh;

  const shown = new Set(fresh.map((row) => row.id));
  const tail = loaded.filter((row) => !shown.has(row.id));

  return tail.length === 0 ? fresh : [...fresh, ...tail];
}

/**
 * One page below the other. A row the boundary handed back twice is dropped
 * rather than drawn twice: the keyset makes that unlikely, and a duplicate
 * would also duplicate its React key.
 */
function appendPage(
  loaded: Conversation[],
  page: Conversation[],
): Conversation[] {
  const shown = new Set(loaded.map((row) => row.id));

  return [...loaded, ...page.filter((row) => !shown.has(row.id))];
}

/**
 * A poll that started before the agent sent a message can land just after it.
 * Keeping the longer list means the echo of their own message never blinks out.
 */
function mergeThread(
  current: ThreadPayload | null,
  next: ThreadPayload,
): ThreadPayload {
  if (!current || current.conversation.id !== next.conversation.id) return next;

  return {
    conversation: next.conversation,
    messages:
      next.messages.length >= current.messages.length
        ? next.messages
        : current.messages,
    notes: next.notes.length >= current.notes.length ? next.notes : current.notes,
  };
}

/**
 * Drops the bubbles this agent hid. Applied after the merge above, because the
 * merge can prefer the client's longer list — which is exactly the list that
 * still holds a message the server has already hidden.
 */
function withoutHidden(
  hidden: Set<string>,
  thread: ThreadPayload | null,
): ThreadPayload | null {
  if (!thread || hidden.size === 0) return thread;

  const messages = thread.messages.filter((row) => !hidden.has(row.id));

  return messages.length === thread.messages.length
    ? thread
    : { ...thread, messages };
}

function readError(error: unknown): string {
  return error instanceof ApiError
    ? error.message
    : "The inbox could not be read. Try again.";
}

function clampWidth(width: number): number {
  return Math.min(LIST_MAX, Math.max(LIST_MIN, width));
}

/**
 * Writes the selected number into the URL without adding a history entry.
 * Other parameters and the hash are left as they were; the switcher owns only
 * `accountId`. Runs in the browser only — server rendering never calls it.
 */
function syncAccountUrl(accountId: string | null): void {
  if (typeof window === "undefined") return;

  const url = new URL(window.location.href);
  const search = withInboxAccountQuery(url.search, accountId);

  if (search === url.search) return;

  window.history.replaceState(null, "", `${url.pathname}${search}${url.hash}`);
}
