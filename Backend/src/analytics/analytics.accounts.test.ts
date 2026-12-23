import assert from "node:assert/strict";
import { test } from "node:test";

import { BadRequestException, NotFoundException } from "@nestjs/common";
import type { ConfigService } from "@nestjs/config";
import { SyncTrigger } from "@prisma/client";

import type { AuthClaims } from "../auth/auth.types";
import type { SecretBox } from "../common/crypto/secret-box";
import type { PrismaService } from "../prisma/prisma.service";
import type { WorkspacesService } from "../workspaces/workspaces.service";
import type { MetaGraph } from "../whatsapp/meta-graph";
import { MetaRateLimitService } from "../whatsapp/meta-rate-limit";
import { AnalyticsReportService } from "./analytics.report";
import { AnalyticsService } from "./analytics.service";
import { AnalyticsSyncService } from "./analytics.sync";

const WS = "ws-1";
const CLAIMS = { id: "user-1", email: "one@test.dev" } as AuthClaims;
const A_ID = "11111111-1111-4111-8111-111111111111";
const B_ID = "22222222-2222-4222-8222-222222222222";
const C_ID = "33333333-3333-4333-8333-333333333333";
const OTHER_ID = "44444444-4444-4444-8444-444444444444";

interface AccountRow {
  id: string;
  workspaceId: string;
  isDefault: boolean;
  status: string;
  graphVersion: string;
  businessAccountId: string;
  accessTokenCipher: string | null;
  currency: string | null;
  insightsEnabledAt: Date | null;
  createdAt: Date;
}

const A: AccountRow = {
  id: A_ID,
  workspaceId: WS,
  isDefault: true,
  status: "VERIFIED",
  graphVersion: "v23.0",
  businessAccountId: "waba-a",
  accessTokenCipher: "sealed:token-a",
  currency: "INR",
  insightsEnabledAt: null,
  createdAt: new Date("2026-01-01T00:00:00.000Z"),
};

const B: AccountRow = {
  id: B_ID,
  workspaceId: WS,
  isDefault: false,
  status: "VERIFIED",
  graphVersion: "v23.0",
  businessAccountId: "waba-b",
  accessTokenCipher: "sealed:token-b",
  currency: "USD",
  insightsEnabledAt: new Date("2026-02-01T00:00:00.000Z"),
  createdAt: new Date("2026-01-02T00:00:00.000Z"),
};

const C: AccountRow = {
  id: C_ID,
  workspaceId: WS,
  isDefault: false,
  status: "DISCONNECTED",
  graphVersion: "v23.0",
  businessAccountId: "waba-c",
  accessTokenCipher: null,
  currency: null,
  insightsEnabledAt: null,
  createdAt: new Date("2026-01-03T00:00:00.000Z"),
};

const OTHER: AccountRow = {
  id: OTHER_ID,
  workspaceId: "ws-other",
  isDefault: true,
  status: "VERIFIED",
  graphVersion: "v23.0",
  businessAccountId: "waba-other",
  accessTokenCipher: "sealed:token-other",
  currency: "EUR",
  insightsEnabledAt: null,
  createdAt: new Date("2026-01-04T00:00:00.000Z"),
};

const ALL_ACCOUNTS = [A, B, C, OTHER];

interface RecordedCall {
  model: string;
  op: string;
  args: unknown;
}

