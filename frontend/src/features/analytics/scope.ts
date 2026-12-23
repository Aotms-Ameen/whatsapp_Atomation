/**
 * Pure readings of the workspace numbers the analytics screen can pick from.
 *
 * Kept free of React and runtime alias imports so `node --test` can exercise
 * them without a bundler.
 */
import type { WorkspaceNumber } from "@/lib/workspace/accounts";

type NumberFacts = Pick<
  WorkspaceNumber,
  | "id"
  | "accountId"
  | "label"
  | "isDefault"
  | "phoneNumberId"
  | "displayPhoneNumber"
  | "verifiedName"
  | "businessAccountId"
  | "businessName"
  | "status"
>;

function clean(value: string | null | undefined): string | null {
  const text = value?.trim();
  return text ? text : null;
}

/**
 * A number the analytics picker can offer.
 *
 * Disconnected rows keep their stored history but have no working token, so
 * the API would refuse a named request for them; leaving them out keeps the
 * picker honest.
 */
export function usableAnalyticsNumbers(
  accounts: readonly WorkspaceNumber[],
): WorkspaceNumber[] {
  return accounts.filter((account) => account.status !== "DISCONNECTED");
}

/** The name on a number picker option: label, then phone, then Meta's name. */
export function analyticsNumberTitle(
  number: Pick<
    NumberFacts,
    "label" | "displayPhoneNumber" | "verifiedName" | "phoneNumberId"
  >,
): string {
  return (
    clean(number.label) ??
    clean(number.displayPhoneNumber) ??
    clean(number.verifiedName) ??
    `Number ID ${number.phoneNumberId}`
  );
}

/** The second line under the picker: what the title did not say, plus its WABA. */
export function analyticsNumberDetail(number: NumberFacts): string {
  const title = analyticsNumberTitle(number);
  const candidates = [
    clean(number.displayPhoneNumber),
    clean(number.verifiedName),
    clean(number.businessName),
    number.businessAccountId.trim()
      ? `WABA ${number.businessAccountId.trim()}`
      : null,
  ];

  const parts = candidates.filter(
    (value, index): value is string =>
      value !== null && value !== title && candidates.indexOf(value) === index,
  );

  return parts.join(" · ");
}

/** One number from the workspace list, by either id field it carries. */
export function findAnalyticsNumber(
  numbers: readonly WorkspaceNumber[],
  accountId: string | null | undefined,
): WorkspaceNumber | null {
  const wanted = clean(accountId);
  if (!wanted) return null;

  return (
    numbers.find(
      (number) => number.id === wanted || number.accountId === wanted,
    ) ?? null
  );
}

/**
 * Which number scopes the analytics screen.
 *
 * Order: the id asked for (URL) when it still names a usable number, then the
 * workspace default, then the default flag, then the first usable number. Null
 * when the workspace holds no usable number at all, so the API's own default
 * stays in charge.
 */
export function resolveAnalyticsAccountId(
  numbers: readonly WorkspaceNumber[],
  requestedAccountId: string | null | undefined,
  defaultAccountId?: string | null,
): string | null {
  if (numbers.length === 0) return null;

  const requested = findAnalyticsNumber(numbers, requestedAccountId);
  if (requested) return requested.id;

  const statedDefault = findAnalyticsNumber(numbers, defaultAccountId);
  if (statedDefault) return statedDefault.id;

  const flaggedDefault = numbers.find((number) => number.isDefault);
  if (flaggedDefault) return flaggedDefault.id;

  return numbers[0]?.id ?? null;
}

/** Reads `accountId` out of a query string, treating blanks as absent. */
export function analyticsAccountFromSearch(search: string): string | null {
  const params = new URLSearchParams(
    search.startsWith("?") ? search.slice(1) : search,
  );

  return clean(params.get("accountId"));
}

/** The same link with `accountId` set (or removed when blank). */
export function withAnalyticsAccountQuery(
  href: string,
  accountId: string | null | undefined,
): string {
  const wanted = clean(accountId);
  const hashAt = href.indexOf("#");
  const hash = hashAt >= 0 ? href.slice(hashAt) : "";
  const base = hashAt >= 0 ? href.slice(0, hashAt) : href;
  const queryAt = base.indexOf("?");
  const path = queryAt >= 0 ? base.slice(0, queryAt) : base;
  const query = queryAt >= 0 ? base.slice(queryAt + 1) : "";
  const params = new URLSearchParams(query);

  if (wanted) params.set("accountId", wanted);
  else params.delete("accountId");

  const next = params.toString();
  return `${path}${next ? `?${next}` : ""}${hash}`;
}
