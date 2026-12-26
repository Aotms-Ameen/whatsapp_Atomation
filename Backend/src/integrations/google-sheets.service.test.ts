import assert from "node:assert/strict";
import { test } from "node:test";
import {
  BadRequestException,
  ConflictException,
  NotFoundException,
} from "@nestjs/common";

import type { AuthClaims } from "../auth/auth.types";
import type { PrismaService } from "../prisma/prisma.service";
import type { WorkspacesService } from "../workspaces/workspaces.service";
import {
  googleSheetConnectionView,
  GoogleSheetsService,
} from "./google-sheets.service";
import {
  googleSheetCsvUrl,
  parseSheetUrlOrId,
  sheetTableFromCsv,
  tabNameFromRange,
} from "./google-sheets.sheet";

const claims = { id: "user-1", email: "one@test.dev" } as AuthClaims;

const SHEET_ID = "1AbCdEfGhIjKlMnOpQrStUvWxYz0123456789";

type Row = {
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

function makeRow(overrides: Partial<Row> = {}): Row {
  return {
    id: "conn-1",
    workspaceId: "ws-1",
    name: "Sales leads",
    sheetId: SHEET_ID,
    gid: "",
    sheetRange: "",
    columns: ["Name", "Phone"],
    createdAt: new Date("2026-12-01T10:00:00.000Z"),
    updatedAt: new Date("2026-12-01T10:00:00.000Z"),
    ...overrides,
  };
}

function setup(initial: Row[] = []) {
  const rows = initial.map((r) => ({ ...r }));
  let seq = rows.length;

  const prisma = {
    googleSheetConnection: {
      findMany: async (args: { where: { workspaceId: string } }) =>
        rows
          .filter((r) => r.workspaceId === args.where.workspaceId)
          .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime()),
      findUnique: async (args: {
        where: {
          workspaceId_sheetId_gid_sheetRange: {
            workspaceId: string;
            sheetId: string;
            gid: string;
            sheetRange: string;
          };
        };
      }) => {
        const key = args.where.workspaceId_sheetId_gid_sheetRange;
        return (
          rows.find(
            (r) =>
              r.workspaceId === key.workspaceId &&
              r.sheetId === key.sheetId &&
              r.gid === key.gid &&
              r.sheetRange === key.sheetRange,
          ) ?? null
        );
      },
      findFirst: async (args: { where: { id: string; workspaceId: string } }) =>
        rows.find(
          (r) => r.id === args.where.id && r.workspaceId === args.where.workspaceId,
        ) ?? null,
      create: async (args: {
        data: {
          workspaceId: string;
          name: string;
          sheetId: string;
          gid: string;
          sheetRange: string;
          columns: string[];
        };
      }) => {
        const created: Row = {
          id: `conn-${++seq + 1}`,
          workspaceId: args.data.workspaceId,
          name: args.data.name,
          sheetId: args.data.sheetId,
          gid: args.data.gid,
          sheetRange: args.data.sheetRange,
          columns: args.data.columns,
          createdAt: new Date("2026-12-10T10:00:00.000Z"),
          updatedAt: new Date("2026-12-10T10:00:00.000Z"),
        };
        rows.push(created);
        return created;
      },
      delete: async (args: { where: { id: string } }) => {
        const index = rows.findIndex((r) => r.id === args.where.id);
        if (index >= 0) rows.splice(index, 1);
        return { id: args.where.id };
      },
    },
  } as unknown as PrismaService;

  const workspaces = {
    primaryFor: async () => ({ userId: "user-1", workspaceId: "ws-1", role: "OWNER" }),
  } as unknown as WorkspacesService;

  return { sheets: new GoogleSheetsService(prisma, workspaces), rows };
}

/** Replace global fetch for the duration of one test, restoring it afterwards. */
async function withFetch<T>(
  handler: (url: string) => Response | Promise<Response>,
  run: () => Promise<T>,
): Promise<{ result: T; urls: string[] }> {
  const original = globalThis.fetch;
  const urls: string[] = [];
  globalThis.fetch = (async (input: string | URL | Request) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    urls.push(url);
    return handler(url);
  }) as typeof fetch;
  try {
    return { result: await run(), urls };
  } finally {
    globalThis.fetch = original;
  }
}

const CSV = 'Name,Phone,City\nAsha,919876543210,Pune\nRavi,919812345678,"Mumbai, MH"\n';

// --- pure helpers -----------------------------------------------------------