function fakePrisma(options: {
  accounts?: AccountRow[];
  templateRows?: {
    date: Date;
    sentCount: number;
    deliveredCount: number;
    lastSyncedAt: Date | null;
  }[];
  pricingRows?: {
    pricingCategory: string;
    volume: number;
    cost: unknown;
    lastSyncedAt: Date | null;
  }[];
  syncRunCreateError?: (call: number) => Error | null;
} = {}) {
  const accounts = options.accounts ?? ALL_ACCOUNTS;
  const calls: RecordedCall[] = [];
  let runCreates = 0;
  let runCounter = 0;

  const record = (model: string, op: string, args: unknown) => {
    calls.push({ model, op, args });
  };

  function matchingAccounts(where: Record<string, unknown>): AccountRow[] {
    let rows = [...accounts];

    if (typeof where.workspaceId === "string") {
      rows = rows.filter((row) => row.workspaceId === where.workspaceId);
    }
    if (typeof where.id === "string") {
      rows = rows.filter((row) => row.id === where.id);
    }
    if (typeof where.businessAccountId === "string") {
      rows = rows.filter(
        (row) => row.businessAccountId === where.businessAccountId,
      );
    }

    const status = where.status as { not?: string } | string | undefined;
    if (status && typeof status === "object" && status.not) {
      rows = rows.filter((row) => row.status !== status.not);
    }
    if (where.insightsEnabledAt && typeof where.insightsEnabledAt === "object") {
      rows = rows.filter((row) => row.insightsEnabledAt !== null);
    }

    rows.sort(
      (left, right) =>
        Number(right.isDefault) - Number(left.isDefault) ||
        left.createdAt.getTime() - right.createdAt.getTime(),
    );

    return rows;
  }

  function project(row: AccountRow | null, select?: Record<string, boolean>) {
    if (!row) return null;
    if (!select) return { ...row };

    const out: Record<string, unknown> = {};
    for (const key of Object.keys(select)) {
      if (select[key]) out[key] = (row as unknown as Record<string, unknown>)[key];
    }
    return out;
  }

  const prisma = {
    whatsAppAccount: {
      findFirst: async (args: {
        where?: Record<string, unknown>;
        select?: Record<string, boolean>;
      }) => {
        record("whatsAppAccount", "findFirst", args);
        const row = matchingAccounts(args.where ?? {})[0] ?? null;
        return project(row, args.select);
      },
      findMany: async (args: {
        where?: Record<string, unknown>;
        select?: Record<string, boolean>;
      }) => {
        record("whatsAppAccount", "findMany", args);
        return matchingAccounts(args.where ?? {}).map((row) =>
          project(row, args.select),
        );
      },
      update: async (args: unknown) => {
        record("whatsAppAccount", "update", args);
        return {};
      },
    },
    templateDailyStat: {
      findMany: async (args: unknown) => {
        record("templateDailyStat", "findMany", args);
        return options.templateRows ?? [];
      },
      groupBy: async (args: unknown) => {
        record("templateDailyStat", "groupBy", args);
        return [];
      },
      aggregate: async (args: unknown) => {
        record("templateDailyStat", "aggregate", args);
        return { _min: { date: null }, _max: { date: null } };
      },
      upsert: async (args: unknown) => {
        record("templateDailyStat", "upsert", args);
        return {};
      },
      deleteMany: async (args: unknown) => {
        record("templateDailyStat", "deleteMany", args);
        return { count: 0 };
      },
      count: async (args: unknown) => {
        record("templateDailyStat", "count", args);
        return 0;
      },
    },
    pricingDailyStat: {
      findMany: async (args: unknown) => {
        record("pricingDailyStat", "findMany", args);
        return options.pricingRows ?? [];
      },
      groupBy: async (args: unknown) => {
        record("pricingDailyStat", "groupBy", args);
        return [];
      },
      aggregate: async (args: unknown) => {
        record("pricingDailyStat", "aggregate", args);
        return { _sum: { volume: null, cost: null } };
      },
      upsert: async (args: unknown) => {
        record("pricingDailyStat", "upsert", args);
        return {};
      },
      deleteMany: async (args: unknown) => {
        record("pricingDailyStat", "deleteMany", args);
        return { count: 0 };
      },
      count: async (args: unknown) => {
        record("pricingDailyStat", "count", args);
        return 0;
      },
    },
    messageTemplate: {
      findMany: async (args: unknown) => {
        record("messageTemplate", "findMany", args);
        return [];
      },
    },
    analyticsSyncRun: {
      create: async (args: { data: { workspaceId: string; trigger: string; startedAt?: Date } }) => {
        record("analyticsSyncRun", "create", args);
        runCreates += 1;
        const error = options.syncRunCreateError?.(runCreates) ?? null;
        if (error) throw error;
        runCounter += 1;
        return {
          id: `run-${runCounter}`,
          workspaceId: args.data.workspaceId,
          trigger: args.data.trigger,
          status: "RUNNING",
          startedAt: args.data.startedAt ?? new Date(),
          finishedAt: null,
          windowDays: 90,
          templatesRead: 0,
          templateRows: 0,
          pricingRows: 0,
          prunedRows: 0,
          error: null,
        };
      },
      update: async (args: unknown) => {
        record("analyticsSyncRun", "update", args);
        return {};
      },
      updateMany: async (args: unknown) => {
        record("analyticsSyncRun", "updateMany", args);
        return { count: 0 };
      },
      findMany: async (args: unknown) => {
        record("analyticsSyncRun", "findMany", args);
        return [];
      },
    },
    analyticsSyncState: {
      findUnique: async (args: unknown) => {
        record("analyticsSyncState", "findUnique", args);
        return null;
      },
      upsert: async (args: unknown) => {
        record("analyticsSyncState", "upsert", args);
        return {};
      },
    },
  } as unknown as PrismaService;

  return { prisma, calls };
}

