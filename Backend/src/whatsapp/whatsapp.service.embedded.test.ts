import assert from "node:assert/strict";
import { test } from "node:test";

import {
  BadGatewayException,
  BadRequestException,
  ConflictException,
} from "@nestjs/common";
import type { ConfigService } from "@nestjs/config";

import type { AuthClaims } from "../auth/auth.types";
import type { SecretBox } from "../common/crypto/secret-box";
import type { PrismaService } from "../prisma/prisma.service";
import type { WorkspacesService } from "../workspaces/workspaces.service";
import type { CoexistenceStarter } from "./coexistence.starter";
import type { EmbeddedSignupDto } from "./dto/embedded-signup.dto";
import {
  MetaRequestError,
  type BusinessPhoneNumber,
  type MetaGraph,
  type PhoneNumberDetails,
} from "./meta-graph";
import { MetaRateLimitService } from "./meta-rate-limit";
import { WhatsAppService } from "./whatsapp.service";

/**
 * A coexistence finish reports the business account and nothing else, so the
 * number has to come from the account. These tests pin both halves: the single
 * number is used, several numbers produce a choice that is honoured on the
 * resubmission, and the already-exchanged token rides in sealed form rather
 * than replaying Meta's single-use signup code.
 */

const claims = { id: "user-1", email: "one@test.dev" } as AuthClaims;
const WABA = "102290129340398";

type Owned = string | BusinessPhoneNumber;

type StoredRow = Record<string, unknown> & {
  id: string;
  workspaceId: string;
  phoneNumberId: string;
  isDefault: boolean;
  createdAt: Date;
  status: string;
};

type Where = {
  workspaceId?: string;
  phoneNumberId?: string;
  id?: string;
  isDefault?: boolean;
  status?: string | { not?: string };
};

const salaried: BusinessPhoneNumber[] = [
  {
    id: "109800000000000",
    displayPhoneNumber: "+91 98000 00000",
    verifiedName: "Dosa",
  },
  {
    id: "109800000000001",
    displayPhoneNumber: "+91 98000 00001",
    verifiedName: "Dosa Branch",
  },
];

function asNumber(entry: Owned): BusinessPhoneNumber {
  return typeof entry === "string"
    ? {
        id: entry,
        displayPhoneNumber: "+91 98000 00000",
        verifiedName: "Dosa",
      }
    : entry;
}

function idOf(entry: Owned): string {
  return typeof entry === "string" ? entry : entry.id;
}

function baseRow(id: string, phoneNumberId: string, seq: number): StoredRow {
  return {
    id,
    workspaceId: "ws-1",
    phoneNumberId,
    label: null,
    isDefault: false,
    businessAccountId: WABA,
    graphVersion: "v23.0",
    appId: "app-1",
    displayPhoneNumber: null,
    verifiedName: null,
    qualityRating: null,
    businessName: null,
    status: "VERIFIED",
    source: "EMBEDDED_SIGNUP",
    onBizApp: false,
    tokenExpiresAt: null,
    lastVerifiedAt: null,
    lastCheckAt: null,
    failureReason: null,
    accessTokenCipher: null,
    verifyTokenCipher: null,
    appSecretCipher: null,
    webhookVerifiedAt: null,
    lastEventAt: null,
    eventCount: 0,
    disconnectedAt: null,
    stateSyncAt: null,
    stateSyncRequestId: null,
    historySyncAt: null,
    historySyncRequestId: null,
    historySyncDoneAt: null,
    historySyncError: null,
    createdAt: new Date(Date.UTC(2026, 0, 1, 0, 0, seq)),
  };
}

function matches(row: StoredRow, where: Where = {}): boolean {
  if (where.workspaceId !== undefined && row.workspaceId !== where.workspaceId) {
    return false;
  }
  if (
    where.phoneNumberId !== undefined &&
    row.phoneNumberId !== where.phoneNumberId
  ) {
    return false;
  }
  if (where.id !== undefined && row.id !== where.id) return false;
  if (where.isDefault !== undefined && row.isDefault !== where.isDefault) {
    return false;
  }
  if (where.status !== undefined) {
    if (typeof where.status === "string") {
      if (row.status !== where.status) return false;
    } else if (
      where.status.not !== undefined &&
      row.status === where.status.not
    ) {
      return false;
    }
  }
  return true;
}

