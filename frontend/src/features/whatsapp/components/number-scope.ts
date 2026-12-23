/**
 * Pure readings of the workspace numbers the WhatsApp screens (QR codes,
 * business profile) can pick from.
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
 * A number a picker can act on.
 *
 * Disconnected rows keep their history but have no working token, so offering
 * one in the picker would only lead to a refusal when Meta is asked.
 */
export function usableNumbers(
  accounts: readonly WorkspaceNumber[],
): WorkspaceNumber[] {
  return accounts.filter((account) => account.status !== "DISCONNECTED");
}

/** The name on a number picker option: label, then phone, then Meta's name. */
export function numberTitle(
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
export function numberDetail(number: NumberFacts): string {
  const title = numberTitle(number);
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
export function findNumber(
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
 * Which number scopes a picker screen.
 *
 * Order: the id asked for (URL) when it still names a usable number, then the
 * workspace default, then the default flag, then the first usable number. Null
 * when the workspace holds no usable number at all.
 */
export function resolveAccountId(
  numbers: readonly WorkspaceNumber[],
  requestedAccountId: string | null | undefined,
  defaultAccountId?: string | null,
): string | null {
  if (numbers.length === 0) return null;

  const requested = findNumber(numbers, requestedAccountId);
  if (requested) return requested.id;

  const statedDefault = findNumber(numbers, defaultAccountId);
  if (statedDefault) return statedDefault.id;

  const flaggedDefault = numbers.find((number) => number.isDefault);
  if (flaggedDefault) return flaggedDefault.id;

  return numbers[0]?.id ?? null;
}

/** Reads `accountId` out of a query string, treating blanks as absent. */
export function accountFromSearch(search: string): string | null {
  const params = new URLSearchParams(
    search.startsWith("?") ? search.slice(1) : search,
  );

  return clean(params.get("accountId"));
}

/** The same link with `accountId` set (or removed when blank). */
export function withAccountQuery(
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
