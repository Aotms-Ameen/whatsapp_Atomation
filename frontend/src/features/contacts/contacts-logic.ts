/**
 * Pure helpers for the workspace address book.
 *
 * Deliberately separate from the AOTMS CRM helpers
 * (`features/aotms-crm/contacts-logic.ts`): this module knows about labels,
 * country codes and alphabetical directory grouping, and nothing about CRM
 * identity/segment fields. Kept free of React and browser globals so
 * `frontend/tests/contacts-logic.test.mjs` can exercise it directly.
 */

export const MAX_LABELS = 10;
export const MAX_LABEL_LENGTH = 32;
/** One import carries at most this many rows (mirrors the server). */
export const MAX_IMPORT_ROWS = 5_000;

export type CountryCode = {
  dial: string;
  country: string;
  iso: string;
};

export const COUNTRY_CODES: CountryCode[] = [
  { dial: "+91", country: "India", iso: "IN" },
  { dial: "+1", country: "United States / Canada", iso: "US" },
  { dial: "+44", country: "United Kingdom", iso: "GB" },
  { dial: "+971", country: "United Arab Emirates", iso: "AE" },
  { dial: "+966", country: "Saudi Arabia", iso: "SA" },
  { dial: "+65", country: "Singapore", iso: "SG" },
  { dial: "+61", country: "Australia", iso: "AU" },
  { dial: "+49", country: "Germany", iso: "DE" },
  { dial: "+33", country: "France", iso: "FR" },
  { dial: "+27", country: "South Africa", iso: "ZA" },
  { dial: "+880", country: "Bangladesh", iso: "BD" },
  { dial: "+977", country: "Nepal", iso: "NP" },
  { dial: "+94", country: "Sri Lanka", iso: "LK" },
  { dial: "+92", country: "Pakistan", iso: "PK" },
  { dial: "+62", country: "Indonesia", iso: "ID" },
  { dial: "+60", country: "Malaysia", iso: "MY" },
  { dial: "+55", country: "Brazil", iso: "BR" },
];

export const DEFAULT_DIAL = "+91";

export type ContactLike = {
  name?: string;
  phone?: string;
  phoneDisplay?: string | null;
  email?: string;
  identity?: string;
  tags?: string[];
  createdAt?: string;
  lastSeenAt?: string | null;
};

export type EmailFilter = "any" | "with" | "without";
export type AddedFilter = "any" | "7d" | "30d" | "90d";
export type LastSeenFilter = "any" | "seen" | "never";

export interface ContactFilterOptions {
  email?: EmailFilter;
  added?: AddedFilter;
  lastSeen?: LastSeenFilter;
  /** Current time in ms; injectable so date filters are deterministic in tests. */
  now?: number;
}

const ADDED_WINDOW_DAYS: Record<Exclude<AddedFilter, "any">, number> = {
  "7d": 7,
  "30d": 30,
  "90d": 90,
};

export type ParsedContactRow = {
  name: string;
  phone: string;
  email: string;
  tags: string[];
};

export function parseCsv(input: string): string[][] {
  const rows: string[][] = [];
  let quoted = false;
  let value = "";
  let row: string[] = [];

  for (let i = 0; i < input.length; i++) {
    const ch = input[i];

    if (ch === '"') {
      if (quoted && input[i + 1] === '"') {
        value += '"';
        i++;
      } else {
        quoted = !quoted;
      }
    } else if (!quoted && (ch === "," || ch === "\n" || ch === "\r")) {
      row.push(value);
      value = "";
      if (ch !== ",") {
        if (row.some(Boolean)) rows.push(row);
        row = [];
        if (ch === "\r" && input[i + 1] === "\n") i++;
      }
    } else {
      value += ch;
    }
  }

  if (quoted) throw new Error("Unclosed quote");
  if (row.length || value) rows.push([...row, value]);
  return rows;
}

/**
 * Trim, collapse whitespace, drop empties and case-insensitive duplicates,
 * then cap the count and length. A string is split on `;` or `|`, which is
 * how a CSV `Labels` cell lists several labels.
 */