function service(
  owned: Owned[],
  isOnBizApp = false,
  previous: Record<string, unknown> | null = null,
  overrides: {
    list?: () => Promise<Owned[]>;
    phone?: (id: string) => Promise<PhoneNumberDetails>;
    subscribe?: (input: { businessAccountId: string }) => Promise<void>;
    expiresAt?: number | (() => number);
    exchange?: () => Promise<string>;
    limits?: MetaRateLimitService;
    maxNumbers?: number;
    existing?: Record<string, unknown>[];
  } = {},
) {
  const written: Record<string, unknown>[] = [];
  const started: { onBizApp: boolean }[] = [];
  const calls = {
    list: 0,
    phone: [] as string[],
    exchange: 0,
    subscribed: [] as string[],
  };
  const store = new Map<string, StoredRow>();
  let seq = 0;

  if (previous) {
    const phoneNumberId =
      (previous.phoneNumberId as string | undefined) ??
      (owned.length > 0 ? idOf(owned[0]) : "109800000000000");
    store.set(phoneNumberId, {
      ...baseRow("acct-existing", phoneNumberId, 0),
      appId: "app-1",
      verifyTokenCipher: "sealed:old-token",
      status: "VERIFIED",
      ...previous,
    });
  }

  for (const [index, row] of (overrides.existing ?? []).entries()) {
    const phoneNumberId =
      (row.phoneNumberId as string | undefined) ??
      (owned.length > 0 ? idOf(owned[0]) : "109800000000000");
    store.set(phoneNumberId, {
      ...baseRow(`acct-existing-${phoneNumberId}`, phoneNumberId, index + 1),
      status: "VERIFIED",
      ...row,
    });
  }

  const prisma = {
    whatsAppAccount: {
      findUnique: async (args: { where: { phoneNumberId: string } }) =>
        store.get(args.where.phoneNumberId) ?? null,
      count: async (args: { where?: Where }) =>
        [...store.values()].filter((row) => matches(row, args?.where)).length,
      findFirst: async (args: {
        where?: Where;
        orderBy?: { createdAt?: "asc" | "desc" };
      }) => {
        const found = [...store.values()]
          .filter((row) => matches(row, args?.where))
          .sort((a, b) =>
            args?.orderBy?.createdAt === "desc"
              ? b.createdAt.getTime() - a.createdAt.getTime()
              : a.createdAt.getTime() - b.createdAt.getTime(),
          );
        return found[0] ?? null;
      },
      upsert: async (args: {
        where: { phoneNumberId: string };
        create: Record<string, unknown>;
        update: Record<string, unknown>;
      }) => {
        const existing = store.get(args.where.phoneNumberId);
        if (existing) {
          written.push(args.update);
          Object.assign(existing, args.update);
          return existing;
        }
        written.push(args.create);
        seq += 1;
        const created: StoredRow = {
          ...baseRow(`acct-${seq}`, args.where.phoneNumberId, seq),
          ...args.create,
        };
        store.set(args.where.phoneNumberId, created);
        return created;
      },
      update: async (args: {
        where: { id: string };
        data: Record<string, unknown>;
      }) => {
        const row = [...store.values()].find(
          (entry) => entry.id === args.where.id,
        );
        if (!row) throw new Error(`No stored row ${args.where.id}`);
        Object.assign(row, args.data);
        return row;
      },
    },
  } as unknown as PrismaService;

  const meta = {
    exchangeCode: async () => {
      calls.exchange += 1;
      return overrides.exchange ? overrides.exchange() : "token-1";
    },
    listBusinessPhoneNumbers: async () => {
      calls.list += 1;
      const list = overrides.list ? await overrides.list() : owned;
      return list.map(asNumber);
    },
    getPhoneNumber: async (_version: string, id: string) => {
      calls.phone.push(id);

      if (overrides.phone) return overrides.phone(id);

      return {
        id,
        display_phone_number: "+91 98000 00000",
        verified_name: "Dosa",
        is_on_biz_app: isOnBizApp,
      };
    },
    getBusinessAccount: async () => ({ id: WABA, name: "Dosa" }),
    ensureSubscribed: async (input: { businessAccountId: string }) => {
      calls.subscribed.push(input.businessAccountId);
      if (overrides.subscribe) await overrides.subscribe(input);
    },
    debugToken: async () => {
      const expiresAt = overrides.expiresAt;
      return {
        isValid: true,
        expiresAt:
          typeof expiresAt === "function"
            ? expiresAt()
            : (expiresAt ?? 1_800_000_000),
      };
    },
  } as unknown as MetaGraph;

  const env: Record<string, string> = {
    META_APP_ID: "app-1",
    META_APP_SECRET: "secret-1",
    META_ES_CONFIG_ID: "cfg-1",
  };
  if (overrides.maxNumbers !== undefined) {
    env.WHATSAPP_MAX_NUMBERS_PER_WORKSPACE = String(overrides.maxNumbers);
  }
  const config = {
    get: (key: string) => env[key],
  } as unknown as ConfigService;

  const box = {
    seal: (value: string) => `sealed:${value}`,
    open: (value: string) => {
      if (!value.startsWith("sealed:")) throw new Error("cannot open");
      return value.slice("sealed:".length);
    },
    hint: (value: string) => `••${value.slice(-4)}`,
  } as unknown as SecretBox;

  const workspaces = {
    primaryFor: async () => ({ userId: "user-1", workspaceId: "ws-1" }),
  } as unknown as WorkspacesService;

  return {
    service: new WhatsAppService(
      prisma,
      workspaces,
      meta,
      box,
      config,
      {
        begin: async (row: { onBizApp: boolean }) => {
          started.push(row);
        },
      } as unknown as CoexistenceStarter,
      overrides.limits,
    ),
    written,
    started,
    calls,
    rows: () => [...store.values()],
  };
}

