/**
 * Pure helpers shared by the workspace contacts screen and the AOTMS CRM
 * contacts module.
 *
 * Kept free of React and browser globals so `frontend/tests/contacts-logic.test.mjs`
 * can exercise them directly with `node --test`.
 */

export type ContactLike = {
  name?: string;
  phone?: string;
  email?: string;
  identity?: string;
  segment?: string;
};

export type ParsedContactRow = {
  name: string;
  phone: string;
  email: string;
  identity: string;
};

export function parseCsv(input: string): string[][] {
  const rows: string[][] = [];
  let quoted = false, value = '', row: string[] = [];
  for (let i = 0; i < input.length; i++) {
    const ch = input[i];
    if (ch === '"') {
      if (quoted && input[i + 1] === '"') { value += '"'; i++; }
      else quoted = !quoted;
    } else if (!quoted && (ch === ',' || ch === '\n' || ch === '\r')) {
      row.push(value);
      value = '';
      if (ch !== ',') {
        if (row.some(Boolean)) rows.push(row);
        row = [];
        if (ch === '\r' && input[i + 1] === '\n') i++;
      }
    } else value += ch;
  }
  if (quoted) throw new Error('Unclosed quote');
  if (row.length || value) rows.push([...row, value]);
  return rows;
}

/** Keep at most 10 digits; drop a leading country code 91 when the number is longer. */
export function normalizePhoneInput(raw: string): string {
  let digits = String(raw ?? '').replace(/\D/g, '');

  // If starting with country code 91 and > 10 digits, strip leading 91
  if (digits.startsWith('91') && digits.length > 10) {
    digits = digits.slice(2);
  }

  // STRICT MAX 10 DIGITS
  return digits.slice(0, 10);
}

/** Returns an error message, or '' when the 10-digit Indian mobile number is valid. */
export function validatePhone(digits: string): string {
  if (!digits) {
    return 'Mobile number is required (10 digits).';
  }
  if (digits.length !== 10) {
    return `Exactly 10 digits required (${digits.length}/10 entered).`;
  }
  if (!['6', '7', '8', '9'].includes(digits[0])) {
    return 'Indian mobile numbers must start with 6, 7, 8, or 9.';
  }
  return '';
}

/**
 * Full `wa_id` digits for the API: a 10-digit Indian mobile gains +91; longer
 * numbers are already international. Leading `00` (international prefix) and
 * `0` (trunk prefix) are dropped the same way the server's `normaliseWaId`
 * drops them, so a number typed with a trunk 0 still resolves to the same
 * contact.
 */
export function toWaId(raw: string): string {
  let digits = String(raw ?? '').replace(/\D/g, '');
  if (digits.startsWith('00')) digits = digits.slice(2);
  else if (digits.startsWith('0')) digits = digits.replace(/^0+/, '');
  return digits.length === 10 ? `91${digits}` : digits;
}

/** Editable phone field value: an Indian +91 number drops back to its 10 digits. */
export function fromWaId(waId: string): string {
  const digits = String(waId ?? '').replace(/\D/g, '');
  return /^91\d{10}$/.test(digits) ? digits.slice(2) : digits;
}

/** Formats a stored `wa_id` for display: `+91 98765 43210`, or `+<digits>`. */
export function formatPhone(waId: string): string {
  const digits = String(waId ?? '').replace(/\D/g, '');
  const indian = /^91(\d{5})(\d{5})$/.exec(digits);
  return indian ? `+91 ${indian[1]} ${indian[2]}` : `+${digits}`;
}

/** A form field accepts a 10-digit Indian mobile or a full international number in digits. */
export function validatePhoneField(raw: string): string {
  let digits = String(raw ?? '').replace(/\D/g, '');
  if (digits.startsWith('00')) digits = digits.slice(2);
  else if (digits.startsWith('0')) digits = digits.replace(/^0+/, '');
  if (!digits) return 'Mobile number is required (10 digits).';
  if (digits.length === 10) return validatePhone(digits);
  if (digits.length >= 11 && digits.length <= 15) return '';
  return 'Enter a 10-digit Indian mobile number or a full international number with country code.';
}

const EMAIL_RE = /^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/;

/** Returns an error message, or '' when the email address is valid. */
export function validateEmail(value: string): string {
  const val = String(value ?? '').trim();
  if (!val) {
    return 'Email address is required.';
  }
  return EMAIL_RE.test(val)
    ? ''
    : 'Enter a valid email address (e.g., name@domain.com).';
}

/**
 * Finds the header row in parsed CSV rows, maps the flexible column names,
 * and returns the contact rows ready for the upload preview.
 */
