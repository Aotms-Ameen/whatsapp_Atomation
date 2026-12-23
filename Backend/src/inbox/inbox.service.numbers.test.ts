import assert from "node:assert/strict";
import { test } from "node:test";

import {
  BadRequestException,
  ConflictException,
  NotFoundException,
} from "@nestjs/common";

import type { AuthClaims } from "../auth/auth.types";
import type { PrismaService } from "../prisma/prisma.service";
import type { TemplatePhoto } from "../templates/template-photo";
import type { WorkspacesService } from "../workspaces/workspaces.service";
import type { InboxSender } from "./inbox.sender";
import { InboxService } from "./inbox.service";
import type { MediaStorage } from "./media.storage";

/**
 * Multiple numbers in one workspace: the inbox's number switcher
 * (`GET /v1/inbox/numbers`), the `accountId` scope on summary, list, contacts
 * and startConversation, and the send paths that must answer from the number
 * the conversation actually lives on.
 */

const WS = "ws-1";
const USER = "user-1";

const ACC_A = "11111111-1111-4111-8111-111111111111";
const ACC_B = "22222222-2222-4222-8222-222222222222";
const ACC_OFF = "33333333-3333-4333-8333-333333333333";
const ACC_FOREIGN = "44444444-4444-4444-8444-444444444444";

const CONTACT_1 = "55555555-5555-4555-8555-555555555555";
const CONTACT_2 = "66666666-6666-4666-8666-666666666666";
const CONTACT_3 = "77777777-7777-4777-8777-777777777777";

const TEMPLATE_ID = "88888888-8888-4888-8888-888888888888";

const claims = { id: USER, email: "one@test.dev" } as AuthClaims;

type AccountRow = {
  id: string;
  workspaceId: string;
  label: string | null;
  isDefault: boolean;
  phoneNumberId: string;
  displayPhoneNumber: string | null;
  verifiedName: string | null;
  status: "VERIFIED" | "DISCONNECTED";
  source: "MANUAL" | "EMBEDDED_SIGNUP";
  webhookVerifiedAt: Date | null;
  createdAt: Date;
  graphVersion: string;
  accessTokenCipher: string | null;
  businessAccountId: string;
};

type ContactRow = {
  id: string;
  workspaceId: string;
  waId: string;
  profileName: string | null;
  phoneDisplay: string | null;
  email: string | null;
  tags: string[];
  createdAt: Date;
  updatedAt: Date;
};

type ConversationRow = {
  id: string;
  workspaceId: string;
  accountId: string;
  contactId: string;
  status: "OPEN" | "PENDING" | "CLOSED";
  assignedToUserId: string | null;
  unreadCount: number;
  lastMessageAt: Date;
  lastMessagePreview: string | null;
  lastInboundAt: Date | null;
  aiPausedAt: Date | null;
  aiPauseReason: string | null;
  interest: "UNKNOWN";
  interestScore: number | null;
  interestReason: string | null;
  interestAt: Date | null;
};

type Where = Record<string, unknown>;

type Args = {
  where?: Where;
  select?: Record<string, unknown>;
  orderBy?: unknown;
  take?: number;
  by?: string[];
  data?: unknown;
  _count?: { _all?: boolean };
  _sum?: { unreadCount?: boolean };
};

function accounts(): AccountRow[] {
  return [
    {
      id: ACC_A,
      workspaceId: WS,
      label: "Sales",
      isDefault: true,
      phoneNumberId: "pn-a",
      displayPhoneNumber: "+91 90000 00001",
      verifiedName: "Dosa HQ",
      status: "VERIFIED",
      source: "EMBEDDED_SIGNUP",
      webhookVerifiedAt: new Date("2026-01-02T10:00:00.000Z"),
      createdAt: new Date("2026-01-01T10:00:00.000Z"),
      graphVersion: "v23.0",
      accessTokenCipher: "cipher-a",
      businessAccountId: "waba-a",
    },
    {
      id: ACC_B,
      workspaceId: WS,
      label: null,
      isDefault: false,
      phoneNumberId: "pn-b",
      displayPhoneNumber: "+91 90000 00002",
      verifiedName: "Dosa Branch",
      status: "VERIFIED",
      source: "MANUAL",
      webhookVerifiedAt: null,
      createdAt: new Date("2026-02-01T10:00:00.000Z"),
      graphVersion: "v23.0",
      accessTokenCipher: "cipher-b",
      businessAccountId: "waba-b",
    },
    {
      id: ACC_OFF,
      workspaceId: WS,
      label: "Old counter",
      isDefault: false,
      phoneNumberId: "pn-off",
      displayPhoneNumber: "+91 90000 00003",
      verifiedName: "Dosa Old",
      status: "DISCONNECTED",
      source: "MANUAL",
      webhookVerifiedAt: null,
      createdAt: new Date("2026-03-01T10:00:00.000Z"),
      graphVersion: "v23.0",
      accessTokenCipher: null,
      businessAccountId: "waba-off",
    },
    {
      id: ACC_FOREIGN,
      workspaceId: "ws-2",
      label: "Other tenant",
      isDefault: true,
      phoneNumberId: "pn-x",
      displayPhoneNumber: "+91 90000 00009",
      verifiedName: "Other HQ",
      status: "VERIFIED",
      source: "MANUAL",
      webhookVerifiedAt: new Date("2026-01-02T10:00:00.000Z"),
      createdAt: new Date("2026-01-01T10:00:00.000Z"),
      graphVersion: "v23.0",
      accessTokenCipher: "cipher-x",
      businessAccountId: "waba-x",
    },
  ];
}

