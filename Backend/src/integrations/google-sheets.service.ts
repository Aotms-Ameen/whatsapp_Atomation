import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";

import type { AuthClaims } from "../auth/auth.types";
import { PrismaService } from "../prisma/prisma.service";
import { WorkspacesService } from "../workspaces/workspaces.service";
import type {
  CreateGoogleSheetConnectionDto,
  SheetUrlDto,
} from "./google-sheets.dto";
import {
  googleSheetCsvUrl,
  parseSheetUrlOrId,
  sheetTableFromCsv,
  tabNameFromRange,
  type SheetTable,
} from "./google-sheets.sheet";

/** One connected Google Sheet as the Connections screen reads it. */
export interface GoogleSheetConnectionView {
  id: string;
  name: string;
  sheetId: string;
  gid: string;
  sheetRange: string;
  columns: string[];
  /** The sheet itself, for the "Open sheet" link on the row. */
  sheetUrl: string;
  createdAt: string;
}

/** What the "Test connection" button gets back before anything is saved. */
export interface GoogleSheetPreview {
  sheetId: string;
  gid: string;
  sheetRange: string;
  columns: string[];
  sampleRows: Record<string, string>[];
}

type ConnectionRow = {
  id: string;
  workspaceId: string;
  name: string;
  sheetId: string;
  gid: string;
  sheetRange: string;
  columns: string[];
  createdAt: Date;
  updatedAt: Date;
};

const FETCH_TIMEOUT_MS = 10_000;
const CONNECTIONS_LIMIT = 200;

const LINK_INVALID = {
  code: "GOOGLE_SHEET_LINK_INVALID",
  message:
    "Paste a Google Sheets link (https://docs.google.com/spreadsheets/d/…) or the sheet ID from it.",
};

const UNREADABLE = {
  code: "GOOGLE_SHEET_UNREADABLE",
  message:
    'Could not read that Google Sheet. Open the sheet, click Share and set General access to "Anyone with the link" (Viewer), then try again.',
};

const ALREADY_CONNECTED = {
  code: "GOOGLE_SHEET_ALREADY_CONNECTED",
  message: "This Google Sheet tab is already connected.",
};

export function googleSheetConnectionView(
  row: Pick<ConnectionRow, "id" | "name" | "sheetId" | "gid" | "sheetRange" | "columns" | "createdAt">,
): GoogleSheetConnectionView {
  return {
    id: row.id,
    name: row.name,
    sheetId: row.sheetId,
    gid: row.gid,
    sheetRange: row.sheetRange,
    columns: row.columns ?? [],
    sheetUrl: `https://docs.google.com/spreadsheets/d/${row.sheetId}`,
    createdAt: row.createdAt.toISOString(),
  };
}

/**
 * Google Sheets connections for the standalone Integrations module.
 *
 * A connection is only a verified link to a sheet tab shared with "Anyone
 * with the link": the sheet stays in the workspace's Drive, and every read
 * happens through Google's public CSV export, with no OAuth token stored.
 * Every query is scoped by the workspace the token resolves to, so a
 * connection id from another tenant answers 404 exactly like a missing one.
 */