export function normaliseLabels(
  raw: readonly string[] | string | null | undefined,
): string[] {
  const values = typeof raw === "string" ? raw.split(/[;|]/) : (raw ?? []);
  const out: string[] = [];
  const seen = new Set<string>();

  for (const value of values) {
    if (typeof value !== "string") continue;

    const label = value.trim().replace(/\s+/g, " ").slice(0, MAX_LABEL_LENGTH).trim();
    if (!label) continue;

    const key = label.toLowerCase();
    if (seen.has(key)) continue;

    seen.add(key);
    out.push(label);
    if (out.length >= MAX_LABELS) break;
  }

  return out;
}

/** Labels from one CSV cell: `Priority; Wholesale; Diwali`. */
export function parseLabels(raw: string): string[] {
  return normaliseLabels(raw);
}

/**
 * Full `wa_id` digits for the API: a 10-digit Indian mobile gains +91; longer
 * numbers are already international. Leading `00` and trunk `0` are dropped
 * the same way the server's `normaliseWaId` drops them.
 */
export function toWaId(raw: string): string {
  let digits = String(raw ?? "").replace(/\D/g, "");
  if (digits.startsWith("00")) digits = digits.slice(2);
  else if (digits.startsWith("0")) digits = digits.replace(/^0+/, "");
  return digits.length === 10 ? `91${digits}` : digits;
}

/** Formats a stored `wa_id` for display: `+91 98765 43210`, or `+<digits>`. */
export function formatPhone(waId: string): string {
  const digits = String(waId ?? "").replace(/\D/g, "");
  const indian = /^91(\d{5})(\d{5})$/.exec(digits);
  return indian ? `+91 ${indian[1]} ${indian[2]}` : `+${digits}`;
}

/**
 * Joins the chosen country code and the typed number into `wa_id` digits.
 * A number typed with `+` or `00` is already international and is kept as-is.
 */
export function composePhone(dial: string, local: string): string {
  const raw = String(local ?? "").trim();
  const digits = raw.replace(/\D/g, "");
  if (!digits) return "";
  if (digits.startsWith("00")) return digits.slice(2);
  if (raw.startsWith("+")) return digits;
  const trunkless = digits.replace(/^0+/, "");
  const prefix = String(dial ?? "").replace(/\D/g, "");
  return `${prefix}${trunkless}`;
}

/** Splits a stored `wa_id` back into the drawer's country code + number. */
export function splitPhone(waId: string): { dial: string; local: string } {
  const digits = String(waId ?? "").replace(/\D/g, "");
  const known = COUNTRY_CODES.map((entry) => entry.dial.replace("+", "")).sort(
    (a, b) => b.length - a.length,
  );

  for (const code of known) {
    if (digits.startsWith(code) && digits.length - code.length >= 6) {
      return { dial: `+${code}`, local: digits.slice(code.length) };
    }
  }

  return { dial: "", local: digits };
}

/** Returns an error message, or '' when the composed number is usable. */
export function validateContactPhone(dial: string, local: string): string {
  const raw = String(local ?? "").trim();
  if (!raw) return "WhatsApp number is required.";

  const digits = raw.replace(/\D/g, "");
  if (!digits) return "Enter the number in digits.";

  const international = raw.startsWith("+") || digits.startsWith("00");
  const prefix = String(dial ?? "").replace(/\D/g, "");

  if (!international && prefix === "91") {
    const localDigits = digits.replace(/^0+/, "");
    if (localDigits.length !== 10) {
      return `Indian mobile numbers need 10 digits (${localDigits.length}/10 entered).`;
    }
    if (!["6", "7", "8", "9"].includes(localDigits[0])) {
      return "Indian mobile numbers start with 6, 7, 8 or 9.";
    }
    return "";
  }

  const full = composePhone(dial, local);
  if (full.length < 8 || full.length > 15) {
    return "Enter a valid number with its country code (8 to 15 digits).";
  }
  return "";
}

const EMAIL_RE = /^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/;

/** Email is optional in the address book; only a non-empty value is checked. */
export function validateOptionalEmail(value: string): string {
  const val = String(value ?? "").trim();
  if (!val) return "";
  return EMAIL_RE.test(val)
    ? ""
    : "Enter a valid email address (e.g., name@domain.com).";
}