const wabaOnly = {
  code: "0123456789abcdef",
  wabaId: WABA,
} as EmbeddedSignupDto;

const fromDialog = {
  code: "0123456789abcdef",
  wabaId: WABA,
  phoneNumberId: "109800000000000",
} as EmbeddedSignupDto;

function throttledByMeta(): MetaRequestError {
  return new MetaRequestError(400, {
    message:
      "(#80008) There have been too many calls to this WhatsApp Business account. Wait a bit and try again.",
    type: "OAuthException",
    code: 80008,
  });
}

function isRateLimitReply(error: unknown): boolean {
  assert.ok(error instanceof BadGatewayException);
  const body = error.getResponse() as { code?: string; message?: string };
  assert.equal(body.code, "META_RATE_LIMIT");
  assert.match(String(body.message), /30 minutes/);
  return true;
}

async function conflictToken(run: () => Promise<unknown>): Promise<string> {
  let caught: unknown;
  try {
    await run();
  } catch (error) {
    caught = error;
  }

  assert.ok(caught instanceof ConflictException);
  const body = caught.getResponse() as {
    code?: string;
    selectionToken?: string;
  };
  assert.equal(body.code, "NUMBER_CHOICE_REQUIRED");
  assert.equal(typeof body.selectionToken, "string");

  return body.selectionToken as string;
}

function selectionPayload(overrides: Record<string, unknown> = {}): string {
  return `sealed:${JSON.stringify({
    v: 1,
    workspaceId: "ws-1",
    wabaId: WABA,
    version: "v23.0",
    token: "token-1",
    numbers: ["109800000000000", "109800000000001"],
    exp: Date.now() + 60_000,
    ...overrides,
  })}`;
}

function isSelectionExpired(error: unknown): boolean {
  assert.ok(error instanceof BadRequestException);
  const body = error.getResponse() as { code?: string; message?: string };
  assert.equal(body.code, "SELECTION_EXPIRED");
  assert.match(String(body.message), /expired/);
  return true;
}

test("a finish that names only the account connects its one number", async () => {
  const { service: whatsapp, written } = service(["109800000000000"]);

  const result = await whatsapp.connectEmbedded(claims, wabaOnly);

  assert.equal(written[0].phoneNumberId, "109800000000000");
  assert.equal(written[0].businessAccountId, WABA);
  assert.match(result.summary, /Connected/);
});

test("a new number is written with the channel identity row it hangs off", async () => {
  const { service: whatsapp, written } = service(["109800000000000"]);

  await whatsapp.connectEmbedded(claims, wabaOnly);

  // `whatsapp_accounts.id` references `channel_accounts.id`; a create without
  // the parent row is refused by Postgres before the connection is stored.
  assert.deepEqual(written[0].channel, {
    create: {
      workspaceId: "ws-1",
      userId: "user-1",
      channel: "WHATSAPP",
      externalId: "109800000000000",
    },
  });
  assert.deepEqual(written[0].user, { connect: { id: "user-1" } });
  assert.deepEqual(written[0].workspace, { connect: { id: "ws-1" } });
});

