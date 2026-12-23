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
 * A number a template screen can act on.
 *
 * A disconnected row is kept in the database so its history survives, but it
 * has no working token: offering it in a picker would only lead to a refusal
 * when the screen asks Meta anything.
 */
export function usableTemplateNumbers(
  accounts: readonly WorkspaceNumber[],
): WorkspaceNumber[] {
  return accounts.filter((account) => account.status !== "DISCONNECTED");
}

/** The name on a number picker option: label, then phone, then Meta's name. */
export function templateNumberTitle(
  number: Pick<
    WorkspaceNumber,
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

/** The second line under a picker option: what the title did not say, plus its WABA. */
export function templateNumberDetail(number: NumberFacts): string {
  const title = templateNumberTitle(number);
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

/** One number from a workspace list, by either id field it carries. */
export function findTemplateNumber(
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
 * Which number scopes a template screen.
 *
 * Order: the id asked for (URL or parent screen) when it still names a usable
 * number, then the workspace default, then the default flag, then the first
 * usable number. Null when the workspace holds no usable number at all.
 */
export function resolveTemplateAccountId(
  numbers: readonly WorkspaceNumber[],
  requestedAccountId: string | null | undefined,
  defaultAccountId?: string | null,
): string | null {
  if (numbers.length === 0) return null;

  const requested = findTemplateNumber(numbers, requestedAccountId);
  if (requested) return requested.id;

  const statedDefault = findTemplateNumber(numbers, defaultAccountId);
  if (statedDefault) return statedDefault.id;

  const flaggedDefault = numbers.find((number) => number.isDefault);
  if (flaggedDefault) return flaggedDefault.id;

  return numbers[0]?.id ?? null;
}

/**
 * An account whose number lives on a given WABA.
 *
 * Templates belong to a WABA, and every row on that WABA shares them. Used
 * where the row names the WABA but not which account's token to ride.
 */
export function accountIdForWaba(
  numbers: readonly WorkspaceNumber[],
  businessAccountId: string | null | undefined,
): string | null {
  const wanted = clean(businessAccountId);
  if (!wanted) return null;

  const match = numbers.find(
    (number) => number.businessAccountId.trim() === wanted,
  );

  return match?.id ?? null;
}

/** Reads `accountId` out of a query string, treating blanks as absent. */
export function templateAccountFromSearch(search: string): string | null {
  const params = new URLSearchParams(
    search.startsWith("?") ? search.slice(1) : search,
  );

  return clean(params.get("accountId"));
}

/** The same link with `accountId` set (or removed when blank). */
export function withTemplateAccountQuery(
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