test("parseSheetUrlOrId reads a link's file id, gid and tab name", () => {
  assert.deepEqual(
    parseSheetUrlOrId(
      `https://docs.google.com/spreadsheets/d/${SHEET_ID}/edit#gid=123&sheet=Leads`,
    ),
    { sheetId: SHEET_ID, gid: "123", tab: "Leads" },
  );
  assert.deepEqual(parseSheetUrlOrId(`  ${SHEET_ID}  `), {
    sheetId: SHEET_ID,
    gid: "",
    tab: "",
  });
  assert.deepEqual(parseSheetUrlOrId("not a sheet"), { sheetId: "", gid: "", tab: "" });
  assert.deepEqual(parseSheetUrlOrId("https://evil.example/spreadsheets/d/short"), {
    sheetId: "",
    gid: "",
    tab: "",
  });
});

test("tabNameFromRange tells a tab name from a plain A1 range", () => {
  assert.equal(tabNameFromRange("Leads"), "Leads");
  assert.equal(tabNameFromRange("'My Leads'!A1:ZZ"), "My Leads");
  assert.equal(tabNameFromRange("Leads!A:ZZ"), "Leads");
  assert.equal(tabNameFromRange("'Q1 2026'"), "Q1 2026");
  assert.equal(tabNameFromRange("A1:ZZ"), "");
  assert.equal(tabNameFromRange("A:Z"), "");
  assert.equal(tabNameFromRange(""), "");
  assert.equal(tabNameFromRange(undefined), "");
});

test("googleSheetCsvUrl only builds docs.google.com export URLs", () => {
  assert.equal(
    googleSheetCsvUrl(SHEET_ID),
    `https://docs.google.com/spreadsheets/d/${SHEET_ID}/gviz/tq?tqx=out:csv`,
  );
  assert.equal(
    googleSheetCsvUrl(SHEET_ID, { gid: "123", tab: "Leads" }),
    `https://docs.google.com/spreadsheets/d/${SHEET_ID}/gviz/tq?tqx=out:csv&gid=123`,
  );
  assert.equal(
    googleSheetCsvUrl(SHEET_ID, { tab: "My Leads" }),
    `https://docs.google.com/spreadsheets/d/${SHEET_ID}/gviz/tq?tqx=out:csv&sheet=My%20Leads`,
  );
});

test("sheetTableFromCsv returns headers and the first sample rows", () => {
  const table = sheetTableFromCsv(CSV);
  assert.deepEqual(table.columns, ["Name", "Phone", "City"]);
  assert.deepEqual(table.sampleRows, [
    { Name: "Asha", Phone: "919876543210", City: "Pune" },
    { Name: "Ravi", Phone: "919812345678", City: "Mumbai, MH" },
  ]);
});

test("sheetTableFromCsv skips blank rows, names empty headers and dedupes", () => {
  const table = sheetTableFromCsv(",,Name,Name\n\n1,2,Asha,B\n");
  assert.deepEqual(table.columns, ["Column 1", "Column 2", "Name", "Name (2)"]);
  assert.deepEqual(table.sampleRows, [
    { "Column 1": "1", "Column 2": "2", Name: "Asha", "Name (2)": "B" },
  ]);
  assert.deepEqual(sheetTableFromCsv("\n\n"), { columns: [], sampleRows: [] });
});

// --- service ----------------------------------------------------------------

test("googleSheetConnectionView maps a row into the screen's shape", () => {
  assert.deepEqual(googleSheetConnectionView(makeRow()), {
    id: "conn-1",
    name: "Sales leads",
    sheetId: SHEET_ID,
    gid: "",
    sheetRange: "",
    columns: ["Name", "Phone"],
    sheetUrl: `https://docs.google.com/spreadsheets/d/${SHEET_ID}`,
    createdAt: "2026-12-01T10:00:00.000Z",
  });
});

test("preview reads the public CSV export and saves nothing", async () => {
  const { sheets, rows } = setup();

  const { result, urls } = await withFetch(
    () => new Response(CSV, { status: 200 }),
    () => sheets.preview(claims, { urlOrId: `https://docs.google.com/spreadsheets/d/${SHEET_ID}/edit#gid=0` }),
  );

  assert.deepEqual(urls, [
    `https://docs.google.com/spreadsheets/d/${SHEET_ID}/gviz/tq?tqx=out:csv&gid=0`,
  ]);
  assert.equal(result.sheetId, SHEET_ID);
  assert.equal(result.gid, "0");
  assert.deepEqual(result.columns, ["Name", "Phone", "City"]);
  assert.equal(result.sampleRows.length, 2);
  assert.equal(rows.length, 0);
});