test("a number that stays in the business app is reported as shared", async () => {
  const { service: whatsapp } = service(["109800000000000"], true);

  const result = await whatsapp.connectEmbedded(claims, wabaOnly);

  assert.match(result.summary, /WhatsApp Business app/);
});

test("a number that stays in the business app has the sync asked for", async () => {
  const { service: whatsapp, written, started } = service(
    ["109800000000000"],
    true,
  );

  await whatsapp.connectEmbedded(claims, wabaOnly);

  assert.equal(written[0].onBizApp, true);
  assert.equal(started.length, 1);
  assert.equal(started[0].onBizApp, true);
});

test("a plain cloud number is never asked for business-app data", async () => {
  const { service: whatsapp, started } = service(["109800000000000"], false);

  await whatsapp.connectEmbedded(claims, wabaOnly);

  // `begin` is still called: it is the one place that decides, so the rule
  // cannot drift between the caller and the starter.
  assert.equal(started.length, 1);
  assert.equal(started[0].onBizApp, false);
});

test("an account with several numbers returns the choice, not a guess", async () => {
  const { service: whatsapp, written, rows } = service(salaried);

  let caught: unknown;
  try {
    await whatsapp.connectEmbedded(claims, wabaOnly);
  } catch (error) {
    caught = error;
  }

  assert.ok(caught instanceof ConflictException);
  const body = caught.getResponse() as {
    code?: string;
    message?: string;
    numbers?: BusinessPhoneNumber[];
    selectionToken?: string;
  };
  assert.equal(body.code, "NUMBER_CHOICE_REQUIRED");
  assert.match(String(body.message), /several numbers/);
  assert.deepEqual(
    body.numbers,
    salaried.map((number) => ({
      phoneNumberId: number.id,
      displayPhoneNumber: number.displayPhoneNumber,
      verifiedName: number.verifiedName,
    })),
  );
  assert.equal(typeof body.selectionToken, "string");
  assert.ok((body.selectionToken ?? "").length > 0);

  // Nothing is stored until the owner picks one.
  assert.equal(written.length, 0);
  assert.equal(rows().length, 0);
});

test("choosing a number from the list connects only that number", async () => {
  const { service: whatsapp, written, rows, calls, started } = service(salaried);

  const token = await conflictToken(() =>
    whatsapp.connectEmbedded(claims, wabaOnly),
  );

  const result = await whatsapp.connectEmbedded(claims, {
    selectionToken: token,
    phoneNumberId: "109800000000001",
  } as EmbeddedSignupDto);

  // Meta's signup code and the listing were both spent on the first request;
  // the resubmission carries the sealed state instead of replaying them.
  assert.equal(calls.exchange, 1);
  assert.equal(calls.list, 1);
  assert.deepEqual(calls.phone, ["109800000000001"]);

  assert.equal(written.length, 1);
  assert.equal(written[0].phoneNumberId, "109800000000001");
  assert.equal(rows().length, 1);
  assert.equal(rows()[0].phoneNumberId, "109800000000001");

  assert.equal(result.account.phoneNumberId, "109800000000001");
  assert.equal(result.account.id, rows()[0].id);
  assert.equal(result.account.accountId, rows()[0].id);
  assert.equal(result.account.isDefault, true);
  assert.equal(result.account.label, null);
  assert.equal(started.length, 1);
});

test("a chosen number outside the sealed list is refused", async () => {
  const { service: whatsapp, written, rows } = service(salaried);
  const token = await conflictToken(() =>
    whatsapp.connectEmbedded(claims, wabaOnly),
  );

  await assert.rejects(
    () =>
      whatsapp.connectEmbedded(claims, {
        selectionToken: token,
        phoneNumberId: "109800000000099",
      } as EmbeddedSignupDto),
    (error: unknown) =>
      error instanceof BadRequestException && /not part of/.test(error.message),
  );

  assert.equal(written.length, 0);
  assert.equal(rows().length, 0);
});

test("a selection without a number is refused", async () => {
  const { service: whatsapp, written } = service(salaried);
  const token = await conflictToken(() =>
    whatsapp.connectEmbedded(claims, wabaOnly),
  );

  await assert.rejects(
    () =>
      whatsapp.connectEmbedded(claims, {
        selectionToken: token,
      } as EmbeddedSignupDto),
    (error: unknown) =>
      error instanceof BadRequestException &&
      /Choose which WhatsApp number/.test(error.message),
  );

  assert.equal(written.length, 0);
});