function metaFake() {
  const state = {
    calls: [] as { method: string; waba: string; token: string }[],
    gate: null as Promise<void> | null,
  };

  const meta = {
    getWabaAnalytics: async (
      _version: string,
      waba: string,
      token: string,
      query: { granularity: string; productTypes?: number[] },
    ) => {
      state.calls.push({
        method: `waba:${query.granularity}${query.productTypes ? ":in" : ""}`,
        waba,
        token,
      });
      if (state.gate && token === "token-b") await state.gate;
      const start = Math.floor(Date.now() / 1000) - 3600;
      const sent = query.productTypes ? 2 : 10;
      return {
        currency: "INR",
        points: [{ start, end: start + 1800, sent, delivered: sent - 1 }],
      };
    },
    getPricingAnalytics: async (
      _version: string,
      waba: string,
      token: string,
    ) => {
      state.calls.push({ method: "pricing", waba, token });
      if (state.gate && token === "token-b") await state.gate;
      return {
        currency: "INR",
        points: [
          {
            category: "MARKETING",
            phoneNumber: null,
            country: null,
            pricingType: null,
            tier: null,
            start: 1,
            volume: 4,
            cost: 2,
          },
        ],
      };
    },
    getWabaCurrency: async (_version: string, waba: string, token: string) => {
      state.calls.push({ method: "currency", waba, token });
      if (state.gate && token === "token-b") await state.gate;
      return "INR";
    },
    getTemplateAnalytics: async (input: {
      businessAccountId: string;
      token: string;
    }) => {
      state.calls.push({
        method: "templates",
        waba: input.businessAccountId,
        token: input.token,
      });
      return { points: [] };
    },
  } as unknown as MetaGraph;

  return { meta, state };
}

function limitsOf(): MetaRateLimitService {
  const config = {
    get: () => undefined,
  } as unknown as ConfigService;

  return new MetaRateLimitService(config);
}

const box = {
  open: (value: string) => value.replace("sealed:", ""),
} as unknown as SecretBox;

const workspaces = {
  primaryFor: async () => ({ workspaceId: WS }),
} as unknown as WorkspacesService;

function overviewService(options: Parameters<typeof fakePrisma>[0] = {}) {
  const { prisma, calls } = fakePrisma(options);
  const { meta, state } = metaFake();
  const limits = limitsOf();
  const svc = new AnalyticsService(prisma, box, meta, workspaces, limits);

  return { svc, state, limits, calls };
}

function syncService(
  options: Parameters<typeof fakePrisma>[0] & { limits?: MetaRateLimitService } = {},
) {
  const { prisma, calls } = fakePrisma(options);
  const { meta, state } = metaFake();
  const limits = options.limits ?? limitsOf();
  const svc = new AnalyticsSyncService(prisma, box, meta, workspaces, limits);

  return { svc, state, calls, limits };
}