function contacts(): ContactRow[] {
  return [
    {
      id: CONTACT_1,
      workspaceId: WS,
      waId: "919900000001",
      profileName: "Ramesh",
      phoneDisplay: "99000 00001",
      email: "r@x.com",
      tags: ["VIP"],
      createdAt: new Date("2026-01-01T10:00:00.000Z"),
      updatedAt: new Date("2026-03-01T10:00:00.000Z"),
    },
    {
      id: CONTACT_2,
      workspaceId: WS,
      waId: "919900000002",
      profileName: "Sita",
      phoneDisplay: "99000 00002",
      email: "s@x.com",
      tags: [],
      createdAt: new Date("2026-01-02T10:00:00.000Z"),
      updatedAt: new Date("2026-02-01T10:00:00.000Z"),
    },
    {
      id: CONTACT_3,
      workspaceId: WS,
      waId: "919900000003",
      profileName: "Gopal",
      phoneDisplay: "99000 00003",
      email: null,
      tags: ["Wholesale"],
      createdAt: new Date("2026-01-03T10:00:00.000Z"),
      updatedAt: new Date("2026-01-15T10:00:00.000Z"),
    },
  ];
}

function makeConversation(
  id: string,
  accountId: string,
  contactId: string,
  overrides: Partial<ConversationRow> = {},
): ConversationRow {
  return {
    id,
    workspaceId: WS,
    accountId,
    contactId,
    status: "OPEN",
    assignedToUserId: null,
    unreadCount: 0,
    lastMessageAt: new Date("2026-12-01T10:00:00.000Z"),
    lastMessagePreview: null,
    lastInboundAt: null,
    aiPausedAt: null,
    aiPauseReason: null,
    interest: "UNKNOWN",
    interestScore: null,
    interestReason: null,
    interestAt: null,
    ...overrides,
  };
}

function fixtureConversations(): ConversationRow[] {
  const recent = new Date(Date.now() - 10 * 60 * 1000);

  return [
    makeConversation("chat-a-open", ACC_A, CONTACT_1, {
      unreadCount: 3,
      lastInboundAt: recent,
      lastMessageAt: new Date("2026-12-10T10:00:00.000Z"),
    }),
    makeConversation("chat-a-pending", ACC_A, CONTACT_2, {
      status: "PENDING",
      unreadCount: 1,
      lastMessageAt: new Date("2026-12-09T10:00:00.000Z"),
    }),
    makeConversation("chat-a-closed", ACC_A, CONTACT_3, {
      status: "CLOSED",
      assignedToUserId: "user-2",
      lastMessageAt: new Date("2026-12-08T10:00:00.000Z"),
    }),
    makeConversation("chat-b-open", ACC_B, CONTACT_1, {
      unreadCount: 5,
      assignedToUserId: USER,
      lastInboundAt: recent,
      lastMessageAt: new Date("2026-12-12T10:00:00.000Z"),
    }),
    makeConversation("chat-b-open-2", ACC_B, CONTACT_2, {
      assignedToUserId: "user-2",
      lastMessageAt: new Date("2026-12-11T10:00:00.000Z"),
    }),
    makeConversation("chat-b-closed", ACC_B, CONTACT_3, {
      status: "CLOSED",
      unreadCount: 2,
      lastMessageAt: new Date("2026-12-07T10:00:00.000Z"),
    }),
    makeConversation("chat-off-open", ACC_OFF, CONTACT_3, {
      unreadCount: 4,
      lastMessageAt: new Date("2026-12-06T10:00:00.000Z"),
    }),
    makeConversation("chat-foreign-open", ACC_FOREIGN, CONTACT_1, {
      workspaceId: "ws-2",
      unreadCount: 9,
      lastMessageAt: new Date("2026-12-13T10:00:00.000Z"),
    }),
  ];
}

