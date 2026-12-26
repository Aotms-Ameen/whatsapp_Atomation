import { parseCsv } from "../agents/extract";

/**
 * Plain rules for reading a Google Sheet shared with "Anyone with the link".
 *
 * There is no OAuth here on purpose: a workspace pastes the sheet link and the
 * API reads the public CSV export Google already serves. Every value that
 * reaches a URL is checked first, so the only host ever fetched is
 * `docs.google.com`.
 */

/** A Drive file id: letters, digits, `-` and `_`, never a path or query. */
const SHEET_ID = /^[a-zA-Z0-9_-]{10,120}$/;

/** How many data rows the preview sends back with the column list. */
export const SHEET_SAMPLE_ROWS = 5;

export interface ParsedSheetInput {
  /** The Drive file id, or `""` when the input held no usable one. */
  sheetId: string;
  /** The tab's numeric gid from the link, or `""`. */
  gid: string;
  /** The tab name from the link's `sheet=` parameter, or `""`. */
  tab: string;
}

/**
 * A Google Sheets link (or a bare id) → its file id, tab gid and tab name.
 * Anything that is not a plausible Drive id comes back empty, never guessed.
 */
export function parseSheetUrlOrId(input: string): ParsedSheetInput {
  const raw = (input ?? "").trim();
  let sheetId = raw;

  const idMatch = raw.match(/\/spreadsheets\/d\/([a-zA-Z0-9_-]+)/);
  if (idMatch?.[1]) sheetId = idMatch[1];

  const gidMatch = raw.match(/[#&?]gid=([0-9]+)/);
  const gid = gidMatch?.[1] ?? "";

  const tabMatch = raw.match(/[#&?]sheet=([^&#]+)/);
  let tab = "";
  if (tabMatch?.[1]) {
    try {
      tab = decodeURIComponent(tabMatch[1]);
    } catch {
      tab = tabMatch[1];
    }
  }

  if (!SHEET_ID.test(sheetId)) return { sheetId: "", gid: "", tab };
  return { sheetId, gid, tab: tab.trim().slice(0, 120) };
}

/**
 * The tab name to hand to Google's CSV export. Accepts a bare tab name
 * (`Leads`), a quoted name (`'My Leads'`) or a full range (`'My Leads'!A1:ZZ`).
 * A range with no tab (`A1:ZZ`) addresses the first tab, so it yields `""`.
 */
export function tabNameFromRange(range: string | undefined): string {
  const raw = (range ?? "").trim();
  if (!raw) return "";

  const bang = raw.lastIndexOf("!");
  const candidate = bang >= 0 ? raw.slice(0, bang) : raw;
  const cleaned = candidate.replace(/^'+|'+$/g, "").trim();
  if (!cleaned) return "";

  const looksLikeRange = /^[A-Za-z]{1,3}\d*(:[A-Za-z]{1,3}\d*)?$/.test(cleaned) &&
    (/[0-9:]/.test(cleaned));
  if (bang < 0 && looksLikeRange) return "";
  return cleaned.slice(0, 120);
}

/**
 * The public CSV export for one sheet tab. Only `docs.google.com` is ever
 * built, from an id the caller already validated.
 */
export function googleSheetCsvUrl(
  sheetId: string,
  opts: { gid?: string; tab?: string } = {},
): string {
  let url = `https://docs.google.com/spreadsheets/d/${sheetId}/gviz/tq?tqx=out:csv`;
  if (opts.gid) url += `&gid=${encodeURIComponent(opts.gid)}`;
  else if (opts.tab) url += `&sheet=${encodeURIComponent(opts.tab)}`;
  return url;
}

export interface SheetTable {
  columns: string[];
  sampleRows: Record<string, string>[];
}

/**
 * CSV text from the export → the header row as column names plus the first
 * few data rows keyed by those names. Blank rows are skipped; an empty header
 * cell is named by its position so no column disappears.
 */
export function sheetTableFromCsv(csv: string): SheetTable {
  const records = parseCsv(csv).filter((row) => row.some((cell) => cell.trim() !== ""));
  if (records.length === 0) return { columns: [], sampleRows: [] };

  const columns: string[] = [];
  const seen = new Set<string>();
  records[0].forEach((cell, index) => {
    const base = cell.trim() || `Column ${index + 1}`;
    let label = base;
    let suffix = 2;
    while (seen.has(label.toLowerCase())) label = `${base} (${suffix++})`;
    seen.add(label.toLowerCase());
    columns.push(label);
  });

  const sampleRows = records.slice(1, 1 + SHEET_SAMPLE_ROWS).map((row) => {
    const item: Record<string, string> = {};
    columns.forEach((column, index) => {
      item[column] = (row[index] ?? "").trim();
    });
    return item;
  });

  return { columns, sampleRows };
}
