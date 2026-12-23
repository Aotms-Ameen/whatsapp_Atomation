import type { WorkspaceNumber } from "@/lib/workspace/accounts";

import type { CampaignSender } from "./api";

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
 * Numbers a campaign can be created with.
 *
 * A disconnected row keeps its history, and an existing pinned campaign keeps
 * pointing at it, but a new send never picks one: there is no working token
 * behind it.
 */
export function liveSenderNumbers(
  accounts: readonly WorkspaceNumber[],
): WorkspaceNumber[] {
  return accounts.filter((account) => account.status !== "DISCONNECTED");
}

/** The name on a sender picker option: label, then phone, then Meta's name. */
export function senderNumberTitle(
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

/** The second line under a sender option: what the title did not say, plus its WABA. */
export function senderNumberDetail(number: NumberFacts): string {
  const title = senderNumberTitle(number);
  const candidates = [
    clean(number.displayPhoneNumber),
    clean(number.verifiedName),
    clean(number.businessName),
    clean(number.businessAccountId)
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
export function findSenderNumber(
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
 * Which number a campaign form opens on when nobody picked one yet.
 *
 * Order: the workspace default, then the flagged default, then the first live
 * number. Null when the workspace holds no live number at all.
 */
export function resolveSenderAccountId(
  numbers: readonly WorkspaceNumber[],
  requestedAccountId: string | null | undefined,
  defaultAccountId?: string | null,
): string | null {
  if (numbers.length === 0) return null;

  const requested = findSenderNumber(numbers, requestedAccountId);
  if (requested) return requested.id;

  const statedDefault = findSenderNumber(numbers, defaultAccountId);
  if (statedDefault) return statedDefault.id;

  const flaggedDefault = numbers.find((number) => number.isDefault);
  if (flaggedDefault) return flaggedDefault.id;

  return numbers[0]?.id ?? null;
}

/** The number an unpinned draft sends from: the same order as the server. */
export function defaultSenderNumber(
  liveNumbers: readonly WorkspaceNumber[],
  defaultAccountId?: string | null,
): WorkspaceNumber | null {
  const id = resolveSenderAccountId(liveNumbers, null, defaultAccountId);
  return id ? findSenderNumber(liveNumbers, id) : null;
}

/**
 * Whether a template may be sent through a number.
 *
 * A template belongs to one WABA and only a number on that WABA can send it.
 * Legacy templates saved before WABAs were recorded (null) belong to the
 * default live number's WABA — the server applies the same rule on save.
 */
export function templateFitsSenderWaba(
  templateWaba: string | null | undefined,
  sender: Pick<WorkspaceNumber, "businessAccountId"> | null | undefined,
  defaultNumber: Pick<WorkspaceNumber, "businessAccountId"> | null | undefined,
): boolean {
  const senderWaba = clean(sender?.businessAccountId);
  if (!senderWaba) return false;

  const wanted = clean(templateWaba);

  if (wanted !== null) return wanted === senderWaba;

  const fallback = clean(defaultNumber?.businessAccountId);
  return fallback !== null && fallback === senderWaba;
}

/** Templates a sender's WABA can send, in the order the server returned them. */
export function templatesForSender<
  T extends { businessAccountId: string | null },
>(
  templates: readonly T[],
  sender: Pick<WorkspaceNumber, "businessAccountId"> | null | undefined,
  defaultNumber: Pick<WorkspaceNumber, "businessAccountId"> | null | undefined,
): T[] {
  return templates.filter((template) =>
    templateFitsSenderWaba(template.businessAccountId, sender, defaultNumber),
  );
}

export interface SenderOption {
  id: string;
  title: string;
  detail: string;
  live: boolean;
}

/**
 * The sender dropdown's rows: every live number, plus the campaign's current
 * pin when it is no longer live so editing never silently moves it.
 */
export function senderOptions(
  accounts: readonly WorkspaceNumber[],
  currentId: string | null | undefined,
): SenderOption[] {
  const live = liveSenderNumbers(accounts);
  const options: SenderOption[] = live.map((number) => ({
    id: number.id,
    title: senderNumberTitle(number),
    detail: senderNumberDetail(number),
    live: true,
  }));

  const wanted = clean(currentId);
  if (!wanted || options.some((option) => option.id === wanted)) {
    return options;
  }

  const pinned = findSenderNumber(accounts, wanted);

  if (pinned) {
    options.push({
      id: pinned.id,
      title: senderNumberTitle(pinned),
      detail: [senderNumberDetail(pinned), "Disconnected"]
        .filter(Boolean)
        .join(" · "),
      live: false,
    });
  } else {
    options.push({
      id: wanted,
      title: "Removed number",
      detail: "This number is no longer in the workspace.",
      live: false,
    });
  }

  return options;
}

export interface SenderFormState {
  loading: boolean;
  failed: boolean;
  editing: boolean;
  selectedSenderId: string | null;
  baselineSenderId: string | null;
  selectedNumber: Pick<
    WorkspaceNumber,
    "businessAccountId" | "status"
  > | null;
  template: { businessAccountId: string | null } | null;
  defaultNumber: Pick<WorkspaceNumber, "businessAccountId"> | null;
}

/**
 * What stops the sender choice from being saved, in the order to fix it.
 *
 * An existing campaign whose pinned number went away stays saveable while the
 * sender is left untouched: the payload omits it and the server keeps the pin.
 */
export function senderFormProblem(state: SenderFormState): string | null {
  if (state.failed) {
    return "The workspace numbers could not be read. Close this panel and try again.";
  }

  if (state.loading) {
    return "Reading the numbers this workspace can send from…";
  }

  if (state.selectedSenderId === null) {
    if (state.editing) return null;
    return "Connect a WhatsApp number before creating a campaign.";
  }

  if (state.editing && state.selectedSenderId === state.baselineSenderId) {
    return null;
  }

  if (!state.selectedNumber || state.selectedNumber.status === "DISCONNECTED") {
    return "Choose a live WhatsApp number to send from.";
  }

  if (
    state.template &&
    !templateFitsSenderWaba(
      state.template.businessAccountId,
      state.selectedNumber,
      state.defaultNumber,
    )
  ) {
    return "Choose a number on the same WhatsApp Business account as this campaign's template.";
  }

  return null;
}

export interface SenderSummary {
  title: string;
  detail: string | null;
  /** True while the campaign is unpinned and will use the default on first send. */
  pending: boolean;
}

/** The name a campaign's sending number is shown under in lists and detail. */
export function campaignSenderTitle(
  sender: Pick<
    CampaignSender,
    "id" | "label" | "displayPhoneNumber" | "verifiedName" | "status"
  >,
): string {
  return (
    clean(sender.label) ??
    clean(sender.displayPhoneNumber) ??
    clean(sender.verifiedName) ??
    (sender.status === null ? "Removed number" : "WhatsApp number")
  );
}

/** The sending number's two lines on the list and detail screens. */
export function campaignSenderSummary(
  campaign: Pick<CampaignWithSender, "whatsappAccountId" | "sender">,
): SenderSummary {
  const pending = campaign.whatsappAccountId === null;
  const sender = campaign.sender;

  if (!sender) {
    return {
      title: "No number connected",
      detail: pending
        ? "An unpinned draft uses the default number once one is connected."
        : "Connect a WhatsApp number before this campaign can send.",
      pending,
    };
  }

  const title = campaignSenderTitle(sender);

  if (sender.status === null) {
    return {
      title,
      detail: "This number is no longer in the workspace.",
      pending,
    };
  }

  const parts: string[] = [];

  if (pending) parts.push("Default number, pinned on first send");
  if (sender.status === "DISCONNECTED") parts.push("Disconnected");

  for (const fact of [
    clean(sender.displayPhoneNumber),
    clean(sender.verifiedName),
  ]) {
    if (fact && fact !== title && !parts.includes(fact)) parts.push(fact);
  }

  return {
    title,
    detail: parts.length > 0 ? parts.join(" · ") : null,
    pending,
  };
}

interface CampaignWithSender {
  whatsappAccountId: string | null;
  sender: CampaignSender | null;
}