/** The slice of Prisma's where semantics these tests exercise. */
function matchesWhere<T extends object>(row: T, where: Where): boolean {
  const fields = row as unknown as Record<string, unknown>;

  for (const [key, expected] of Object.entries(where)) {
    if (expected === undefined) continue;

    if (key === "OR" && Array.isArray(expected)) {
      if (!expected.some((clause) => matchesWhere(row, clause as Where))) {
        return false;
      }
      continue;
    }

    if (key === "AND" && Array.isArray(expected)) {
      if (!expected.every((clause) => matchesWhere(row, clause as Where))) {
        return false;
      }
      continue;
    }

    const condition =
      expected !== null && typeof expected === "object" && !Array.isArray(expected)
        ? (expected as Record<string, unknown>)
        : null;

    if (condition && "not" in condition) {
      if (fields[key] === condition.not) return false;
      continue;
    }

    if (condition && Array.isArray(condition.in)) {
      if (!condition.in.includes(fields[key])) return false;
      continue;
    }

    if (condition && "contains" in condition) {
      const value = fields[key];
      const needle = String(condition.contains ?? "").toLowerCase();

      if (typeof value !== "string" || !value.toLowerCase().includes(needle)) {
        return false;
      }
      continue;
    }

    if (fields[key] !== expected) return false;
  }

  return true;
}

function pick(
  row: object,
  select: Record<string, unknown> | undefined,
): Record<string, unknown> {
  if (!select) return { ...row };

  const out: Record<string, unknown> = {};

  for (const [key, wanted] of Object.entries(select)) {
    if (wanted) out[key] = (row as Record<string, unknown>)[key];
  }

  return out;
}

function sortAccounts(rows: AccountRow[]): AccountRow[] {
  return [...rows].sort(
    (a, b) =>
      Number(b.isDefault) - Number(a.isDefault) ||
      a.createdAt.getTime() - b.createdAt.getTime(),
  );
}

function byLastMessageDesc(a: ConversationRow, b: ConversationRow): number {
  return (
    b.lastMessageAt.getTime() - a.lastMessageAt.getTime() ||
    b.id.localeCompare(a.id)
  );
}

function groupRows(rows: ConversationRow[], by: string[], sumUnread: boolean) {
  const buckets = new Map<string, { key: Record<string, unknown>; rows: ConversationRow[] }>();

  for (const row of rows) {
    const key: Record<string, unknown> = {};

    for (const field of by) {
      key[field] = (row as unknown as Record<string, unknown>)[field];
    }

    const id = JSON.stringify(key);
    const bucket = buckets.get(id) ?? { key, rows: [] };
    bucket.rows.push(row);
    buckets.set(id, bucket);
  }

  return [...buckets.values()].map(({ key, rows: members }) => ({
    ...key,
    _count: { _all: members.length },
    ...(sumUnread
      ? {
          _sum: {
            unreadCount: members.reduce((total, row) => total + row.unreadCount, 0),
          },
        }
      : {}),
  }));
}

function fullConversation(
  row: ConversationRow,
  accountRows: AccountRow[],
  contactRows: ContactRow[],
) {
  const account = accountRows.find((candidate) => candidate.id === row.accountId);
  const contact = contactRows.find((candidate) => candidate.id === row.contactId);

  if (!account || !contact) {
    throw new Error(`fixture is missing account or contact for ${row.id}`);
  }

  return {
    ...row,
    followUpTasks: [],
    contact: {
      id: contact.id,
      waId: contact.waId,
      profileName: contact.profileName,
      phoneDisplay: contact.phoneDisplay,
    },
    account: {
      id: account.id,
      label: account.label,
      whatsapp: {
        displayPhoneNumber: account.displayPhoneNumber,
        verifiedName: account.verifiedName,
      },
    },
    assignedTo: row.assignedToUserId
      ? { id: row.assignedToUserId, fullName: "Teammate", email: "teammate@test.dev" }
      : null,
    agent: null,
  };
}

