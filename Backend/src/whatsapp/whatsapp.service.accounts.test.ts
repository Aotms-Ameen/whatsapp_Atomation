import assert from "node:assert/strict";
import { test } from "node:test";

import {
  BadRequestException,
  ConflictException,
  NotFoundException,
} from "@nestjs/common";
import type { ConfigService } from "@nestjs/config";

import type { AuthClaims } from "../auth/auth.types";
import type { SecretBox } from "../common/crypto/secret-box";
import type { PrismaService } from "../prisma/prisma.service";
import type { WorkspacesService } from "../workspaces/workspaces.service";
import type { CoexistenceStarter } from "./coexistence.starter";
import type { ConnectWhatsAppDto } from "./dto/connect-whatsapp.dto";
import type { MetaGraph } from "./meta-graph";
import { WhatsAppService } from "./whatsapp.service";

/**
 * Phase 2: the workspace can hold several WhatsApp numbers, and every
 * management action names one of them. These tests pin the tenancy boundary
 * (foreign ids are 404s), the public list's lack of credential material, and
 * that a per-number action writes only that number's row.
 */

const CLAIMS = { id: "user-1", email: "one@test.dev" } as AuthClaims;

const WS = "11111111-1111-1111-1111-111111111111";
const OTHER_WS = "22222222-2222-2222-2222-222222222222";
const A_ID = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa";
const B_ID = "bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb";
const C_ID = "cccccccc-cccc-cccc-cccc-cccccccccccc";

type Status = "VERIFIED" | "FAILED" | "DISCONNECTED";

