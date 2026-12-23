/**
 * The shape the API sends when a coexistence finish has to ask which number to
 * connect. Kept free of React and alias imports so `node --test` can exercise
 * the parser without a bundler.
 */

/** One number Meta listed for the authorised WhatsApp Business account. */
export interface NumberChoice {
  phoneNumberId: string;
  displayPhoneNumber: string | null;
  verifiedName: string | null;
}

/** The body of a `409 NUMBER_CHOICE_REQUIRED` refusal, once validated. */
export interface NumberChoiceRequired {
  code: "NUMBER_CHOICE_REQUIRED";
  message: string;
  numbers: NumberChoice[];
  selectionToken: string;
}

function text(value: unknown): string | null {
  if (typeof value !== "string") return null;

  const trimmed = value.trim();
  return trimmed ? trimmed : null;
}

function numberFrom(value: unknown): NumberChoice | null {
  if (!value || typeof value !== "object") return null;

  const row = value as Record<string, unknown>;
  const phoneNumberId = text(row.phoneNumberId);
  if (!phoneNumberId) return null;

  return {
    phoneNumberId,
    displayPhoneNumber: text(row.displayPhoneNumber),
    verifiedName: text(row.verifiedName),
  };
}

/**
 * Reads the structured refusal, or returns null for anything else. A malformed
 * list is treated as no list: the wizard then shows the server's sentence
 * instead of a picker with nothing trustworthy in it.
 */
export function parseNumberChoice(
  code: string | undefined,
  details: unknown,
): NumberChoiceRequired | null {
  if (code !== "NUMBER_CHOICE_REQUIRED") return null;
  if (!details || typeof details !== "object") return null;

  const body = details as Record<string, unknown>;
  const selectionToken = text(body.selectionToken);
  if (!selectionToken || !Array.isArray(body.numbers)) return null;

  const numbers: NumberChoice[] = [];
  for (const entry of body.numbers) {
    const number = numberFrom(entry);
    if (!number) return null;
    numbers.push(number);
  }

  if (numbers.length === 0) return null;

  return {
    code: "NUMBER_CHOICE_REQUIRED",
    message: text(body.message) ?? "Choose which WhatsApp number to connect.",
    numbers,
    selectionToken,
  };
}

/** What a button in the picker reads: the display number, else Meta's id. */
export function numberChoiceLabel(number: NumberChoice): string {
  return number.displayPhoneNumber ?? `Number ID ${number.phoneNumberId}`;
}