test("a tampered, foreign or expired selection token is refused", async () => {
  const rejected: Array<[string, string]> = [
    ["tampered", "sealed:not-json"],
    ["unsigned", "not-a-token"],
    ["foreign workspace", selectionPayload({ workspaceId: "ws-2" })],
    ["expired", selectionPayload({ exp: Date.now() - 1 })],
  ];

  for (const [label, token] of rejected) {
    const { service: whatsapp, written, rows, calls } = service(salaried);

    await assert.rejects(
      () =>
        whatsapp.connectEmbedded(claims, {
          selectionToken: token,
          phoneNumberId: "109800000000000",
        } as EmbeddedSignupDto),
      isSelectionExpired,
      label,
    );

    assert.equal(written.length, 0, label);
    assert.equal(rows().length, 0, label);
    // Refused before any Graph call, so nothing is spent or leaked.
    assert.equal(calls.exchange, 0, label);
    assert.equal(calls.list, 0, label);
    assert.deepEqual(calls.phone, [], label);
  }
});

test("an account with no number is told so in a sentence", async () => {
  const { service: whatsapp, written } = service([]);

  await assert.rejects(
    () => whatsapp.connectEmbedded(claims, wabaOnly),
    (error: unknown) =>
      error instanceof BadRequestException &&
      /no phone number in it/.test(error.message),
  );

  assert.equal(written.length, 0);
});

test("a second number creates a second row and leaves the first alone", async () => {
  const { service: whatsapp, written, rows } = service([]);

  const first = await whatsapp.connectEmbedded(claims, {
    code: "code-one",
    wabaId: WABA,
    phoneNumberId: "109800000000000",
  } as EmbeddedSignupDto);
  const second = await whatsapp.connectEmbedded(claims, {
    code: "code-two",
    wabaId: WABA,
    phoneNumberId: "109800000000001",
  } as EmbeddedSignupDto);

  assert.equal(rows().length, 2);
  const firstRow = rows().find((row) => row.phoneNumberId === "109800000000000");
  const secondRow = rows().find(
    (row) => row.phoneNumberId === "109800000000001",
  );
  assert.ok(firstRow && secondRow);

  // The first live number keeps the default; the second never steals it.
  assert.equal(firstRow.isDefault, true);
  assert.equal(first.account.isDefault, true);
  assert.equal(secondRow.isDefault, false);
  assert.equal(second.account.isDefault, false);
  assert.notEqual(firstRow.id, secondRow.id);
  assert.equal(second.account.id, secondRow.id);

  // Only the new number is created; the first row is not rewritten, and the
  // second gets its own channel identity row underneath.
  assert.equal(written.length, 2);
  assert.equal(written[1].phoneNumberId, "109800000000001");
  assert.equal(written[1].isDefault, false);
  assert.ok(written[1].channel);
});

test("reconnecting the same number updates its row without duplicating it", async () => {
  const { service: whatsapp, written, rows } = service(
    ["109800000000000"],
    false,
    { label: "Sales", isDefault: true, phoneNumberId: "109800000000000" },
  );

  const result = await whatsapp.connectEmbedded(claims, wabaOnly);

  assert.equal(rows().length, 1);
  assert.equal(written.length, 1);

  // The update carries credentials and status only: the customer's label and
  // default choice survive a reconnect, and no second row or channel appears.
  assert.equal("label" in written[0], false);
  assert.equal("isDefault" in written[0], false);
  assert.equal("channel" in written[0], false);

  const row = rows()[0];
  assert.equal(row.id, "acct-existing");
  assert.equal(row.label, "Sales");
  assert.equal(row.isDefault, true);
  assert.equal(result.account.id, "acct-existing");
  assert.equal(result.account.label, "Sales");
  assert.equal(result.account.isDefault, true);
});

test("a number held by another workspace is refused as NUMBER_TAKEN", async () => {
  const { service: whatsapp, written, rows } = service([], false, {
    phoneNumberId: "109800000000000",
    workspaceId: "ws-2",
    label: "Other tenant",
  });

  let caught: unknown;
  try {
    await whatsapp.connectEmbedded(claims, fromDialog);
  } catch (error) {
    caught = error;
  }

  assert.ok(caught instanceof ConflictException);
  const body = caught.getResponse() as { code?: string; message?: string };
  assert.equal(body.code, "NUMBER_TAKEN");
  assert.match(String(body.message), /already connected to another workspace/);

  assert.equal(written.length, 0);
  assert.equal(rows().length, 1);
  assert.equal(rows()[0].workspaceId, "ws-2");
  assert.equal(rows()[0].label, "Other tenant");
});