test("preview uses the typed tab name when the link has no gid", async () => {
  const { sheets } = setup();

  const { urls } = await withFetch(
    () => new Response(CSV, { status: 200 }),
    () => sheets.preview(claims, { urlOrId: SHEET_ID, range: "'My Leads'!A:ZZ" }),
  );

  assert.equal(
    urls[0],
    `https://docs.google.com/spreadsheets/d/${SHEET_ID}/gviz/tq?tqx=out:csv&sheet=My%20Leads`,
  );
});

test("preview refuses a bad link before touching the network", async () => {
  const { sheets } = setup();
  let called = false;
  await withFetch(
    () => {
      called = true;
      return new Response(CSV, { status: 200 });
    },
    async () => {
      await assert.rejects(
        () => sheets.preview(claims, { urlOrId: "https://example.com/nope" }),
        (error: unknown) =>
          error instanceof BadRequestException &&
          (error.getResponse() as { code?: string }).code === "GOOGLE_SHEET_LINK_INVALID",
      );
    },
  );
  assert.equal(called, false);
});

test("preview explains a private sheet that answers with HTML", async () => {
  const { sheets } = setup();
  await withFetch(
    () => new Response("<!doctype html><title>Sign in</title>", { status: 200 }),
    async () => {
      await assert.rejects(
        () => sheets.preview(claims, { urlOrId: SHEET_ID }),
        (error: unknown) =>
          error instanceof BadRequestException &&
          (error.getResponse() as { code?: string }).code === "GOOGLE_SHEET_UNREADABLE",
      );
    },
  );
});

test("create verifies the sheet, saves its columns and defaults the name", async () => {
  const { sheets, rows } = setup();

  const { result } = await withFetch(
    () => new Response(CSV, { status: 200 }),
    () => sheets.create(claims, { urlOrId: SHEET_ID }),
  );

  assert.equal(rows.length, 1);
  assert.equal(rows[0].workspaceId, "ws-1");
  assert.equal(rows[0].name, `Google Sheet ${SHEET_ID.slice(0, 8)}`);
  assert.deepEqual(rows[0].columns, ["Name", "Phone", "City"]);
  assert.equal(result.connection.sheetId, SHEET_ID);
});

test("create refuses an empty sheet and a duplicate tab", async () => {
  const { sheets } = setup();

  await withFetch(
    () => new Response("\n", { status: 200 }),
    async () => {
      await assert.rejects(
        () => sheets.create(claims, { urlOrId: SHEET_ID, name: "Empty" }),
        (error: unknown) =>
          error instanceof BadRequestException &&
          (error.getResponse() as { code?: string }).code === "GOOGLE_SHEET_EMPTY",
      );
    },
  );

  await withFetch(
    () => new Response(CSV, { status: 200 }),
    async () => {
      await sheets.create(claims, { urlOrId: SHEET_ID, name: "Leads" });
      await assert.rejects(
        () => sheets.create(claims, { urlOrId: SHEET_ID, name: "Leads again" }),
        (error: unknown) =>
          error instanceof ConflictException &&
          (error.getResponse() as { code?: string }).code === "GOOGLE_SHEET_ALREADY_CONNECTED",
      );
    },
  );
});

test("list returns only the caller's workspace, newest first", async () => {
  const { sheets } = setup([
    makeRow({ id: "old", createdAt: new Date("2026-01-01T00:00:00.000Z") }),
    makeRow({ id: "new", createdAt: new Date("2026-06-01T00:00:00.000Z") }),
    makeRow({ id: "other", workspaceId: "ws-2" }),
  ]);

  const result = await sheets.list(claims);
  assert.deepEqual(result.connections.map((c) => c.id), ["new", "old"]);
});

test("remove deletes only the caller's workspace connection", async () => {
  const { sheets, rows } = setup([
    makeRow({ id: "mine" }),
    makeRow({ id: "theirs", workspaceId: "ws-2" }),
  ]);

  await assert.rejects(
    () => sheets.remove(claims, "theirs"),
    (error: unknown) => error instanceof NotFoundException,
  );

  await sheets.remove(claims, "mine");
  assert.deepEqual(rows.map((r) => r.id), ["theirs"]);
});
