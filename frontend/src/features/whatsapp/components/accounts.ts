/**
 * Pure readings of one number's list row, shared by the owner's cards and the
 * read-only cards. Kept free of React and alias imports so `node --test` can
 * exercise them without a bundler.
 */
import type { AccountSummary } from "./api";

export type AccountHealthTone = "live" | "pending" | "error" | "off";

export interface AccountHealth {
  tone: AccountHealthTone;
  /** The status dot's label and the sentence beside it. */
  label: string;
  /** The short delivery sentence for the card's facts grid. */
  delivery: string;
}

type HealthFacts = Pick<AccountSummary, "status" | "receiving">;

type NameFacts = Pick<
  AccountSummary,
  "label" | "displayPhoneNumber" | "verifiedName" | "phoneNumberId"
>;

function clean(value: string | null | undefined): string | null {
  const text = value?.trim();
  return text ? text : null;
}

/** Disconnected rows stay listed so their history can be revived later. */
export function isDisconnected(account: Pick<AccountSummary, "status">): boolean {
  return account.status === "DISCONNECTED";
}

/**
 * The same precedence the sidebar uses: an error is named before a missing
 * handshake, and a delivery proves the pipe open just as well as Meta's GET.
 */
export function accountHealth(account: HealthFacts): AccountHealth {
  if (isDisconnected(account)) {
    return {
      tone: "off",
      label: "Disconnected — credentials removed, history kept",
      delivery: "Disconnected",
    };
  }

  if (account.status === "FAILED") {
    return {
      tone: "error",
      label: "Meta rejected the stored credentials",
      delivery: "Paused — credentials rejected",
    };
  }

  if (account.receiving) {
    return {
      tone: "live",
      label: "Connected and receiving events",
      delivery: "Meta events are arriving",
    };
  }

  return {
    tone: "pending",
    label: "Saved — waiting for Meta to confirm the webhook",
    delivery: "No deliveries yet",
  };
}

/** The name on a card: custom label, then the phone, then Meta's name, then the id. */
export function accountTitle(account: NameFacts): string {
  return (
    clean(account.label) ??
    clean(account.displayPhoneNumber) ??
    clean(account.verifiedName) ??
    `Number ID ${account.phoneNumberId}`
  );
}

/** The second line: what the title did not already say. Null when nothing is left. */
export function accountSubtitle(account: NameFacts): string | null {
  const title = accountTitle(account);

  for (const candidate of [account.displayPhoneNumber, account.verifiedName]) {
    const text = clean(candidate);
    if (text && text !== title) return text;
  }

  return null;
}

/** How long the business token has left, in the same words the live panel uses. */
export function tokenExpiryLabel(iso: string | null, now = Date.now()): string {
  if (!iso) return "Never expires";

  const at = Date.parse(iso);
  if (Number.isNaN(at)) return "Never expires";

  const days = Math.ceil((at - now) / 86_400_000);

  if (days <= 0) return "Expired — reconnect";

  return `in ${days} ${days === 1 ? "day" : "days"}`;
}