function setup(
  options: {
    accounts?: AccountRow[];
    contacts?: ContactRow[];
    conversations?: ConversationRow[];
    role?: string;
    userId?: string;
    /** WABA the fixture template belongs to; null is a legacy uncoped row. */
    templateWaba?: string | null;
  } = {},
) {
  const accountRows = options.accounts ?? accounts();
  const contactRows = options.contacts ?? contacts();
  const conversationRows = [...(options.conversations ?? fixtureConversations())];
  const role = options.role ?? "OWNER";
  const userId = options.userId ?? USER;

  let seq = conversationRows.length;

  const groupByCalls: Args[] = [];
  const numberSelects: (Record<string, unknown> | undefined)[] = [];
  const accountQueries: Where[] = [];
  const sentTexts: Record<string, unknown>[] = [];
  const sentTemplates: Record<string, unknown>[] = [];

  const full = (row: ConversationRow) =>
    fullConversation(row, accountRows, contactRows);

  const prisma = {
    whatsAppAccount: {
      findMany: async (args: Args) => {
        numberSelects.push(args.select);

        return sortAccounts(
          accountRows.filter((row) => matchesWhere(row, args.where ?? {})),
        ).map((row) => pick(row, args.select));
      },
      findFirst: async (args: Args) => {
        accountQueries.push(args.where ?? {});

        const matched = accountRows.filter((row) =>
          matchesWhere(row, args.where ?? {}),
        );
        const sorted = args.orderBy ? sortAccounts(matched) : matched;
        const row = sorted[0];

        return row ? pick(row, args.select) : null;
      },
    },
    conversation: {
      findMany: async (args: Args) => {
        const matched = conversationRows
          .filter((row) => matchesWhere(row, args.where ?? {}))
          .sort(byLastMessageDesc);

        return matched.slice(0, args.take ?? matched.length).map(full);
      },
      findFirst: async (args: Args) => {
        const row = conversationRows.find((candidate) =>
          matchesWhere(candidate, args.where ?? {}),
        );

        if (!row) return null;

        // `mustConversation` selects the whole view; `sendTarget` selects the
        // reply facts only, and has no `status`.
        if (args.select?.status) return full(row);

        const contact = contactRows.find(
          (candidate) => candidate.id === row.contactId,
        );

        return {
          id: row.id,
          accountId: row.accountId,
          lastInboundAt: row.lastInboundAt,
          contact: { waId: contact?.waId ?? "" },
        };
      },
      findUnique: async (args: Args) => {
        const key = (args.where?.accountId_contactId ?? {}) as {
          accountId?: string;
          contactId?: string;
        };
        const row = conversationRows.find(
          (candidate) =>
            candidate.accountId === key.accountId &&
            candidate.contactId === key.contactId,
        );

        return row ? full(row) : null;
      },
      create: async (args: Args) => {
        const data = args.data as {
          workspaceId: string;
          accountId: string;
          contactId: string;
        };

        if (
          conversationRows.some(
            (row) =>
              row.accountId === data.accountId && row.contactId === data.contactId,
          )
        ) {
          throw { code: "P2002" };
        }

        const row = makeConversation(
          `chat-new-${++seq}`,
          data.accountId,
          data.contactId,
          {
            workspaceId: data.workspaceId,
            lastMessageAt: new Date("2026-12-20T10:00:00.000Z"),
          },
        );

        conversationRows.push(row);
        return full(row);
      },
      updateMany: async () => ({ count: 0 }),
      groupBy: async (args: Args) => {
        groupByCalls.push(args);

        const scoped = conversationRows.filter((row) =>
          matchesWhere(row, args.where ?? {}),
        );

        return groupRows(
          scoped,
          args.by ?? [],
          Boolean(args._sum?.unreadCount),
        );
      },
      aggregate: async (args: Args) => {
        const scoped = conversationRows.filter((row) =>
          matchesWhere(row, args.where ?? {}),
        );

        return {
          _count: { _all: scoped.length },
          _sum: {
            unreadCount: scoped.reduce((total, row) => total + row.unreadCount, 0),
          },
        };
      },
    },
    contact: {
      findMany: async (args: Args) => {
        const matched = contactRows
          .filter((row) => matchesWhere(row, args.where ?? {}))
          .sort(
            (a, b) =>
              b.updatedAt.getTime() - a.updatedAt.getTime() ||
              b.createdAt.getTime() - a.createdAt.getTime(),
          );

        return matched
          .slice(0, args.take ?? matched.length)
          .map((row) => pick(row, args.select));
      },
      findFirst: async (args: Args) => {
        const row = contactRows.find((candidate) =>
          matchesWhere(candidate, args.where ?? {}),
        );

        return row ? pick(row, args.select) : null;
      },
    },
    channelAccount: {
      findFirst: async (args: Args) => {
        const row = accountRows.find((candidate) =>
          matchesWhere(candidate, args.where ?? {}),
        );

        if (!row) return null;

        return {
          channel: "WHATSAPP",
          externalId: row.phoneNumberId,
          whatsapp: {
            phoneNumberId: row.phoneNumberId,
            businessAccountId: row.businessAccountId,
            graphVersion: row.graphVersion,
            accessTokenCipher: row.accessTokenCipher,
            status: row.status,
          },
          instagram: null,
        };
      },
    },
    messageTemplate: {
      findFirst: async (args: Args) => {
        const template = {
          id: TEMPLATE_ID,
          workspaceId: WS,
          name: "hello_world",
          language: "en",
          businessAccountId: options.templateWaba ?? null,
          status: "APPROVED",
          parameterFormat: "NAMED",
          components: [{ type: "BODY", text: "Hello" }],
          mediaPath: null,
        };

        return matchesWhere(template, args.where ?? {})
          ? pick(template, args.select)
          : null;
      },
    },
  } as unknown as PrismaService;

  const sender = {
    text: async (input: Record<string, unknown>) => {
      sentTexts.push(input);
      return { id: "msg-text-1" };
    },
    template: async (input: Record<string, unknown>) => {
      sentTemplates.push(input);
      return { id: "msg-template-1" };
    },
  } as unknown as InboxSender;

  const workspaces = {
    primaryFor: async () => ({ workspaceId: WS, userId, role }),
  } as unknown as WorkspacesService;

  const templatePhotos = {
    linkOf: async () => null,
  } as unknown as TemplatePhoto;

  return {
    inbox: new InboxService(
      prisma,
      workspaces,
      sender,
      {} as MediaStorage,
      templatePhotos,
    ),
    conversations: conversationRows,
    groupByCalls,
    numberSelects,
    accountQueries,
    sentTexts,
    sentTemplates,
  };
}