/**
 * Reads a spreadsheet into address-book rows. The header is matched flexibly
 * (Name, Phone/Mobile/WhatsApp, Email, Labels/Tags) and column order is the
 * fallback. Rows with neither a name nor a number are skipped.
 */
export function parseContactRows(rawRows: string[][]): ParsedContactRow[] {
  if (!rawRows || rawRows.length === 0) return [];

  let headerRowIdx = 0;
  for (let i = 0; i < Math.min(10, rawRows.length); i++) {
    const rowStr = rawRows[i].map((cell) => String(cell)).join(" ").toLowerCase();
    if (/(name|phone|mobile|whatsapp|number|contact|label|tag)/.test(rowStr)) {
      headerRowIdx = i;
      break;
    }
  }

  const headers = rawRows[headerRowIdx].map((cell) => String(cell).trim());
  const headerLower = headers.map((header) => header.toLowerCase());

  let nameIdx = headerLower.findIndex(
    (header) =>
      header.includes("name") || header.includes("contact") || header.includes("customer"),
  );
  let phoneIdx = headerLower.findIndex(
    (header) =>
      header.includes("phone") ||
      header.includes("mobile") ||
      header.includes("whatsapp") ||
      header.includes("number") ||
      header.includes("cell"),
  );
  let emailIdx = headerLower.findIndex(
    (header) => header.includes("email") || header.includes("mail"),
  );
  let labelsIdx = headerLower.findIndex(
    (header) => header.includes("label") || header.includes("tag"),
  );

  if (nameIdx === -1) nameIdx = 0;
  if (phoneIdx === -1) phoneIdx = headers.length > 1 ? 1 : 0;
  if (emailIdx === -1) emailIdx = headers.length > 2 ? 2 : -1;
  if (labelsIdx === -1) labelsIdx = headers.length > 3 ? 3 : -1;

  const parsed: ParsedContactRow[] = [];

  for (let i = headerRowIdx + 1; i < rawRows.length; i++) {
    const row = rawRows[i];
    if (!row || row.length === 0) continue;

    const name = nameIdx !== -1 && row[nameIdx] !== undefined ? String(row[nameIdx]).trim() : "";
    const phone =
      phoneIdx !== -1 && row[phoneIdx] !== undefined ? String(row[phoneIdx]).trim() : "";
    const email =
      emailIdx !== -1 && row[emailIdx] !== undefined ? String(row[emailIdx]).trim() : "";
    const labelsRaw =
      labelsIdx !== -1 && row[labelsIdx] !== undefined ? String(row[labelsIdx]) : "";

    if (!name && !phone) continue;

    parsed.push({ name, phone, email, tags: parseLabels(labelsRaw) });
  }

  return parsed;
}

/** Preview rows as the import API reads them: phone becomes `wa_id` digits. */
export function toImportRows(rows: ParsedContactRow[]): ParsedContactRow[] {
  return rows.map((row) => ({
    ...row,
    phone: toWaId(row.phone),
    tags: normaliseLabels(row.tags),
  }));
}

/** The name a row shows: the saved name, or the formatted number. */
export function displayName(contact: ContactLike): string {
  const name = (contact.name || "").trim();
  if (name) return name;

  const digits = (contact.phone || "").replace(/\D/g, "");
  return digits ? formatPhone(digits) : "Unnamed contact";
}

/**
 * Labels shown on screen. Contacts saved before the address book existed carry
 * a CRM `identity` instead of tags; it is shown read-only as a fallback.
 */
export function labelsOf(contact: ContactLike): string[] {
  const tags = (contact.tags ?? []).map((tag) => tag.trim()).filter(Boolean);
  if (tags.length > 0) return tags;

  const legacy = (contact.identity || "").trim();
  return legacy ? [legacy] : [];
}

/** True when the chip comes from the legacy `identity` column, not tags. */
export function isLegacyLabel(contact: ContactLike): boolean {
  return (contact.tags ?? []).length === 0 && Boolean((contact.identity || "").trim());
}

export function initialsOf(name: string, hasPhone = true): string {
  const words = String(name ?? "").trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return hasPhone ? "WA" : "?";
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
  return `${words[0][0]}${words[1][0]}`.toUpperCase();
}