test("subscription and token expiry are stored on each account", async () => {
  let expiry = 1_800_000_000;
  const { service: whatsapp, rows, calls } = service([], false, null, {
    expiresAt: () => {
      const value = expiry;
      expiry += 100_000;
      return value;
    },
  });

  const first = await whatsapp.connectEmbedded(claims, {
    code: "code-one",
    wabaId: "102290129340398",
    phoneNumberId: "109800000000000",
  } as EmbeddedSignupDto);
  const second = await whatsapp.connectEmbedded(claims, {
    code: "code-two",
    wabaId: "102290129340399",
    phoneNumberId: "109800000000001",
  } as EmbeddedSignupDto);

  // Each WABA is subscribed for this app on its own signup.
  assert.deepEqual(calls.subscribed, [
    "102290129340398",
    "102290129340399",
  ]);

  const firstRow = rows().find((row) => row.phoneNumberId === "109800000000000");
  const secondRow = rows().find(
    (row) => row.phoneNumberId === "109800000000001",
  );
  assert.ok(firstRow && secondRow);

  assert.equal(firstRow.businessAccountId, "102290129340398");
  assert.equal(secondRow.businessAccountId, "102290129340399");

  const firstExpiry = new Date(1_800_000_000 * 1000);
  const secondExpiry = new Date(1_800_100_000 * 1000);
  assert.equal((firstRow.tokenExpiresAt as Date).getTime(), firstExpiry.getTime());
  assert.equal(
    (secondRow.tokenExpiresAt as Date).getTime(),
    secondExpiry.getTime(),
  );
  assert.equal(first.account.tokenExpiresAt, firstExpiry.toISOString());
  assert.equal(second.account.tokenExpiresAt, secondExpiry.toISOString());
});

test("a cooling WABA does not block connecting a different WABA", async () => {
  const limits = new MetaRateLimitService();
  limits.recordError("102290129340398", throttledByMeta());

  const { service: whatsapp, written, calls } = service([], false, null, {
    limits,
  });

  await assert.rejects(
    () =>
      whatsapp.connectEmbedded(claims, {
        code: "code-blocked",
        wabaId: "102290129340398",
        phoneNumberId: "109800000000000",
      } as EmbeddedSignupDto),
    (error: unknown) => {
      assert.ok(error instanceof BadGatewayException);
      const body = error.getResponse() as { code?: string; message?: string };
      assert.equal(body.code, "META_RATE_LIMIT");
      assert.match(String(body.message), /about 30 minutes/);
      return true;
    },
  );
  // Refused before the single-use code is traded.
  assert.equal(calls.exchange, 0);

  const result = await whatsapp.connectEmbedded(claims, {
    code: "code-open",
    wabaId: "102290129340399",
    phoneNumberId: "109800000000001",
  } as EmbeddedSignupDto);

  assert.equal(calls.exchange, 1);
  assert.equal(written.length, 1);
  assert.equal(result.account.phoneNumberId, "109800000000001");
});

test("a cooling phone number does not block its WABA or another number", async () => {
  const limits = new MetaRateLimitService();
  limits.recordError("109800000000000", throttledByMeta());

  const { service: whatsapp, written, calls } = service([], false, null, {
    limits,
  });

  await assert.rejects(
    () => whatsapp.connectEmbedded(claims, fromDialog),
    (error: unknown) => {
      assert.ok(error instanceof BadGatewayException);
      const body = error.getResponse() as { code?: string };
      assert.equal(body.code, "META_RATE_LIMIT");
      return true;
    },
  );
  assert.equal(calls.exchange, 0);

  // Same WABA, a different number: the WABA node is not cooling, so the
  // connection proceeds.
  const result = await whatsapp.connectEmbedded(claims, {
    code: "code-two",
    wabaId: WABA,
    phoneNumberId: "109800000000001",
  } as EmbeddedSignupDto);

  assert.equal(calls.exchange, 1);
  assert.equal(written.length, 1);
  assert.equal(result.account.phoneNumberId, "109800000000001");
});