/* ------------------------------------------------------------------ */
/* GET /v1/inbox/numbers                                               */
/* ------------------------------------------------------------------ */

test("numbers lists live numbers default-first with one grouped count query", async () => {
  const { inbox, groupByCalls, numberSelects } = setup();

  const result = await inbox.numbers(claims);

  assert.equal(result.defaultAccountId, ACC_A);
  // Disconnected and other-tenant numbers are not part of the switcher.
  assert.deepEqual(
    result.numbers.map((row) => row.id),
    [ACC_A, ACC_B],
  );

  const [sales, branch] = result.numbers;

  assert.equal(sales.accountId, ACC_A);
  assert.equal(sales.phoneNumberId, "pn-a");
  assert.equal(sales.label, "Sales");
  assert.equal(sales.isDefault, true);
  assert.equal(sales.displayPhoneNumber, "+91 90000 00001");
  assert.equal(sales.verifiedName, "Dosa HQ");
  assert.equal(sales.source, "EMBEDDED_SIGNUP");
  assert.equal(sales.live, true);
  assert.deepEqual(sales.counts, { open: 1, pending: 1, closed: 1, total: 3 });
  assert.equal(sales.unread, 4);

  assert.equal(branch.accountId, ACC_B);
  assert.equal(branch.phoneNumberId, "pn-b");
  assert.equal(branch.label, null);
  assert.equal(branch.isDefault, false);
  assert.equal(branch.displayPhoneNumber, "+91 90000 00002");
  assert.equal(branch.verifiedName, "Dosa Branch");
  assert.equal(branch.source, "MANUAL");
  // No GET handshake landed for this number yet: it is connected but not live.
  assert.equal(branch.live, false);
  assert.deepEqual(branch.counts, { open: 2, pending: 0, closed: 1, total: 3 });
  assert.equal(branch.unread, 7);

  // One grouped query answers the whole switcher, never one per number.
  assert.equal(groupByCalls.length, 1);
  assert.deepEqual(groupByCalls[0].by, ["accountId", "status"]);

  // Credentials are never selected, let alone returned.
  const selection = numberSelects[0] ?? {};
  assert.equal("accessTokenCipher" in selection, false);
  assert.equal("verifyTokenCipher" in selection, false);
  assert.equal("graphVersion" in selection, false);
  assert.doesNotMatch(JSON.stringify(result), /cipher|sealed/i);
});

test("numbers scopes an Agent's counters to their own queue", async () => {
  const { inbox } = setup({ role: "AGENT" });

  const result = await inbox.numbers(claims);

  assert.deepEqual(
    result.numbers.map((row) => [row.id, row.counts, row.unread]),
    [
      // A: own/unclaimed open + pending; the closed thread is someone else's.
      [ACC_A, { open: 1, pending: 1, closed: 0, total: 2 }, 4],
      // B: only the thread assigned to this Agent.
      [ACC_B, { open: 1, pending: 0, closed: 0, total: 1 }, 5],
    ],
  );
});