/** True when an email/date/last-seen filter is narrowing the list. */
export function hasContactFilters(options: ContactFilterOptions = {}): boolean {
  return (
    (options.email ?? "any") !== "any" ||
    (options.added ?? "any") !== "any" ||
    (options.lastSeen ?? "any") !== "any"
  );
}

/**
 * Case-insensitive search across name, number, email and labels, plus an exact
 * label filter and the optional email / added-date / last-seen filters.
 */
export function filterContacts<T extends ContactLike>(
  contacts: T[],
  query: string,
  label = "",
  options: ContactFilterOptions = {},
): T[] {
  const q = String(query ?? "").trim().toLowerCase();
  const qDigits = q.replace(/\D/g, "");
  const wanted = String(label ?? "").trim().toLowerCase();
  const email = options.email ?? "any";
  const added = options.added ?? "any";
  const lastSeen = options.lastSeen ?? "any";
  const now = options.now ?? Date.now();

  return contacts.filter((contact) => {
    const tags = (contact.tags ?? []).map((tag) => tag.toLowerCase());

    if (wanted && !tags.some((tag) => tag === wanted)) return false;

    if (email !== "any") {
      const hasEmail = Boolean((contact.email ?? "").trim());
      if (email === "with" ? !hasEmail : hasEmail) return false;
    }

    if (lastSeen !== "any") {
      const seen = Boolean(contact.lastSeenAt);
      if (lastSeen === "seen" ? !seen : seen) return false;
    }

    if (added !== "any") {
      const created = contact.createdAt ? Date.parse(contact.createdAt) : Number.NaN;
      if (!Number.isFinite(created)) return false;
      if (now - created > ADDED_WINDOW_DAYS[added] * 86_400_000) return false;
    }

    if (!q) return true;

    return (
      (contact.name || "").toLowerCase().includes(q) ||
      (contact.phone || "").toLowerCase().includes(q) ||
      (contact.phoneDisplay || "").toLowerCase().includes(q) ||
      (contact.email || "").toLowerCase().includes(q) ||
      tags.some((tag) => tag.includes(q)) ||
      (qDigits.length >= 3 && (contact.phone || "").includes(qDigits))
    );
  });
}

/** Every distinct label in the list, sorted A–Z. */
export function collectLabels<T extends ContactLike>(contacts: T[]): string[] {
  const seen = new Map<string, string>();

  for (const contact of contacts) {
    for (const raw of contact.tags ?? []) {
      const tag = raw.trim();
      if (!tag) continue;
      const key = tag.toLowerCase();
      if (!seen.has(key)) seen.set(key, tag);
    }
  }

  return Array.from(seen.values()).sort((a, b) =>
    a.localeCompare(b, undefined, { sensitivity: "base" }),
  );
}

export type ContactGroup<T> = { letter: string; items: T[] };

/** Alphabetical sections for the directory list, `#` last. */
export function groupContacts<T extends ContactLike>(contacts: T[]): ContactGroup<T>[] {
  const sorted = [...contacts].sort((a, b) =>
    displayName(a).localeCompare(displayName(b), undefined, {
      sensitivity: "base",
      numeric: true,
    }),
  );

  const buckets = new Map<string, T[]>();

  for (const contact of sorted) {
    const first = displayName(contact).trim().charAt(0).toUpperCase();
    const letter = /[A-Z]/.test(first) ? first : "#";
    const bucket = buckets.get(letter);
    if (bucket) bucket.push(contact);
    else buckets.set(letter, [contact]);
  }

  return Array.from(buckets.entries())
    .sort(([a], [b]) => {
      if (a === "#") return 1;
      if (b === "#") return -1;
      return a.localeCompare(b);
    })
    .map(([letter, items]) => ({ letter, items }));
}

function csvCell(value: unknown): string {
  const text = value == null ? "" : String(value);
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

/** Serialises the address book as `Name, Phone, Email, Labels` that import reads back. */
export function toCsv(contacts: ContactLike[]): string {
  const lines = ["Name,Phone,Email,Labels"];

  for (const contact of contacts) {
    lines.push(
      [
        contact.name ?? "",
        contact.phone ?? "",
        contact.email ?? "",
        (contact.tags ?? []).join("; "),
      ]
        .map(csvCell)
        .join(","),
    );
  }

  return `${lines.join("\r\n")}\r\n`;
}
