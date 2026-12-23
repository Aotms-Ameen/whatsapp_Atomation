import type {
  ConversationAccount,
  InboxNumber,
  InboxSummary,
} from "./api";

/**
 * Where the browser remembers the last number the agent worked. Kept in
 * localStorage so a plain reload lands on the same inbox the URL did not name.
 */
export const INBOX_ACCOUNT_STORAGE_KEY = "aotms.inbox.account";

type NumberLike = Pick<
  InboxNumber,
  "id" | "label" | "displayPhoneNumber" | "verifiedName" | "phoneNumberId"
>;

type AccountLike = Pick<
  ConversationAccount,
  "label" | "displayPhoneNumber" | "verifiedName"
>;

function clean(value: string | null | undefined): string | null {
  const text = value?.trim();
  return text ? text : null;
}

/** The name on a number's pill: custom label, then the phone, then Meta's name. */
export function numberTitle(number: NumberLike): string {
  return (
    clean(number.label) ??
    clean(number.displayPhoneNumber) ??
    clean(number.verifiedName) ??
    `Number ID ${number.phoneNumberId}`
  );
}

/** The second line: what the title did not already say. Null when nothing is left. */
export function numberSubtitle(number: NumberLike): string | null {
  const title = numberTitle(number);
  const candidates = [
    clean(number.displayPhoneNumber),
    clean(number.verifiedName),
    clean(number.label),
  ];

  return candidates.find((value) => value !== null && value !== title) ?? null;
}

/** The number a thread belongs to, as the thread header names it. */
export function conversationAccountLabel(
  account: AccountLike | null | undefined,
): string | null {
  if (!account) return null;

  return (
    clean(account.displayPhoneNumber) ??
    clean(account.label) ??
    clean(account.verifiedName)
  );
}

/** A tooltip that says everything a truncated thread header cannot. */
export function conversationAccountTitle(
  account: AccountLike | null | undefined,
): string | null {
  if (!account) return null;

  const parts = [
    clean(account.label),
    clean(account.verifiedName),
    clean(account.displayPhoneNumber),
  ].filter((value): value is string => value !== null);

  const unique = parts.filter((value, index) => parts.indexOf(value) === index);

  return unique.length > 0 ? unique.join(" · ") : null;
}

/** One number from the switcher's list, by either id field it carries. */
export function findInboxNumber(
  numbers: readonly InboxNumber[],
  accountId: string | null | undefined,
): InboxNumber | null {
  const wanted = clean(accountId);
  if (!wanted) return null;

  return (
    numbers.find(
      (number) => number.id === wanted || number.accountId === wanted,
    ) ?? null
  );
}

export interface InboxAccountChoice {
  /** `?accountId=` from the page URL, when present. */
  urlAccountId?: string | null;
  /** The number this browser worked last. */
  rememberedAccountId?: string | null;
  /** The workspace default from `GET /v1/inbox/numbers`. */
  defaultAccountId?: string | null;
}

/**
 * Which number the queue opens.
 *
 * Order: the URL's number when it names a live one, then this browser's
 * remembered number when it is still live, then the workspace default, then
 * the first live number, then null. A disconnected number is not in the
 * numbers list, so a stale URL or memory falls through to a working inbox
 * instead of pinning the screen to a dead one.
 */
export function resolveInboxAccountId(
  numbers: readonly InboxNumber[],
  choice: InboxAccountChoice = {},
): string | null {
  if (numbers.length === 0) return null;

  const fromUrl = findInboxNumber(numbers, choice.urlAccountId);
  if (fromUrl) return fromUrl.id;

  const fromMemory = findInboxNumber(numbers, choice.rememberedAccountId);
  if (fromMemory) return fromMemory.id;

  const statedDefault = findInboxNumber(numbers, choice.defaultAccountId);
  if (statedDefault) return statedDefault.id;

  const flaggedDefault = numbers.find((number) => number.isDefault);
  if (flaggedDefault) return flaggedDefault.id;

  const live = numbers.find((number) => number.live);
  if (live) return live.id;

  // A connected number still waiting for Meta's handshake is an inbox too:
  // showing its queue is what lets the owner see it is waiting.
  return numbers[0]?.id ?? null;
}

/**
 * The current search string with `accountId` replaced, or removed when the
 * inbox has no number. Every other query parameter stays exactly as it was.
 */
export function withInboxAccountQuery(
  search: string,
  accountId: string | null | undefined,
): string {
  const params = new URLSearchParams(
    search.startsWith("?") ? search.slice(1) : search,
  );
  const wanted = clean(accountId);

  if (wanted) params.set("accountId", wanted);
  else params.delete("accountId");

  const next = params.toString();
  return next ? `?${next}` : "";
}

/** Reads `accountId` out of a query string, treating blanks as absent. */
export function inboxAccountFromSearch(search: string): string | null {
  const params = new URLSearchParams(
    search.startsWith("?") ? search.slice(1) : search,
  );

  return clean(params.get("accountId"));
}

/**
 * Whether an open conversation may stay on screen after the switcher moved.
 * A thread belongs to one number; keeping one that belongs elsewhere would
 * leave the thread open under an inbox that does not own it.
 */
export function threadBelongsToAccount(
  threadAccountId: string | null | undefined,
  selectedAccountId: string | null | undefined,
): boolean {
  const thread = clean(threadAccountId);
  const selected = clean(selectedAccountId);

  return thread !== null && selected !== null && thread === selected;
}

/** The selected number's own facts, shown while its scoped summary is fetched. */
export function summaryFromNumber(number: InboxNumber): InboxSummary {
  return {
    channel: {
      phoneNumberId: number.phoneNumberId,
      display: number.displayPhoneNumber,
      verifiedName: number.verifiedName,
      source: number.source,
      live: number.live,
    },
    counts: { ...number.counts },
    unread: number.unread,
  };
}

/** The slice of Web Storage this module needs, so tests can pass a fake. */
interface RememberedReader {
  getItem(key: string): string | null;
}

interface RememberedWriter extends RememberedReader {
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

function browserStorage(): Storage | null {
  try {
    return typeof window === "undefined" ? null : window.localStorage;
  } catch {
    return null;
  }
}

/** The last number worked in this browser, if storage is readable. */
export function readRememberedAccountId(
  storage?: RememberedReader | null,
): string | null {
  const store = storage === undefined ? browserStorage() : storage;
  if (!store) return null;

  try {
    return clean(store.getItem(INBOX_ACCOUNT_STORAGE_KEY));
  } catch {
    return null;
  }
}

/** Remembers a number for the next reload; null forgets the choice. */
export function rememberInboxAccountId(
  accountId: string | null | undefined,
  storage?: RememberedWriter | null,
): void {
  const store = storage === undefined ? browserStorage() : storage;
  if (!store) return;

  try {
    const wanted = clean(accountId);

    if (wanted) store.setItem(INBOX_ACCOUNT_STORAGE_KEY, wanted);
    else store.removeItem(INBOX_ACCOUNT_STORAGE_KEY);
  } catch {
    // Private mode or a full quota: remembering is a convenience, not a need.
  }
}