/* ------------------------------------------------------------------ */
/* GET /v1/inbox/summary?accountId=…                                   */
/* ------------------------------------------------------------------ */

test("summary without a number keeps counting the workspace from the default number", async () => {
  const { inbox } = setup();

  const result = await inbox.summary(claims);

  // Every workspace thread, including the disconnected number's history.
  assert.deepEqual(result.counts, { open: 4, pending: 1, closed: 2, total: 7 });
  assert.equal(result.unread, 15);
  assert.deepEqual(result.channel, {
    phoneNumberId: "pn-a",
    display: "+91 90000 00001",
    verifiedName: "Dosa HQ",
    source: "EMBEDDED_SIGNUP",
    live: true,
  });
});

test("summary with a number scopes counts and channel facts to that number", async () => {
  const { inbox } = setup();

  const branch = await inbox.summary(claims, { accountId: ACC_B });

  assert.deepEqual(branch.counts, { open: 2, pending: 0, closed: 1, total: 3 });
  assert.equal(branch.unread, 7);
  assert.deepEqual(branch.channel, {
    phoneNumberId: "pn-b",
    display: "+91 90000 00002",
    verifiedName: "Dosa Branch",
    source: "MANUAL",
    live: false,
  });

  // A disconnected number still answers for its own history.
  const old = await inbox.summary(claims, { accountId: ACC_OFF });

  assert.deepEqual(old.counts, { open: 1, pending: 0, closed: 0, total: 1 });
  assert.equal(old.unread, 4);
  assert.equal(old.channel?.phoneNumberId, "pn-off");
  assert.equal(old.channel?.live, false);
});

test("summary scopes an Agent to the chosen number and their queue", async () => {
  const { inbox } = setup({ role: "AGENT" });

  const result = await inbox.summary(claims, { accountId: ACC_B });

  assert.deepEqual(result.counts, { open: 1, pending: 0, closed: 0, total: 1 });
  assert.equal(result.unread, 5);
  assert.equal(result.channel?.phoneNumberId, "pn-b");
});

test("summary and list refuse a malformed or foreign number without leaking", async () => {
  const { inbox } = setup();

  for (const bad of ["not-a-uuid", "1111"]) {
    await assert.rejects(
      () => inbox.summary(claims, { accountId: bad }),
      (error: unknown) => {
        assert.ok(error instanceof BadRequestException);
        assert.match(error.message, /Unknown number filter/);
        return true;
      },
    );

    await assert.rejects(
      () => inbox.list(claims, { accountId: bad }),
      (error: unknown) => {
        assert.ok(error instanceof BadRequestException);
        assert.match(error.message, /Unknown number filter/);
        return true;
      },
    );
  }

  for (const call of [
    () => inbox.summary(claims, { accountId: ACC_FOREIGN }),
    () => inbox.list(claims, { accountId: ACC_FOREIGN }),
  ]) {
    await assert.rejects(call, (error: unknown) => {
      assert.ok(error instanceof NotFoundException);
      const body = error.getResponse() as { code: string; message: string };
      assert.equal(body.code, "NUMBER_MISSING");
      return true;
    });
  }
});

/* ------------------------------------------------------------------ */
/* GET /v1/inbox/conversations?accountId=…                             */
/* ------------------------------------------------------------------ */

test("list filters by number and every thread names its own number", async () => {
  const { inbox } = setup();

  const branch = await inbox.list(claims, { accountId: ACC_B });

  assert.deepEqual(
    branch.conversations.map((row) => row.id),
    ["chat-b-open", "chat-b-open-2", "chat-b-closed"],
  );

  for (const row of branch.conversations) {
    assert.deepEqual(row.account, {
      id: ACC_B,
      label: null,
      displayPhoneNumber: "+91 90000 00002",
      verifiedName: "Dosa Branch",
    });
  }

  const all = await inbox.list(claims, {});
  const byId = new Map(all.conversations.map((row) => [row.id, row]));

  assert.equal(all.conversations.length, 7);
  assert.equal(byId.has("chat-foreign-open"), false);
  assert.deepEqual(byId.get("chat-a-open")?.account, {
    id: ACC_A,
    label: "Sales",
    displayPhoneNumber: "+91 90000 00001",
    verifiedName: "Dosa HQ",
  });
  assert.equal(byId.get("chat-b-open")?.account.id, ACC_B);
  assert.equal(byId.get("chat-off-open")?.account.id, ACC_OFF);
  // No credentials ever ride along on a conversation.
  assert.doesNotMatch(JSON.stringify(all), /cipher/i);
});