@Injectable()
export class GoogleSheetsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly workspaces: WorkspacesService,
  ) {}

  async list(claims: AuthClaims): Promise<{ connections: GoogleSheetConnectionView[] }> {
    const { workspaceId } = await this.workspaces.primaryFor(claims);

    const rows = await this.prisma.googleSheetConnection.findMany({
      where: { workspaceId },
      orderBy: { createdAt: "desc" },
      take: CONNECTIONS_LIMIT,
    });

    return { connections: rows.map(googleSheetConnectionView) };
  }

  /** Read the sheet and return its columns without saving anything. */
  async preview(claims: AuthClaims, dto: SheetUrlDto): Promise<GoogleSheetPreview> {
    const resolved = resolveInput(dto.urlOrId, dto.range);
    const table = await this.readTable(resolved);

    return {
      sheetId: resolved.sheetId,
      gid: resolved.gid,
      sheetRange: resolved.sheetRange,
      columns: table.columns,
      sampleRows: table.sampleRows,
    };
  }

  /** Verify the sheet again, then save the connection for the workspace. */
  async create(
    claims: AuthClaims,
    dto: CreateGoogleSheetConnectionDto,
  ): Promise<{ connection: GoogleSheetConnectionView }> {
    const { workspaceId } = await this.workspaces.primaryFor(claims);
    const resolved = resolveInput(dto.urlOrId, dto.range);
    const table = await this.readTable(resolved);

    if (table.columns.length === 0) {
      throw new BadRequestException({
        code: "GOOGLE_SHEET_EMPTY",
        message: "That sheet has no header row. Add column names in the first row and try again.",
      });
    }

    const name = (dto.name ?? "").trim() || `Google Sheet ${resolved.sheetId.slice(0, 8)}`;

    const existing = await this.prisma.googleSheetConnection.findUnique({
      where: {
        workspaceId_sheetId_gid_sheetRange: {
          workspaceId,
          sheetId: resolved.sheetId,
          gid: resolved.gid,
          sheetRange: resolved.sheetRange,
        },
      },
      select: { id: true },
    });
    if (existing) throw new ConflictException(ALREADY_CONNECTED);

    try {
      const row = await this.prisma.googleSheetConnection.create({
        data: {
          workspaceId,
          name,
          sheetId: resolved.sheetId,
          gid: resolved.gid,
          sheetRange: resolved.sheetRange,
          columns: table.columns,
        },
      });

      return { connection: googleSheetConnectionView(row) };
    } catch (error) {
      // Two saves of the same tab raced past the lookup above.
      if ((error as { code?: string } | null)?.code === "P2002") {
        throw new ConflictException(ALREADY_CONNECTED);
      }
      throw error;
    }
  }

  async remove(claims: AuthClaims, id: string): Promise<{ ok: true }> {
    const { workspaceId } = await this.workspaces.primaryFor(claims);

    const current = await this.prisma.googleSheetConnection.findFirst({
      where: { id, workspaceId },
      select: { id: true },
    });
    if (!current) {
      throw new NotFoundException({
        code: "GOOGLE_SHEET_CONNECTION_MISSING",
        message: "Unknown Google Sheets connection.",
      });
    }

    await this.prisma.googleSheetConnection.delete({ where: { id } });
    return { ok: true };
  }

  /**
   * Fetch the sheet's public CSV export. A private sheet answers 200 with
   * Google's sign-in HTML page, so HTML is refused exactly like a non-2xx.
   */
  private async readTable(input: ResolvedInput): Promise<SheetTable> {
    const url = googleSheetCsvUrl(input.sheetId, { gid: input.gid, tab: input.tab });

    let response: Response;
    try {
      response = await fetch(url, {
        redirect: "follow",
        signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
        headers: { accept: "text/csv,text/plain;q=0.9,*/*;q=0.1" },
      });
    } catch {
      throw new BadRequestException({
        code: "GOOGLE_SHEET_UNREACHABLE",
        message: "Google Sheets did not answer in time. Check the link and try again.",
      });
    }

    if (!response.ok) throw new BadRequestException(UNREADABLE);

    const text = await response.text();
    if (/^\s*</.test(text)) throw new BadRequestException(UNREADABLE);

    try {
      return sheetTableFromCsv(text);
    } catch {
      throw new BadRequestException(UNREADABLE);
    }
  }
}

interface ResolvedInput {
  sheetId: string;
  gid: string;
  /** The tab to read; gid wins when the link carried one. */
  tab: string;
  /** The raw tab/range the user typed, stored on the connection. */
  sheetRange: string;
}

function resolveInput(urlOrId: string, range: string | undefined): ResolvedInput {
  const parsed = parseSheetUrlOrId(urlOrId);
  if (!parsed.sheetId) throw new BadRequestException(LINK_INVALID);

  const sheetRange = (range ?? "").trim();
  return {
    sheetId: parsed.sheetId,
    gid: parsed.gid,
    tab: parsed.tab || tabNameFromRange(sheetRange),
    sheetRange,
  };
}