interface Row {
  id: string;
  workspaceId: string;
  userId: string;
  label: string | null;
  isDefault: boolean;
  phoneNumberId: string;
  businessAccountId: string;
  graphVersion: string;
  appId: string | null;
  displayPhoneNumber: string | null;
  verifiedName: string | null;
  qualityRating: string | null;
  businessName: string | null;
  status: Status;
  source: "MANUAL" | "EMBEDDED_SIGNUP";
  onBizApp: boolean;
  stateSyncAt: Date | null;
  stateSyncRequestId: string | null;
  historySyncAt: Date | null;
  historySyncRequestId: string | null;
  historySyncDoneAt: Date | null;
  historySyncError: string | null;
  lastVerifiedAt: Date | null;
  lastCheckAt: Date | null;
  tokenExpiresAt: Date | null;
  failureReason: string | null;
  webhookVerifiedAt: Date | null;
  lastEventAt: Date | null;
  eventCount: number;
  accessTokenCipher: string | null;
  verifyTokenCipher: string | null;
  appSecretCipher: string | null;
  disconnectedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

function makeRow(overrides: Partial<Row> & Pick<Row, "id" | "phoneNumberId">): Row {
  const recent = new Date();

  return {
    workspaceId: WS,
    userId: "user-1",
    label: null,
    isDefault: false,
    businessAccountId: "waba-1",
    graphVersion: "v27.0",
    appId: "app-1",
    displayPhoneNumber: "+91 90000 00001",
    verifiedName: "Dosa",
    qualityRating: "GREEN",
    businessName: "Dosa",
    status: "VERIFIED",
    source: "MANUAL",
    onBizApp: false,
    stateSyncAt: null,
    stateSyncRequestId: null,
    historySyncAt: null,
    historySyncRequestId: null,
    historySyncDoneAt: null,
    historySyncError: null,
    lastVerifiedAt: recent,
    lastCheckAt: recent,
    tokenExpiresAt: null,
    failureReason: null,
    webhookVerifiedAt: recent,
    lastEventAt: null,
    eventCount: 0,
    accessTokenCipher: "sealed:token-default",
    verifyTokenCipher: "sealed:verify-default",
    appSecretCipher: "sealed:secret-default",
    disconnectedAt: null,
    createdAt: recent,
    updatedAt: recent,
    ...overrides,
  };
}

function matches(row: Row, where: Record<string, unknown> | undefined): boolean {
  for (const [key, value] of Object.entries(where ?? {})) {
    const field = (row as unknown as Record<string, unknown>)[key];

    if (
      value !== null &&
      typeof value === "object" &&
      "not" in (value as Record<string, unknown>)
    ) {
      if (field === (value as { not: unknown }).not) return false;
      continue;
    }

    if (field !== value) return false;
  }

  return true;
}

function compare(av: unknown, bv: unknown): number {
  if (av === bv) return 0;
  if (av === null || av === undefined) return -1;
  if (bv === null || bv === undefined) return 1;
  if (av instanceof Date && bv instanceof Date) return av.getTime() - bv.getTime();
  if (typeof av === "boolean" && typeof bv === "boolean") return Number(av) - Number(bv);
  return String(av).localeCompare(String(bv));
}

function sorted(rows: Row[], orderBy: unknown): Row[] {
  const specs: { field: keyof Row; dir: "asc" | "desc" }[] = [];

  const add = (spec: unknown) => {
    if (spec && typeof spec === "object") {
      for (const [field, dir] of Object.entries(spec)) {
        specs.push({ field: field as keyof Row, dir: dir === "desc" ? "desc" : "asc" });
      }
    }
  };

  if (Array.isArray(orderBy)) orderBy.forEach(add);
  else add(orderBy);

  if (specs.length === 0) return [...rows];

  return [...rows].sort((a, b) => {
    for (const spec of specs) {
      const diff = compare(a[spec.field], b[spec.field]);
      if (diff !== 0) return spec.dir === "desc" ? -diff : diff;
    }
    return 0;
  });
}

interface Args {
  where?: Record<string, unknown>;
  orderBy?: unknown;
  select?: Record<string, unknown>;
  data?: Record<string, unknown>;
  create?: Record<string, unknown>;
  update?: Record<string, unknown>;
  [key: string]: unknown;
}

function harness(
  rows: Row[],
  options: {
    limit?: number;
    channel?: { id: string; workspaceId: string; label: string | null }[];
    meta?: Record<string, unknown>;
    embedded?: boolean;
  } = {},
) {
  const channel = options.channel ?? [];
  const calls = {
    findFirst: [] as Args[],
    findMany: [] as Args[],
    findUnique: [] as Args[],
    updates: [] as Args[],
    updateMany: [] as Args[],
    upserts: [] as Args[],
    counts: [] as Args[],
    channelUpdates: [] as Args[],
    transactions: [] as unknown[],
    phones: [] as { version: string; phoneNumberId: string; token: string }[],
    profiles: [] as { version: string; phoneNumberId: string; token: string }[],
    qrLists: [] as { phoneNumberId: string; token: string }[],
    qrCreates: [] as { phoneNumberId: string; token: string; message: string }[],
    coexistence: [] as { id: string }[],
  };

  const prisma: Record<string, unknown> = {
    whatsAppAccount: {
      findFirst: async (args: Args) => {
        calls.findFirst.push(args);
        const found = sorted(
          rows.filter((row) => matches(row, args.where)),
          args.orderBy,
        );
        return found[0] ?? null;
      },
      findMany: async (args: Args) => {
        calls.findMany.push(args);
        return sorted(
          rows.filter((row) => matches(row, args.where)),
          args.orderBy,
        ).map((row) => ({ ...row }));
      },
      findUnique: async (args: Args) => {
        calls.findUnique.push(args);
        const phone = args.where?.phoneNumberId;
        return rows.find((row) => row.phoneNumberId === phone) ?? null;
      },
      count: async (args: Args) => {
        calls.counts.push(args);
        return rows.filter((row) => matches(row, args.where)).length;
      },
      update: async (args: Args) => {
        calls.updates.push(args);
        const target = rows.find((row) => row.id === args.where?.id);
        if (!target) throw new Error("update target missing");
        Object.assign(target, args.data ?? {});
        return { ...target };
      },
      updateMany: async (args: Args) => {
        calls.updateMany.push(args);
        const targets = rows.filter((row) => matches(row, args.where));
        for (const target of targets) Object.assign(target, args.data ?? {});
        return { count: targets.length };
      },
      upsert: async (args: Args) => {
        calls.upserts.push(args);
        const phone = args.where?.phoneNumberId;
        const existing = rows.find((row) => row.phoneNumberId === phone);
        if (!existing) throw new Error("test harness does not create rows");
        Object.assign(existing, args.update ?? {});
        return { ...existing };
      },
    },
    channelAccount: {
      updateMany: async (args: Args) => {
        calls.channelUpdates.push(args);
        const targets = channel.filter((row) =>
          matches(row as unknown as Row, args.where),
        );
        for (const target of targets) Object.assign(target, args.data ?? {});
        return { count: targets.length };
      },
    },
    webhookAttempt: { findFirst: async () => null },
    $transaction: async (input: unknown) => {
      calls.transactions.push(input);
      if (typeof input === "function") {
        return (input as (tx: unknown) => unknown)(prisma);
      }
      if (Array.isArray(input)) return Promise.all(input);
      throw new Error("unsupported transaction input");
    },
  };

  const meta = {
    getPhoneNumber: async (version: string, phoneNumberId: string, token: string) => {
      calls.phones.push({ version, phoneNumberId, token });
      if (options.meta?.getPhoneNumber) {
        return (options.meta.getPhoneNumber as Function)(version, phoneNumberId, token);
      }
      return {
        id: phoneNumberId,
        display_phone_number: "+91 90000 00001",
        verified_name: "Dosa",
        quality_rating: "GREEN",
        is_on_biz_app: false,
      };
    },
    getBusinessAccount: async () => ({ id: "waba-1", name: "Dosa" }),
    ensureSubscribed: async () => undefined,
    getBusinessProfile: async (version: string, phoneNumberId: string, token: string) => {
      calls.profiles.push({ version, phoneNumberId, token });
      return { about: "Fresh food", websites: [] };
    },
    listQrCodes: async (version: string, phoneNumberId: string, token: string) => {
      calls.qrLists.push({ phoneNumberId, token });
      return [];
    },
    createQrCode: async (
      _version: string,
      phoneNumberId: string,
      token: string,
      input: { message: string },
    ) => {
      calls.qrCreates.push({ phoneNumberId, token, message: input.message });
      return {
        code: "qr-1",
        prefilled_message: input.message,
        deep_link_url: "https://wa.me/message/qr-1",
        qr_image_url: null,
      };
    },
    updateQrCode: async () => ({
      code: "qr-1",
      prefilled_message: "Hi",
      deep_link_url: "https://wa.me/message/qr-1",
    }),
    deleteQrCode: async () => undefined,
  } as unknown as MetaGraph;

  const box = {
    seal: (value: string) => `sealed:${value}`,
    open: (value: string) => value.replace("sealed:", ""),
    hint: (value: string) => `••${value.slice(-4)}`,
  } as unknown as SecretBox;

  const config = {
    get: (key: string) =>
      key === "WHATSAPP_MAX_NUMBERS_PER_WORKSPACE" && options.limit !== undefined
        ? String(options.limit)
        : undefined,
  } as unknown as ConfigService;

  const workspaces = {
    primaryFor: async () => ({ userId: "user-1", workspaceId: WS, role: "OWNER" }),
  } as unknown as WorkspacesService;

  const coexistence = {
    begin: async (row: { id: string }) => {
      calls.coexistence.push(row);
    },
  } as unknown as CoexistenceStarter;

  const service = new WhatsAppService(
    prisma as unknown as PrismaService,
    workspaces,
    meta,
    box,
    config,
    coexistence,
  );

  return { service, rows, channel, calls };
}

function standardRows(): Row[] {
  const older = new Date(Date.now() - 3 * 24 * 60 * 60 * 1000);
  const middle = new Date(Date.now() - 2 * 24 * 60 * 60 * 1000);
  const newer = new Date(Date.now() - 1 * 24 * 60 * 60 * 1000);

  return [
    makeRow({
      id: A_ID,
      phoneNumberId: "1001",
      isDefault: true,
      label: "Main line",
      accessTokenCipher: "sealed:token-A",
      verifyTokenCipher: "sealed:verify-A",
      appSecretCipher: "sealed:secret-A",
      createdAt: newer,
    }),
    makeRow({
      id: B_ID,
      phoneNumberId: "1002",
      label: "Sales line",
      displayPhoneNumber: "+91 90000 00002",
      accessTokenCipher: "sealed:token-B",
      verifyTokenCipher: "sealed:verify-B",
      createdAt: older,
    }),
    makeRow({
      id: C_ID,
      phoneNumberId: "1003",
      label: "Old line",
      displayPhoneNumber: "+91 90000 00003",
      createdAt: middle,
      status: "DISCONNECTED",
      failureReason: "Disconnected.",
      accessTokenCipher: null,
      verifyTokenCipher: null,
      appSecretCipher: null,
      webhookVerifiedAt: null,
    }),
  ];
}

function statusOf(error: unknown): number {
  assert.ok(error instanceof BadRequestException || error instanceof NotFoundException || error instanceof ConflictException);
  return (error as { getStatus(): number }).getStatus();
}

test("the list returns every number default first and leaks no credential material", async () => {
  const { service, calls } = harness(standardRows());

  const result = await service.listAccounts(CLAIMS);

  assert.equal(result.count, 3);
  assert.equal(result.defaultAccountId, A_ID);
  assert.deepEqual(
    result.accounts.map((account) => account.id),
    [A_ID, B_ID, C_ID],
  );
  assert.equal(result.accounts[0].accountId, result.accounts[0].id);
  assert.equal(result.accounts[0].label, "Main line");
  assert.equal(result.accounts[0].receiving, true);
  assert.equal(result.accounts[2].status, "DISCONNECTED");
  assert.equal(result.accounts[2].receiving, false);

  const serialized = JSON.stringify(result);
  for (const forbidden of [
    "accessTokenCipher",
    "verifyTokenCipher",
    "appSecretCipher",
    "accessTokenHint",
    "verifyTokenHint",
    "appSecretHint",
    "webhook",
    "sealed:",
  ]) {
    assert.ok(!serialized.includes(forbidden), `list leaked ${forbidden}`);
  }

  const select = calls.findMany[0].select as Record<string, unknown>;
  for (const cipher of ["accessTokenCipher", "verifyTokenCipher", "appSecretCipher"]) {
    assert.equal(select[cipher], undefined, `select read ${cipher}`);
  }
  assert.equal(select.webhookVerifiedAt, true, "receiving needs the handshake stamp");
});

test("a foreign or malformed number id is a 404 and malformed ids never reach Prisma", async () => {
  const rows = standardRows();
  rows.push(
    makeRow({
      id: "dddddddd-dddd-dddd-dddd-dddddddddddd",
      phoneNumberId: "2001",
      workspaceId: OTHER_WS,
      accessTokenCipher: "sealed:other",
    }),
  );
  const { service, calls } = harness(rows);

  await assert.rejects(
    () => service.accountConnection(CLAIMS, "dddddddd-dddd-dddd-dddd-dddddddddddd"),
    (error: unknown) => {
      assert.equal(statusOf(error), 404);
      assert.match((error as Error).message, /does not exist/);
      return true;
    },
  );
  assert.deepEqual(calls.findFirst[0].where, {
    id: "dddddddd-dddd-dddd-dddd-dddddddddddd",
    workspaceId: WS,
  });

  const looked = calls.findFirst.length;
  await assert.rejects(() => service.accountConnection(CLAIMS, "not-a-uuid"), (error: unknown) => {
    assert.equal(statusOf(error), 404);
    return true;
  });
  assert.equal(calls.findFirst.length, looked, "malformed id must not reach Prisma");

  await assert.rejects(() => service.renameAccount(CLAIMS, "not-a-uuid", { label: "x" }), (error: unknown) => {
    assert.equal(statusOf(error), 404);
    return true;
  });
  await assert.rejects(() => service.disconnectAccount(CLAIMS, "not-a-uuid"), (error: unknown) => {
    assert.equal(statusOf(error), 404);
    return true;
  });
});

test("rename trims the label in both identity tables and empty clears it", async () => {
  const rows = standardRows();
  const channel = [{ id: A_ID, workspaceId: WS, label: null as string | null }];
  const { service, calls } = harness(rows, { channel });

  const renamed = await service.renameAccount(CLAIMS, A_ID, { label: "  Sales line  " });

  assert.equal(renamed.account.label, "Sales line");
  assert.equal(renamed.account.accountId, A_ID);
  assert.equal(rows[0].label, "Sales line");
  assert.equal(channel[0].label, "Sales line");
  assert.deepEqual(calls.channelUpdates[0].where, { id: A_ID, workspaceId: WS });
  assert.deepEqual(calls.channelUpdates[0].data, { label: "Sales line" });
  assert.equal(calls.transactions.length, 1);

  const cleared = await service.renameAccount(CLAIMS, A_ID, { label: "   " });
  assert.equal(cleared.account.label, null);
  assert.equal(rows[0].label, null);
  assert.equal(channel[0].label, null);

  const writes = calls.updates.length;
  await assert.rejects(() => service.renameAccount(CLAIMS, A_ID, { label: "x".repeat(61) }), (error: unknown) => {
    assert.equal(statusOf(error), 400);
    return true;
  });
  assert.equal(calls.updates.length, writes, "an over-long label must write nothing");
});

test("making a number default swaps the flag in one transaction and refuses a disconnected row", async () => {
  const rows = standardRows();
  const { service, calls } = harness(rows);

  const result = await service.setDefaultAccount(CLAIMS, B_ID);

  assert.equal(result.account.id, B_ID);
  assert.equal(result.account.isDefault, true);
  assert.equal(rows[0].isDefault, false);
  assert.equal(rows[1].isDefault, true);
  assert.equal(rows[2].isDefault, false);
  assert.equal(calls.transactions.length, 1);
  assert.equal(typeof calls.transactions[0], "function", "swap must run inside an interactive transaction");

  assert.deepEqual(calls.updateMany[0].where, {
    workspaceId: WS,
    isDefault: true,
    id: { not: B_ID },
  });
  assert.deepEqual(calls.updateMany[0].data, { isDefault: false });
  assert.deepEqual(calls.updateMany[1].where, {
    id: B_ID,
    workspaceId: WS,
    status: { not: "DISCONNECTED" },
  });
  assert.deepEqual(calls.updateMany[1].data, { isDefault: true });

  const transactions = calls.transactions.length;
  const writes = calls.updateMany.length;
  await assert.rejects(() => service.setDefaultAccount(CLAIMS, C_ID), (error: unknown) => {
    assert.equal(statusOf(error), 400);
    assert.match((error as Error).message, /disconnected/i);
    return true;
  });
  assert.equal(calls.transactions.length, transactions);
  assert.equal(calls.updateMany.length, writes);
});

test("disconnecting one number erases only its credentials and promotes another default", async () => {
  const rows = standardRows();
  rows[2].status = "VERIFIED";
  rows[2].webhookVerifiedAt = new Date();
  const { service, calls } = harness(rows);

  const removed = await service.disconnectAccount(CLAIMS, B_ID);

  assert.deepEqual(removed, { removed: true });
  const b = rows.find((row) => row.id === B_ID)!;
  const a = rows.find((row) => row.id === A_ID)!;
  assert.equal(b.status, "DISCONNECTED");
  assert.equal(b.accessTokenCipher, null);
  assert.equal(b.verifyTokenCipher, null);
  assert.equal(b.appSecretCipher, null);
  assert.equal(b.webhookVerifiedAt, null);
  assert.equal(b.isDefault, false);
  assert.equal(b.failureReason?.includes("history is kept"), true);
  assert.equal(a.status, "VERIFIED");
  assert.equal(a.accessTokenCipher, "sealed:token-A");
  assert.equal(a.isDefault, true);
  assert.deepEqual(calls.updateMany[0].where, { id: B_ID, workspaceId: WS });

  // Now disconnect the default: the oldest remaining live number takes over.
  await service.disconnectAccount(CLAIMS, A_ID);
  assert.equal(rows.find((row) => row.id === A_ID)!.isDefault, false);
  assert.equal(rows.find((row) => row.id === A_ID)!.status, "DISCONNECTED");
  const remainingDefault = rows.find((row) => row.isDefault);
  assert.equal(remainingDefault?.id, C_ID, "only C is still live after B and A are gone");

  // A disconnected number reports nothing removed and writes nothing.
  const writes = calls.updateMany.length;
  assert.deepEqual(await service.disconnectAccount(CLAIMS, B_ID), { removed: false });
  assert.equal(calls.updateMany.length, writes);
});

test("checking one number uses its own token and writes only that row", async () => {
  const rows = standardRows();
  const stale = new Date(Date.now() - 10 * 60 * 1000);
  rows[1].lastCheckAt = stale;
  const untouchedCheck = rows[0].lastCheckAt?.getTime();
  const { service, calls } = harness(rows);

  const result = await service.checkAccount(CLAIMS, B_ID);

  assert.deepEqual(calls.phones, [
    { version: "v27.0", phoneNumberId: "1002", token: "token-B" },
  ]);
  assert.equal(calls.updates.length, 1);
  assert.deepEqual(calls.updates[0].where, { id: B_ID });
  assert.equal(result.state, "live");
  assert.equal(result.number?.accountId, B_ID);
  assert.deepEqual(result.accounts.map((number) => number.id), [B_ID]);
  assert.equal(result.count, 1);
  assert.equal(result.liveCount, 1);
  assert.equal(rows[0].lastCheckAt?.getTime(), untouchedCheck);
  assert.ok((rows[1].lastCheckAt?.getTime() ?? 0) > stale.getTime());

  await assert.rejects(() => service.checkAccount(CLAIMS, C_ID), (error: unknown) => {
    assert.equal(statusOf(error), 400);
    assert.match((error as Error).message, /disconnected/i);
    return true;
  });
  assert.equal(calls.phones.length, 1, "a disconnected row must not reach Meta");
});

test("status reports every live number and prefers any live one over an error", async () => {
  const failed = standardRows().slice(0, 2);
  failed[0].status = "FAILED";
  failed[0].failureReason = "Meta rejected the access token.";
  failed[1].failureReason = null;

  const live = harness(failed);
  const liveResult = await live.service.status(CLAIMS);
  assert.equal(liveResult.state, "live");
  assert.equal(liveResult.reason, null);
  assert.equal(liveResult.number?.accountId, A_ID);
  assert.deepEqual(liveResult.accounts.map((number) => number.id), [A_ID, B_ID]);
  assert.equal(liveResult.count, 2);
  assert.equal(liveResult.liveCount, 1);
  assert.equal(live.calls.phones.length, 0, "fresh rows must not call Meta");

  const errors = standardRows().slice(0, 2);
  errors[0].status = "FAILED";
  errors[0].failureReason = "Meta rejected the access token.";
  errors[1].webhookVerifiedAt = null;
  errors[1].lastEventAt = null;
  const errorResult = await harness(errors).service.status(CLAIMS);
  assert.equal(errorResult.state, "error");
  assert.match(String(errorResult.reason), /rejected the access token/);
  assert.equal(errorResult.liveCount, 0);

  const pending = standardRows().slice(0, 2);
  for (const row of pending) {
    row.webhookVerifiedAt = null;
    row.lastEventAt = null;
  }
  const pendingResult = await harness(pending).service.status(CLAIMS);
  assert.equal(pendingResult.state, "pending");
  assert.equal(pendingResult.reason, null);

  const empty = await harness([]).service.status(CLAIMS);
  assert.deepEqual(empty, {
    state: "none",
    reason: null,
    number: null,
    accounts: [],
    count: 0,
    liveCount: 0,
  });
});

test("connection and profile routes work per number and the legacy route stays on the default", async () => {
  const rows = standardRows();
  const { service, calls } = harness(rows);

  const legacy = await service.connection(CLAIMS);
  assert.equal(legacy.account?.id, A_ID);
  assert.equal(legacy.stage, "live");

  const b = await service.accountConnection(CLAIMS, B_ID);
  assert.equal(b.account?.id, B_ID);
  assert.equal(b.account?.accountId, B_ID);
  assert.equal(b.account?.phoneNumberId, "1002");
  assert.equal(b.stage, "live");

  const disconnected = await service.accountConnection(CLAIMS, C_ID);
  assert.equal(disconnected.account?.id, C_ID);
  assert.equal(disconnected.stage, "details");

  const profile = await service.profileForAccount(CLAIMS, B_ID);
  assert.equal(profile.live, true);
  assert.deepEqual(calls.profiles, [
    { version: "v27.0", phoneNumberId: "1002", token: "token-B" },
  ]);

  await service.profileFor(CLAIMS);
  assert.equal(calls.profiles[1].phoneNumberId, "1001");

  // The same legacy profile route scopes to a named number when asked.
  const byQuery = await service.profileFor(CLAIMS, B_ID);
  assert.equal(byQuery.live, true);
  assert.equal(calls.profiles[2]?.phoneNumberId, "1002");

  await assert.rejects(
    () => service.profileFor(CLAIMS, "not-a-uuid"),
    /does not exist/i,
  );
  assert.equal(calls.profiles.length, 3);

  const gone = await service.profileForAccount(CLAIMS, C_ID);
  assert.equal(gone.connected, false);
  assert.equal(gone.live, false);
  assert.match(String(gone.problem), /disconnected/i);
  assert.equal(gone.profile?.displayPhoneNumber, "+91 90000 00003");
});

test("QR routes use the selected number's token and refuse a foreign number", async () => {
  const rows = standardRows();
  const { service, calls } = harness(rows);

  const list = await service.qrCodes(CLAIMS, B_ID);
  assert.equal(list.connected, true);
  assert.deepEqual(calls.qrLists, [{ phoneNumberId: "1002", token: "token-B" }]);

  const created = await service.createQrCode(CLAIMS, { prefilledMessage: "Hello" }, B_ID);
  assert.equal(created.code.code, "qr-1");
  assert.deepEqual(calls.qrCreates, [
    { phoneNumberId: "1002", token: "token-B", message: "Hello" },
  ]);

  await service.removeQrCode(CLAIMS, "qr-1", B_ID);
  await service.qrCodes(CLAIMS);
  assert.deepEqual(calls.qrLists[1], { phoneNumberId: "1001", token: "token-A" });

  const graphCalls = calls.qrLists.length;
  await assert.rejects(() => service.qrCodes(CLAIMS, "not-a-uuid"), (error: unknown) => {
    assert.equal(statusOf(error), 404);
    return true;
  });
  assert.equal(calls.qrLists.length, graphCalls);
});

test("rotate and sync act on the named number only", async () => {
  const rows = standardRows();
  rows[1].onBizApp = true; // B has a pending sync to retry
  rows[2].status = "VERIFIED";
  rows[2].source = "EMBEDDED_SIGNUP";
  const { service, calls } = harness(rows);

  const rotated = await service.rotateVerifyTokenForAccount(CLAIMS, B_ID);
  assert.equal(rotated.rotated, true);
  assert.match(String(rotated.verifyToken), /^wa_/);
  assert.equal(calls.updates.length, 1);
  assert.deepEqual(calls.updates[0].where, { id: B_ID });
  assert.equal(rows[0].verifyTokenCipher, "sealed:verify-A");
  assert.notEqual(rows[1].verifyTokenCipher, "sealed:verify-B");
  assert.equal(rows[1].webhookVerifiedAt, null);

  const embedded = await service.rotateVerifyTokenForAccount(CLAIMS, C_ID);
  assert.deepEqual(embedded, { rotated: false, verifyToken: null });
  assert.equal(calls.updates.length, 1);

  rows[2].status = "DISCONNECTED";
  rows[2].webhookVerifiedAt = null;
  const synced = await service.syncAccount(CLAIMS, B_ID);
  assert.deepEqual(calls.coexistence.map((row) => row.id), [B_ID]);
  assert.equal(synced.sync.onBizApp, true);
  assert.equal(synced.sync.retryAllowed, true);

  await assert.rejects(() => service.syncAccount(CLAIMS, C_ID), (error: unknown) => {
    assert.equal(statusOf(error), 400);
    return true;
  });
  assert.equal(calls.coexistence.length, 1);
});

test("a new number over the workspace cap is refused, while refreshing a live one is not", async () => {
  const rows = standardRows().slice(0, 2);
  const { service, calls } = harness(rows, { limit: 2 });

  const input = {
    accessToken: "token-12345678901234567890",
    phoneNumberId: "9999",
    appSecret: "secret-1234567890abcdef",
    graphVersion: "v27.0",
    appId: "app-1",
    businessAccountId: "waba-1",
  } as ConnectWhatsAppDto;

  await assert.rejects(() => service.connect(CLAIMS, input), (error: unknown) => {
    assert.equal(statusOf(error), 400);
    const body = (error as BadRequestException).getResponse() as {
      code?: string;
      message?: string;
    };
    assert.equal(body.code, "NUMBER_LIMIT_REACHED");
    assert.match(String(body.message), /limit \(2\)/);
    return true;
  });
  assert.equal(calls.upserts.length, 0);

  const countsBefore = calls.counts.length;
  const refreshed = await service.connect(CLAIMS, { ...input, phoneNumberId: "1002" });
  assert.equal(refreshed.ok, true);
  assert.equal(calls.upserts.length, 1);
  assert.equal(calls.counts.length, countsBefore, "a live refresh must not re-check the cap");
});

test("a number owned by another workspace is still refused with NUMBER_TAKEN", async () => {
  const rows = standardRows();
  rows[1].workspaceId = OTHER_WS;
  const { service, calls } = harness(rows);

  const input = {
    accessToken: "token-12345678901234567890",
    phoneNumberId: "1002",
    appSecret: "secret-1234567890abcdef",
    graphVersion: "v27.0",
    appId: "app-1",
    businessAccountId: "waba-1",
  } as ConnectWhatsAppDto;

  await assert.rejects(() => service.connect(CLAIMS, input), (error: unknown) => {
    assert.ok(error instanceof ConflictException);
    assert.equal(statusOf(error), 409);
    const body = error.getResponse() as { code?: string };
    assert.equal(body.code, "NUMBER_TAKEN");
    return true;
  });
  assert.equal(calls.upserts.length, 0);
});