test("list still reads the history of a disconnected number when it is named", async () => {
  const { inbox } = setup();

  const old = await inbox.list(claims, { accountId: ACC_OFF });

  assert.deepEqual(
    old.conversations.map((row) => row.id),
    ["chat-off-open"],
  );
  assert.equal(old.conversations[0].account.id, ACC_OFF);
  assert.equal(old.conversations[0].account.displayPhoneNumber, "+91 90000 00003");
  assert.equal(old.conversations[0].account.verifiedName, "Dosa Old");
});

/* ------------------------------------------------------------------ */
/* GET /v1/inbox/contacts?accountId=…                                  */
/* ------------------------------------------------------------------ */

test("contacts marks started threads on the chosen number only", async () => {
  const recent = new Date(Date.now() - 10 * 60 * 1000);
  const { inbox } = setup({
    conversations: [
      makeConversation("chat-a-1", ACC_A, CONTACT_1, { lastInboundAt: recent }),
      makeConversation("chat-b-2", ACC_B, CONTACT_2, { lastInboundAt: recent }),
      makeConversation("chat-off-3", ACC_OFF, CONTACT_3, { lastInboundAt: recent }),
    ],
  });

  const onDefault = await inbox.contacts(claims, {});

  assert.deepEqual(
    onDefault.contacts.map((row) => [row.id, row.conversationId]),
    [
      [CONTACT_1, "chat-a-1"],
      [CONTACT_2, null],
      [CONTACT_3, null],
    ],
  );

  const onBranch = await inbox.contacts(claims, { accountId: ACC_B });

  assert.deepEqual(
    onBranch.contacts.map((row) => [row.id, row.conversationId]),
    [
      [CONTACT_1, null],
      [CONTACT_2, "chat-b-2"],
      [CONTACT_3, null],
    ],
  );
});

test("contacts refuses a foreign, malformed or disconnected number", async () => {
  const { inbox } = setup();

  await assert.rejects(
    () => inbox.contacts(claims, { accountId: ACC_FOREIGN }),
    (error: unknown) => {
      assert.ok(error instanceof NotFoundException);
      assert.equal((error.getResponse() as { code: string }).code, "NUMBER_MISSING");
      return true;
    },
  );

  await assert.rejects(
    () => inbox.contacts(claims, { accountId: "nope" }),
    (error: unknown) => {
      assert.ok(error instanceof BadRequestException);
      assert.match(error.message, /Unknown number filter/);
      return true;
    },
  );

  await assert.rejects(
    () => inbox.contacts(claims, { accountId: ACC_OFF }),
    (error: unknown) => {
      assert.ok(error instanceof BadRequestException);
      const body = error.getResponse() as { code: string; message: string };
      assert.equal(body.code, "NUMBER_DISCONNECTED");
      assert.match(body.message, /disconnected/i);
      return true;
    },
  );
});

/* ------------------------------------------------------------------ */
/* POST /v1/inbox/conversations                                        */
/* ------------------------------------------------------------------ */

test("startConversation opens a thread on the chosen number, and the same contact holds one per number", async () => {
  const { inbox, conversations } = setup({ conversations: [] });

  const branch = await inbox.startConversation(claims, {
    contactId: CONTACT_1,
    accountId: ACC_B,
  });

  assert.equal(branch.created, true);
  assert.equal(branch.conversation.contact.id, CONTACT_1);
  assert.equal(branch.conversation.account.id, ACC_B);
  assert.equal(branch.conversation.account.displayPhoneNumber, "+91 90000 00002");
  assert.equal(branch.conversation.account.verifiedName, "Dosa Branch");

  // Absent accountId keeps the old default: the workspace's default number.
  const sales = await inbox.startConversation(claims, { contactId: CONTACT_1 });

  assert.equal(sales.created, true);
  assert.equal(sales.conversation.account.id, ACC_A);
  assert.equal(conversations.length, 2);
  assert.deepEqual(
    conversations.map((row) => [row.contactId, row.accountId]),
    [
      [CONTACT_1, ACC_B],
      [CONTACT_1, ACC_A],
    ],
  );

  // Asking again on the same number reuses that number's thread.
  const again = await inbox.startConversation(claims, {
    contactId: CONTACT_1,
    accountId: ACC_B,
  });

  assert.equal(again.created, false);
  assert.equal(again.conversation.id, branch.conversation.id);
  assert.equal(conversations.length, 2);
});