export function parseContactRows(rawRows: string[][]): ParsedContactRow[] {
  if (!rawRows || rawRows.length === 0) return [];

  // Find the header row (first row containing recognized column names or text)
  let headerRowIdx = 0;
  for (let i = 0; i < Math.min(10, rawRows.length); i++) {
    const rowStr = rawRows[i].map((c) => String(c)).join(' ').toLowerCase();
    if (rowStr.includes('name') || rowStr.includes('party') || rowStr.includes('phone') || rowStr.includes('mobile') || rowStr.includes('ledger') || rowStr.includes('contact')) {
      headerRowIdx = i;
      break;
    }
  }

  const headers = rawRows[headerRowIdx].map((h) => String(h).trim());
  const headerLower = headers.map((h) => h.toLowerCase());

  // Flexibly detect column indices for Name, Phone, Email, Identity
  let nameIdx = headerLower.findIndex((h) => h.includes('name') || h.includes('party') || h.includes('ledger') || h.includes('customer') || h.includes('client') || h.includes('contact'));
  let phoneIdx = headerLower.findIndex((h) => h.includes('phone') || h.includes('mobile') || h.includes('contact no') || h.includes('whatsapp') || h.includes('cell') || h.includes('num') || h.includes('number'));
  let emailIdx = headerLower.findIndex((h) => h.includes('email') || h.includes('mail'));
  let identityIdx = headerLower.findIndex((h) => h.includes('identity') || h.includes('group') || h.includes('category') || h.includes('type') || h.includes('role') || h.includes('status'));

  // Smart Fallbacks if headers were not explicitly matched by string search
  if (nameIdx === -1) nameIdx = 0;
  if (phoneIdx === -1) phoneIdx = headers.length > 1 ? 1 : 0;
  if (emailIdx === -1) emailIdx = headers.length > 2 ? 2 : -1;
  if (identityIdx === -1) identityIdx = headers.length > 3 ? 3 : -1;

  const parsed: ParsedContactRow[] = [];
  for (let i = headerRowIdx + 1; i < rawRows.length; i++) {
    const row = rawRows[i];
    if (!row || row.length === 0) continue;

    const rawName = String(row[nameIdx] !== undefined ? row[nameIdx] : '').trim();
    const rawPhone = String(row[phoneIdx] !== undefined ? row[phoneIdx] : '').trim();
    const rawEmail = emailIdx !== -1 && row[emailIdx] !== undefined ? String(row[emailIdx]).trim() : '';
    const rawIdentity = identityIdx !== -1 && row[identityIdx] !== undefined ? String(row[identityIdx]).trim() : 'Client';

    if (!rawName && !rawPhone) continue; // Skip completely blank rows

    parsed.push({
      name: rawName || `Contact ${i}`,
      phone: rawPhone,
      email: rawEmail,
      identity: rawIdentity || 'Client',
    });
  }
  return parsed;
}

/** Parsed preview rows as the workspace import API reads them: 10-digit numbers gain +91. */
export function toImportRows(rows: ParsedContactRow[]): ParsedContactRow[] {
  return rows.map((row) => ({ ...row, phone: toWaId(row.phone) }));
}

/** Case-insensitive search across name, phone, email and identity. */
export function filterContacts<T extends ContactLike>(contacts: T[], query: string): T[] {
  const q = String(query ?? '').toLowerCase();
  if (!q) return contacts;
  return contacts.filter((c) => {
    const contactIdentity = c.identity || 'General';
    return (
      (c.name || '').toLowerCase().includes(q) ||
      (c.phone || '').toLowerCase().includes(q) ||
      (c.email || '').toLowerCase().includes(q) ||
      contactIdentity.toLowerCase().includes(q)
    );
  });
}

function csvCell(value: unknown): string {
  const text = value == null ? '' : String(value);
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

/** Serialises contacts to a spreadsheet-friendly CSV that the import can read back. */
export function toCsv(contacts: ContactLike[]): string {
  const lines = ['First name,Phone,Email,Identity,Segment'];
  for (const c of contacts) {
    lines.push(
      [c.name ?? '', c.phone ?? '', c.email ?? '', c.identity ?? '', c.segment ?? '']
        .map(csvCell)
        .join(','),
    );
  }
  return `${lines.join('\r\n')}\r\n`;
}

export function toggleSelection(selected: ReadonlySet<string>, id: string): Set<string> {
  const next = new Set(selected);
  if (next.has(id)) next.delete(id);
  else next.add(id);
  return next;
}

export function setPageSelected(
  selected: ReadonlySet<string>,
  pageIds: string[],
  checked: boolean,
): Set<string> {
  const next = new Set(selected);
  for (const id of pageIds) {
    if (checked) next.add(id);
    else next.delete(id);
  }
  return next;
}

export function pruneSelection(
  selected: ReadonlySet<string>,
  availableIds: Iterable<string>,
): Set<string> {
  const available = new Set(availableIds);
  const next = new Set<string>();
  for (const id of selected) {
    if (available.has(id)) next.add(id);
  }
  return next;
}

export function isAllSelected(selected: ReadonlySet<string>, pageIds: string[]): boolean {
  return pageIds.length > 0 && pageIds.every((id) => selected.has(id));
}

export function isSomeSelected(selected: ReadonlySet<string>, pageIds: string[]): boolean {
  return pageIds.some((id) => selected.has(id)) && !isAllSelected(selected, pageIds);
}