test("reconnecting a disconnected number clears the mark and re-asks the sync", async () => {
  const { service: whatsapp, written } = service(["109800000000000"], true, {
    status: "DISCONNECTED",
    verifyTokenCipher: null,
  });

  await whatsapp.connectEmbedded(claims, wabaOnly);

  // The mark disconnect left must go, or the screen keeps calling a live number
  // disconnected.
  assert.equal(written[0].disconnectedAt, null);

  // Meta re-grants both kinds on a new onboarding, so the stale stamps have to
  // go too: their presence is what says "already asked for".
  assert.equal(written[0].stateSyncAt, null);
  assert.equal(written[0].historySyncAt, null);
  assert.equal(written[0].historySyncDoneAt, null);
});

test("rotating a live number's token leaves its sync stamps alone", async () => {
  const { service: whatsapp, written } = service(["109800000000000"], true);

  await whatsapp.connectEmbedded(claims, wabaOnly);

  // This row was never disconnected, so the sync it already asked for is not
  // asked for again — a second request is not legal.
  assert.equal(written[0].disconnectedAt, null);
  assert.equal("historySyncAt" in written[0], false);
  assert.equal("stateSyncAt" in written[0], false);
});

test("a dialog that names the number never lists the account's numbers", async () => {
  const { service: whatsapp, written, calls } = service(["109800000000000"]);

  const result = await whatsapp.connectEmbedded(claims, fromDialog);

  // #80008 throttles the WABA-level listing, so the one-click path must not
  // depend on it when the dialog already returned the number.
  assert.equal(calls.list, 0);
  assert.deepEqual(calls.phone, ["109800000000000"]);
  assert.equal(written[0].phoneNumberId, "109800000000000");
  assert.match(result.summary, /Connected/);
});

test("a number Meta will not describe is refused before anything is written", async () => {
  const { service: whatsapp, written } = service(
    ["109800000000000"],
    false,
    null,
    {
      phone: async () => {
        throw new MetaRequestError(400, {
          message: "(#100) Unsupported get request.",
          code: 100,
        });
      },
    },
  );

  await assert.rejects(
    () => whatsapp.connectEmbedded(claims, fromDialog),
    BadGatewayException,
  );

  assert.equal(written.length, 0);
});

test("a throttled listing tells the customer to wait, not retry", async () => {
  const { service: whatsapp, written } = service([], false, null, {
    list: async () => {
      throw throttledByMeta();
    },
  });

  await assert.rejects(
    () => whatsapp.connectEmbedded(claims, wabaOnly),
    isRateLimitReply,
  );

  assert.equal(written.length, 0);
});

test("a throttled number read is reported as a rate limit too", async () => {
  const { service: whatsapp, written } = service(
    ["109800000000000"],
    false,
    null,
    {
      phone: async () => {
        throw throttledByMeta();
      },
    },
  );

  await assert.rejects(
    () => whatsapp.connectEmbedded(claims, fromDialog),
    isRateLimitReply,
  );

  assert.equal(written.length, 0);
});

test("a throttled subscription is reported as a rate limit too", async () => {
  const { service: whatsapp, written } = service(
    ["109800000000000"],
    false,
    null,
    {
      subscribe: async () => {
        throw throttledByMeta();
      },
    },
  );

  await assert.rejects(
    () => whatsapp.connectEmbedded(claims, fromDialog),
    isRateLimitReply,
  );

  assert.equal(written.length, 0);
});

test("an embedded signup over the workspace cap is refused, while refreshing a live number is not", async () => {
  const cap = {
    maxNumbers: 2,
    existing: [
      { phoneNumberId: "109800000000001", status: "VERIFIED", isDefault: true },
      { phoneNumberId: "109800000000002", status: "VERIFIED", isDefault: false },
    ],
  };

  const blocked = service(["109800000000000"], false, null, cap);
  await assert.rejects(
    () => blocked.service.connectEmbedded(claims, fromDialog),
    (error: unknown) => {
      assert.ok(error instanceof BadRequestException);
      const body = error.getResponse() as { code?: string; message?: string };
      assert.equal(body.code, "NUMBER_LIMIT_REACHED");
      assert.match(String(body.message), /limit \(2\)/);
      return true;
    },
  );
  assert.equal(blocked.written.length, 0);

  const refresh = service(["109800000000001"], false, null, cap);
  const result = await refresh.service.connectEmbedded(claims, {
    ...fromDialog,
    phoneNumberId: "109800000000001",
  });
  assert.equal(result.account.phoneNumberId, "109800000000001");
  assert.equal(refresh.written.length, 1);
});