test("startConversation refuses a foreign, malformed or disconnected number", async () => {
  const { inbox, conversations } = setup({ conversations: [] });

  await assert.rejects(
    () =>
      inbox.startConversation(claims, {
        contactId: CONTACT_1,
        accountId: ACC_FOREIGN,
      }),
    (error: unknown) => {
      assert.ok(error instanceof NotFoundException);
      assert.equal((error.getResponse() as { code: string }).code, "NUMBER_MISSING");
      return true;
    },
  );

  await assert.rejects(
    () =>
      inbox.startConversation(claims, {
        contactId: CONTACT_1,
        accountId: "nope",
      }),
    (error: unknown) => {
      assert.ok(error instanceof BadRequestException);
      assert.match(error.message, /Unknown number filter/);
      return true;
    },
  );

  await assert.rejects(
    () =>
      inbox.startConversation(claims, {
        contactId: CONTACT_1,
        accountId: ACC_OFF,
      }),
    (error: unknown) => {
      assert.ok(error instanceof BadRequestException);
      const body = error.getResponse() as { code: string; message: string };
      assert.equal(body.code, "NUMBER_DISCONNECTED");
      return true;
    },
  );

  assert.equal(conversations.length, 0);
});

/* ------------------------------------------------------------------ */
/* Sends answer from the conversation's own number                     */
/* ------------------------------------------------------------------ */

test("a reply on a second number is sent with that number's credentials", async () => {
  const { inbox, sentTexts } = setup();

  await inbox.sendText(claims, "chat-b-open", { body: "Hello from the branch" });
  await inbox.sendText(claims, "chat-a-open", { body: "Hello from sales" });

  assert.equal(sentTexts.length, 2);

  const [branch, sales] = sentTexts as {
    conversationId: string;
    waId: string;
    body: string;
    account: {
      channel: string;
      phoneNumberId: string | null;
      accessTokenCipher: string;
      graphVersion: string;
    };
  }[];

  assert.equal(branch.conversationId, "chat-b-open");
  assert.equal(branch.waId, "919900000001");
  assert.equal(branch.body, "Hello from the branch");
  assert.equal(branch.account.channel, "WHATSAPP");
  assert.equal(branch.account.phoneNumberId, "pn-b");
  assert.equal(branch.account.accessTokenCipher, "cipher-b");
  assert.equal(branch.account.graphVersion, "v23.0");

  assert.equal(sales.conversationId, "chat-a-open");
  assert.equal(sales.waId, "919900000001");
  assert.equal(sales.account.phoneNumberId, "pn-a");
  assert.equal(sales.account.accessTokenCipher, "cipher-a");
});

test("a template on a second number is sent with that number's credentials", async () => {
  const { inbox, sentTemplates } = setup();

  await inbox.sendTemplate(claims, "chat-b-open", { templateId: TEMPLATE_ID });
  await inbox.sendTemplate(claims, "chat-a-open", { templateId: TEMPLATE_ID });

  assert.equal(sentTemplates.length, 2);

  const [branch, sales] = sentTemplates as {
    conversationId: string;
    waId: string;
    name: string;
    language: string;
    account: { phoneNumberId: string | null; accessTokenCipher: string };
  }[];

  assert.equal(branch.conversationId, "chat-b-open");
  assert.equal(branch.waId, "919900000001");
  assert.equal(branch.name, "hello_world");
  assert.equal(branch.language, "en");
  assert.equal(branch.account.phoneNumberId, "pn-b");
  assert.equal(branch.account.accessTokenCipher, "cipher-b");

  assert.equal(sales.conversationId, "chat-a-open");
  assert.equal(sales.account.phoneNumberId, "pn-a");
  assert.equal(sales.account.accessTokenCipher, "cipher-a");
});

test("a template from another WABA is refused before Meta is called", async () => {
  const { inbox, sentTemplates } = setup({ templateWaba: "waba-a" });

  await assert.rejects(
    () => inbox.sendTemplate(claims, "chat-b-open", { templateId: TEMPLATE_ID }),
    (error: unknown) => {
      assert.ok(error instanceof ConflictException);
      const body = error.getResponse() as { code: string };
      assert.equal(body.code, "TEMPLATE_WRONG_WABA");
      return true;
    },
  );

  assert.equal(sentTemplates.length, 0);

  // The number whose WABA owns the template sends it normally.
  await inbox.sendTemplate(claims, "chat-a-open", { templateId: TEMPLATE_ID });
  assert.equal(sentTemplates.length, 1);
});