test("overview uses the named number's WABA and token and caches it apart from the default", async () => {
  const { svc, state } = overviewService();

  const named = await svc.overview(CLAIMS, false, B_ID);
  assert.equal(state.calls.length, 6);
  assert.ok(state.calls.every((call) => call.waba === "waba-b" && call.token === "token-b"));
  assert.equal(named.connected, true);
  assert.equal(named.totals?.sent, 10);

  const fallback = await svc.overview(CLAIMS, false);
  assert.equal(state.calls.length, 12);
  assert.equal(fallback.totals?.sent, 10);

  // Both cache lines stay separate: asking again for the named number does
  // not spend Meta quota and cannot return the default's cached payload.
  await svc.overview(CLAIMS, false, B_ID);
  await svc.overview(CLAIMS, false);
  assert.equal(state.calls.length, 12);
});

test("overview rejects foreign, malformed and disconnected account ids without calling Meta", async () => {
  const { svc, state } = overviewService();

  await assert.rejects(
    () => svc.overview(CLAIMS, false, OTHER_ID),
    (error: unknown) => error instanceof NotFoundException,
  );
  await assert.rejects(
    () => svc.overview(CLAIMS, false, "not-a-uuid"),
    (error: unknown) => error instanceof NotFoundException,
  );
  await assert.rejects(
    () => svc.overview(CLAIMS, false, C_ID),
    (error: unknown) => error instanceof BadRequestException,
  );
  assert.equal(state.calls.length, 0);
});

test("stored overview fallback filters by the selected number's WABA", async () => {
  const synced = new Date("2026-12-02T03:00:00.000Z");
  const { svc, limits, calls } = overviewService({
    templateRows: [
      {
        date: new Date("2026-12-01T00:00:00.000Z"),
        sentCount: 5,
        deliveredCount: 4,
        lastSyncedAt: synced,
      },
    ],
  });

  limits.recordError("waba-b", {
    status: 400,
    code: 80008,
    message: "(#80008) too many calls",
  });

  const result = await svc.overview(CLAIMS, false, B_ID);
  assert.equal(result.connected, true);
  assert.equal(result.stale, true);
  assert.equal(result.daily?.[0].sent, 5);

  const templateRead = calls.find(
    (call) => call.model === "templateDailyStat" && call.op === "findMany",
  );
  const pricingRead = calls.find(
    (call) => call.model === "pricingDailyStat" && call.op === "findMany",
  );
  assert.equal(
    (templateRead?.args as { where?: { wabaId?: string } }).where?.wabaId,
    "waba-b",
  );
  assert.equal(
    (pricingRead?.args as { where?: { wabaId?: string } }).where?.wabaId,
    "waba-b",
  );
});

test("report scopes stored rows to the named number's WABA and rejects foreign ids", async () => {
  const { prisma, calls } = fakePrisma();
  const report = new AnalyticsReportService(prisma, workspaces);

  const named = await report.report(CLAIMS, {
    from: "2026-12-01",
    to: "2026-12-10",
    accountId: B_ID,
  });
  assert.equal(named.connected, true);
  assert.equal(named.currency, "USD");

  const scoped = calls.filter(
    (call) =>
      (call.model === "templateDailyStat" || call.model === "pricingDailyStat") &&
      (call.op === "groupBy" || call.op === "aggregate" || call.op === "findMany"),
  );
  assert.ok(scoped.length >= 5);
  assert.ok(
    scoped.every(
      (call) => (call.args as { where?: { wabaId?: string } }).where?.wabaId === "waba-b",
    ),
  );

  calls.length = 0;
  const unscoped = await report.report(CLAIMS, {
    from: "2026-12-01",
    to: "2026-12-10",
  });
  assert.equal(unscoped.currency, "INR");
  assert.ok(
    calls
      .filter((call) => call.op === "groupBy" || call.op === "aggregate")
      .every((call) => (call.args as { where?: { wabaId?: string } }).where?.wabaId === undefined),
  );

  calls.length = 0;
  await assert.rejects(
    () => report.report(CLAIMS, { accountId: OTHER_ID }),
    (error: unknown) => error instanceof NotFoundException,
  );
  // The lookup that rejected is the only read: no stored figures are touched.
  assert.ok(calls.every((call) => call.model === "whatsAppAccount"));
});

test("syncFor uses the named number's credentials and rejects foreign or disconnected ids", async () => {
  const { svc, state, calls } = syncService();

  const outcome = await svc.syncFor(CLAIMS, SyncTrigger.MANUAL, B_ID);
  assert.equal(outcome.status, "PARTIAL");
  assert.ok(state.calls.length > 0);
  assert.ok(state.calls.every((call) => call.waba === "waba-b" && call.token === "token-b"));

  const pricingWrite = calls.find(
    (call) => call.model === "pricingDailyStat" && call.op === "upsert",
  ) as { args?: { create?: { wabaId?: string; whatsappAccountId?: string } } } | undefined;
  assert.equal(pricingWrite?.args?.create?.wabaId, "waba-b");
  assert.equal(pricingWrite?.args?.create?.whatsappAccountId, B_ID);

  const callsBefore = state.calls.length;
  await assert.rejects(
    () => svc.syncFor(CLAIMS, SyncTrigger.MANUAL, OTHER_ID),
    (error: unknown) => error instanceof NotFoundException,
  );
  await assert.rejects(
    () => svc.syncFor(CLAIMS, SyncTrigger.MANUAL, "not-a-uuid"),
    (error: unknown) => error instanceof NotFoundException,
  );
  await assert.rejects(
    () => svc.syncFor(CLAIMS, SyncTrigger.MANUAL, C_ID),
    (error: unknown) => error instanceof BadRequestException,
  );
  assert.equal(state.calls.length, callsBefore);
});

test("syncAll continues to the next number when one number's run throws", async () => {
  const { svc, calls, state } = syncService({
    accounts: [A, B],
    syncRunCreateError: (call) => (call === 1 ? new Error("database unavailable") : null),
  });

  const result = await svc.syncAll(SyncTrigger.SCHEDULED);
  assert.deepEqual(result, { accounts: 2, ok: 1, failed: 1 });

  const pricingWrites = calls.filter(
    (call) => call.model === "pricingDailyStat" && call.op === "upsert",
  ) as { args?: { create?: { wabaId?: string; whatsappAccountId?: string } } }[];
  assert.equal(pricingWrites.length, 1);
  assert.equal(pricingWrites[0]?.args?.create?.wabaId, "waba-b");
  assert.equal(pricingWrites[0]?.args?.create?.whatsappAccountId, B_ID);

  const stateWrites = calls.filter(
    (call) => call.model === "analyticsSyncState" && call.op === "upsert",
  ) as { args?: { update?: { whatsappAccountId?: string } } }[];
  assert.equal(stateWrites.at(-1)?.args?.update?.whatsappAccountId, B_ID);
  assert.ok(state.calls.some((call) => call.waba === "waba-b" && call.token === "token-b"));
});

test("a running sync blocks only the same number, not the workspace's other numbers", async () => {
  const { svc, state } = syncService();

  let release = () => {};
  state.gate = new Promise<void>((resolve) => {
    release = resolve;
  });

  try {
    const first = svc.syncFor(CLAIMS, SyncTrigger.MANUAL, B_ID);
    // Let the first run reach its Meta read and hold the running slot.
    await new Promise((resolve) => setTimeout(resolve, 20));

    await assert.rejects(
      () => svc.syncFor(CLAIMS, SyncTrigger.MANUAL, B_ID),
      /already running/i,
    );

    const other = await svc.syncFor(CLAIMS, SyncTrigger.MANUAL, A_ID);
    assert.equal(other.status, "PARTIAL");

    release();
    const finished = await first;
    assert.equal(finished.status, "PARTIAL");
  } finally {
    release();
  }
});
