import assert from "node:assert/strict";
import { test } from "node:test";

import type { ConfigService } from "@nestjs/config";

import type { AuthClaims } from "../auth/auth.types";
import type { SecretBox } from "../common/crypto/secret-box";
import type { MediaStorage } from "../inbox/media.storage";
import type { PrismaService } from "../prisma/prisma.service";
import type { WorkspacesService } from "../workspaces/workspaces.service";
import {
  MetaRequestError,
  type MessageTemplateDetails,
  type MetaGraph,
} from "../whatsapp/meta-graph";
import {
  isRateLimitError,
  MetaRateLimitService,
} from "../whatsapp/meta-rate-limit";
import type { CreateTemplateDto } from "./dto/create-template.dto";
import type { UpdateTemplateDto } from "./dto/update-template.dto";
import { TemplatesService } from "./templates.service";

const claims = { id: "user-1", email: "one@test.dev" } as AuthClaims;

interface Row {
  id: string;
  workspaceId: string;
  businessAccountId: string | null;
  metaId: string | null;
  name: string;
  language: string;
  category: string;
  parameterFormat: string;
  status: string;
  qualityScore: string | null;
  rejectedReason: string | null;
  components: unknown;
  mediaPath: string | null;
  lastSyncedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

interface AccountRow {
  id: string;
  workspaceId: string;
  status: string;
  isDefault: boolean;
  createdAt: Date;
  graphVersion: string;
  businessAccountId: string;
  accessTokenCipher: string;
  appId: string | null;
  insightsEnabledAt: Date | null;
  verifiedName?: string | null;
  businessName?: string | null;
  phoneNumberId?: string | null;
}

const DEFAULT_ACCOUNT_ID = "11111111-1111-4111-8111-111111111111";
const SECOND_ACCOUNT_ID = "22222222-2222-4222-8222-222222222222";
const THIRD_ACCOUNT_ID = "33333333-3333-4333-8333-333333333333";

function pause(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function accountRow(
  overrides: Partial<AccountRow> & { id: string; businessAccountId: string },
): AccountRow {
  return {
    workspaceId: "ws-1",
    status: "CONNECTED",
    isDefault: false,
    createdAt: new Date("2026-01-01T00:00:00.000Z"),
    graphVersion: "v23.0",
    accessTokenCipher: "sealed:token-1",
    appId: "app-1",
    insightsEnabledAt: new Date("2026-01-01T00:00:00.000Z"),
    ...overrides,
  };
}

function initialRow(ageMs = 60 * 60_000, overrides: Partial<Row> = {}): Row {
  const at = new Date(Date.now() - ageMs);
  return {
    id: "tpl-1",
    workspaceId: "ws-1",
    businessAccountId: "waba-1",
    metaId: "meta-1",
    name: "welcome",
    language: "en_US",
    category: "UTILITY",
    parameterFormat: "POSITIONAL",
    status: "APPROVED",
    qualityScore: null,
    rejectedReason: null,
    components: [],
    mediaPath: null,
    lastSyncedAt: at,
    createdAt: at,
    updatedAt: at,
    ...overrides,
  };
}

function configOf(values: Record<string, string> = {}): ConfigService {
  return {
    get: (key: string) => values[key],
  } as unknown as ConfigService;
}

function matchesCondition(value: unknown, cond: unknown): boolean {
  if (cond && typeof cond === "object" && !(cond instanceof Date)) {
    const c = cond as Record<string, unknown>;

    if ("not" in c && value === c.not) return false;
    if ("notIn" in c && Array.isArray(c.notIn) && c.notIn.includes(value)) {
      return false;
    }
    if ("in" in c && Array.isArray(c.in) && !c.in.includes(value)) return false;

    return true;
  }

  return value === cond;
}

function matchesRow(row: unknown, where: Record<string, unknown>): boolean {
  const source = row as Record<string, unknown>;

  return Object.entries(where).every(([key, cond]) => {
    if (key === "OR" && Array.isArray(cond)) {
      return cond.some((part) => matchesRow(row, part as Record<string, unknown>));
    }

    return matchesCondition(source[key], cond);
  });
}

function statusOf(error: unknown): number | undefined {
  return (error as { getStatus?: () => number })?.getStatus?.();
}

function codeOf(error: unknown): string | undefined {
  const response = (error as { getResponse?: () => unknown })?.getResponse?.();
  return response && typeof response === "object"
    ? (response as { code?: string }).code
    : undefined;
}

function harness(
  options: {
    row?: Row;
    rows?: Row[];
    accounts?: AccountRow[];
    configValues?: Record<string, string>;
    items?: MessageTemplateDetails[];
    itemsByWaba?: Record<string, MessageTemplateDetails[]>;
  } = {},
) {
  const rows: Row[] = options.rows ?? [options.row ?? initialRow()];
  const accounts: AccountRow[] = options.accounts ?? [
    accountRow({
      id: DEFAULT_ACCOUNT_ID,
      businessAccountId: "waba-1",
      isDefault: true,
      accessTokenCipher: "sealed:token-1",
    }),
  ];
  const config = configOf(options.configValues ?? {});
  const limits = new MetaRateLimitService(config);

  const sortedAccounts = (list: AccountRow[]) =>
    [...list].sort((a, b) => {
      if (a.isDefault !== b.isDefault) return a.isDefault ? -1 : 1;
      return a.createdAt.getTime() - b.createdAt.getTime();
    });

  const prisma = {
    whatsAppAccount: {
      findFirst: async (args?: { where?: Record<string, unknown> }) => {
        const where = args?.where ?? {};
        const found = sortedAccounts(
          accounts.filter((row) => matchesRow(row, where)),
        )[0];

        return found ? { ...found } : null;
      },
      updateMany: async (args: {
        where: Record<string, unknown>;
        data: Record<string, unknown>;
      }) => {
        let count = 0;

        for (const row of accounts) {
          if (matchesRow(row, args.where)) {
            Object.assign(row, args.data);
            count += 1;
          }
        }

        return { count };
      },
    },
    messageTemplate: {
      findMany: async (args?: { where?: Record<string, unknown> }) => {
        const where = args?.where ?? {};
        return rows
          .filter((row) => matchesRow(row, where))
          .map((row) => ({ ...row }));
      },
      findFirst: async (args?: { where?: Record<string, unknown> }) => {
        const where = args?.where ?? {};
        const found = rows.find((row) => matchesRow(row, where));
        return found ? { ...found } : null;
      },
      update: async (args: {
        where: { id: string };
        data: Record<string, unknown>;
      }) => {
        const row = rows.find((candidate) => candidate.id === args.where.id);
        if (!row) throw new Error("missing template row");
        Object.assign(row, args.data);
        row.updatedAt = new Date();
        return { ...row };
      },
      create: async (args: { data: Record<string, unknown> }) => {
        const now = new Date();
        const row = {
          id: `tpl-${rows.length + 1}`,
          qualityScore: null,
          rejectedReason: null,
          mediaPath: null,
          lastSyncedAt: null,
          createdAt: now,
          updatedAt: now,
          ...args.data,
        } as unknown as Row;
        rows.push(row);
        return { ...row };
      },
      upsert: async (args: {
        where: Record<string, unknown>;
        create: Record<string, unknown>;
        update: Record<string, unknown>;
      }) => {
        const key = args.where.workspaceId_businessAccountId_name_language as
          | {
              workspaceId: string;
              businessAccountId: string;
              name: string;
              language: string;
            }
          | undefined;

        const existing = key
          ? rows.find(
              (row) =>
                row.workspaceId === key.workspaceId &&
                row.businessAccountId === key.businessAccountId &&
                row.name === key.name &&
                row.language === key.language,
            )
          : undefined;

        if (existing) {
          Object.assign(existing, args.update);
          existing.updatedAt = new Date();
          return { ...existing };
        }

        const now = new Date();
        const row = {
          id: `tpl-${rows.length + 1}`,
          qualityScore: null,
          rejectedReason: null,
          mediaPath: null,
          lastSyncedAt: null,
          createdAt: now,
          updatedAt: now,
          ...args.create,
        } as unknown as Row;
        rows.push(row);
        return { ...row };
      },
      updateMany: async (args: {
        where?: Record<string, unknown>;
        data?: Record<string, unknown>;
      }) => {
        const where = args?.where ?? {};
        const data = args?.data ?? {};
        let count = 0;

        for (const row of rows) {
          if (matchesRow(row, where)) {
            Object.assign(row, data);
            count += 1;
          }
        }

        return { count };
      },
    },
    message: {
      groupBy: async () => [],
      findMany: async () => [],
    },
  } as unknown as PrismaService;

  const metaState = {
    listCalls: 0,
    analyticsCalls: 0,
    listError: null as unknown,
    listWabas: [] as string[],
    listTokens: [] as string[],
    analyticsWabas: [] as string[],
    createCalls: [] as Array<{ waba: string; token: string }>,
    updateCalls: [] as Array<{ metaId: string; token: string }>,
    deleteCalls: [] as Array<{ waba: string; token: string }>,
    insightsWabas: [] as string[],
    items:
      options.items ??
      ([
        {
          id: "meta-1",
          name: "welcome",
          language: "en_US",
          category: "UTILITY",
          status: "APPROVED",
          components: [],
        },
      ] as MessageTemplateDetails[]),
    itemsByWaba: options.itemsByWaba,
  };

  const meta = {
    listMessageTemplates: async (
      _version: string,
      waba: string,
      token: string,
    ) => {
      metaState.listCalls += 1;
      metaState.listWabas.push(waba);
      metaState.listTokens.push(token);
      if (metaState.listError) {
        const error = metaState.listError;
        if (isRateLimitError(error)) limits.recordError(waba, error);
        throw error;
      }
      return {
        items: metaState.itemsByWaba?.[waba] ?? metaState.items,
        complete: true,
      };
    },
    getTemplateAnalytics: async (input: { businessAccountId: string }) => {
      metaState.analyticsCalls += 1;
      metaState.analyticsWabas.push(input.businessAccountId);
      return { currency: "INR", points: [] };
    },
    createMessageTemplate: async (
      _version: string,
      waba: string,
      token: string,
    ) => {
      metaState.createCalls.push({ waba, token });
      return { id: "meta-new", status: "PENDING" };
    },
    updateMessageTemplate: async (
      _version: string,
      metaId: string,
      token: string,
    ) => {
      metaState.updateCalls.push({ metaId, token });
      return { success: true };
    },
    deleteMessageTemplate: async (
      _version: string,
      waba: string,
      token: string,
    ) => {
      metaState.deleteCalls.push({ waba, token });
      return { success: true };
    },
    enableTemplateInsights: async (input: {
      businessAccountId: string;
    }) => {
      metaState.insightsWabas.push(input.businessAccountId);
      return { success: true };
    },
  } as unknown as MetaGraph;

  const box = {
    open: (value: string) => value.replace("sealed:", ""),
  } as unknown as SecretBox;
  const workspaces = {
    primaryFor: async () => ({ workspaceId: "ws-1" }),
  } as unknown as WorkspacesService;

  const svc = new TemplatesService(
    prisma,
    box,
    meta,
    workspaces,
    {} as unknown as MediaStorage,
    config,
    limits,
  );

  return { svc, limits, metaState, rows, accounts };
}

test("a failed template sync records failure time and cooldown skips later sync attempts", async () => {
  const { svc, metaState } = harness({
    configValues: { TEMPLATES_SYNC_COOLDOWN_MS: "60000" },
  });

  metaState.listError = new MetaRequestError(500, {
    message: "Meta is temporarily unavailable",
  });

  const failed = await svc.list(claims, true);
  assert.equal(metaState.listCalls, 1);
  assert.equal(failed.stale, true);
  assert.equal(failed.templates.length, 1);
  assert.match(failed.warning ?? "", /temporarily unavailable/);
  assert.ok(failed.lastFailureAt);
  assert.ok(failed.retryAfter);
  assert.ok(Number.isFinite(Date.parse(failed.lastFailureAt)));
  assert.ok(Number.isFinite(Date.parse(failed.retryAfter)));

  const paused = await svc.list(claims, true);
  assert.equal(metaState.listCalls, 1);
  assert.equal(paused.stale, true);
  assert.equal(paused.templates.length, 1);
  assert.match(paused.warning ?? "", /paused/);
  assert.equal(paused.lastFailureAt, failed.lastFailureAt);
  assert.equal(paused.retryAfter, failed.retryAfter);
});

test("template sync cooldown expires, retries, and clears the failure state", async () => {
  const { svc, metaState } = harness({
    configValues: {
      TEMPLATES_SYNC_COOLDOWN_MS: "250",
      META_RATE_LIMIT_COOLDOWN_MS: "250",
    },
  });

  metaState.listError = new Error("temporary network failure");

  const failed = await svc.list(claims, true);
  assert.equal(metaState.listCalls, 1);
  assert.equal(failed.stale, true);
  assert.ok(failed.lastFailureAt);

  await pause(350);

  metaState.listError = null;
  metaState.items = [
    {
      id: "meta-1",
      name: "welcome",
      language: "en_US",
      category: "UTILITY",
      status: "PAUSED",
      components: [],
    },
  ];

  const recovered = await svc.list(claims, true);
  assert.equal(metaState.listCalls, 2);
  assert.equal(recovered.stale, false);
  assert.equal(recovered.templates[0].status, "PAUSED");
  assert.equal(recovered.lastFailureAt, undefined);

  // The fresh sync restarts the cache TTL, so an ordinary read skips Meta.
  const cached = await svc.list(claims, false);
  assert.equal(metaState.listCalls, 2);
  assert.equal(cached.stale, false);
});

test("a #80008 template sync failure opens the breaker and pauses analytics reads", async () => {
  const { svc, limits, metaState } = harness();

  metaState.listError = new MetaRequestError(400, {
    message: "(#80008) too many calls to this WhatsApp Business account",
    code: 80008,
  });

  const failed = await svc.list(claims, true);
  assert.equal(failed.stale, true);
  assert.ok(failed.lastFailureAt);
  assert.ok(failed.retryAfter);
  assert.ok(limits.openFor("waba-1"));

  const performance = await svc.performance(claims, 30);
  assert.equal(metaState.analyticsCalls, 0);
  assert.match(performance.warning ?? "", /#80008/);
  assert.deepEqual(performance.unavailable, ["Delivered", "Cost"]);

  const analytics = await svc.analytics(claims, "tpl-1", 30);
  assert.equal(metaState.analyticsCalls, 0);
  assert.match(analytics.warning ?? "", /#80008/);
  assert.deepEqual(analytics.unavailable, ["Message performance", "Cost"]);
  assert.equal(analytics.performance.sent, null);
});

test("an open breaker skips template list sync and serves the stored list", async () => {
  const { svc, limits, metaState } = harness();

  limits.recordError("waba-1", {
    status: 400,
    code: 80008,
    message: "(#80008) too many calls",
  });

  const paused = await svc.list(claims, true);
  assert.equal(metaState.listCalls, 0);
  assert.equal(paused.stale, true);
  assert.equal(paused.templates.length, 1);
  assert.match(paused.warning ?? "", /#80008/);
  assert.match(paused.warning ?? "", /cached/);
  assert.ok(paused.lastFailureAt);
  assert.ok(paused.retryAfter);
});

test("template list is scoped to the selected number's WABA and legacy rows follow the default WABA", async () => {
  const fresh = 60_000;
  const { svc } = harness({
    accounts: [
      accountRow({
        id: DEFAULT_ACCOUNT_ID,
        businessAccountId: "waba-1",
        isDefault: true,
      }),
      accountRow({
        id: SECOND_ACCOUNT_ID,
        businessAccountId: "waba-2",
        accessTokenCipher: "sealed:token-2",
      }),
    ],
    rows: [
      initialRow(fresh, {
        id: "tpl-default",
        businessAccountId: "waba-1",
        metaId: "meta-default",
      }),
      initialRow(fresh - 1000, {
        id: "tpl-second",
        businessAccountId: "waba-2",
        metaId: "meta-second",
        name: "promo",
      }),
      initialRow(fresh - 2000, {
        id: "tpl-legacy",
        businessAccountId: null,
        metaId: "meta-legacy",
        name: "legacy",
      }),
    ],
  });

  const byDefault = await svc.list(claims, false);
  assert.equal(byDefault.businessAccountId, "waba-1");
  assert.deepEqual(
    byDefault.templates.map((row) => row.id),
    ["tpl-default", "tpl-legacy"],
  );

  const bySecond = await svc.list(claims, false, SECOND_ACCOUNT_ID);
  assert.equal(bySecond.businessAccountId, "waba-2");
  assert.deepEqual(
    bySecond.templates.map((row) => row.id),
    ["tpl-second"],
  );
});

test("template sync for a named account uses that number's WABA and token and leaves other WABAs alone", async () => {
  const { svc, metaState, rows } = harness({
    accounts: [
      accountRow({
        id: DEFAULT_ACCOUNT_ID,
        businessAccountId: "waba-1",
        isDefault: true,
      }),
      accountRow({
        id: SECOND_ACCOUNT_ID,
        businessAccountId: "waba-2",
        accessTokenCipher: "sealed:token-2",
      }),
    ],
    rows: [
      initialRow(60 * 60_000, {
        id: "tpl-default",
        businessAccountId: "waba-1",
        metaId: "meta-1",
      }),
      initialRow(60 * 60_000, {
        id: "tpl-gone",
        businessAccountId: "waba-2",
        metaId: "meta-old",
        name: "old",
      }),
    ],
    itemsByWaba: {
      "waba-2": [
        {
          id: "meta-2",
          name: "promo",
          language: "en_US",
          category: "MARKETING",
          status: "PENDING",
          components: [],
        },
      ],
    },
  });

  const result = await svc.list(claims, true, SECOND_ACCOUNT_ID);

  assert.equal(result.businessAccountId, "waba-2");
  assert.equal(result.stale, false);
  assert.deepEqual(metaState.listWabas, ["waba-2"]);
  assert.deepEqual(metaState.listTokens, ["token-2"]);

  const promo = rows.find((row) => row.name === "promo");
  assert.equal(promo?.businessAccountId, "waba-2");
  assert.equal(promo?.metaId, "meta-2");

  // The stale-marker sweep stays inside waba-2: the default WABA keeps its row.
  assert.equal(rows.find((row) => row.id === "tpl-gone")?.status, "DELETED");
  assert.equal(
    rows.find((row) => row.id === "tpl-default")?.status,
    "APPROVED",
  );

  assert.ok(result.templates.some((row) => row.name === "promo"));
  assert.ok(
    result.templates.every((row) => row.businessAccountId === "waba-2"),
  );
});

test("a named account that is malformed, missing or disconnected is refused without calling Meta", async () => {
  const { svc, metaState } = harness({
    accounts: [
      accountRow({
        id: DEFAULT_ACCOUNT_ID,
        businessAccountId: "waba-1",
        isDefault: true,
      }),
      accountRow({
        id: SECOND_ACCOUNT_ID,
        businessAccountId: "waba-2",
        status: "DISCONNECTED",
        accessTokenCipher: "",
      }),
    ],
  });

  await assert.rejects(
    () => svc.list(claims, true, "not-a-uuid"),
    (error) => statusOf(error) === 400,
  );

  await assert.rejects(
    () => svc.list(claims, true, "44444444-4444-4444-8444-444444444444"),
    (error) => statusOf(error) === 404 && codeOf(error) === "NUMBER_MISSING",
  );

  await assert.rejects(
    () => svc.list(claims, true, SECOND_ACCOUNT_ID),
    (error) =>
      statusOf(error) === 400 && codeOf(error) === "NUMBER_DISCONNECTED",
  );

  assert.equal(metaState.listCalls, 0);
});

test("creating a template submits into the selected number's WABA and records it", async () => {
  const { svc, metaState, rows } = harness({
    accounts: [
      accountRow({
        id: DEFAULT_ACCOUNT_ID,
        businessAccountId: "waba-1",
        isDefault: true,
      }),
      accountRow({
        id: SECOND_ACCOUNT_ID,
        businessAccountId: "waba-2",
        accessTokenCipher: "sealed:token-2",
      }),
    ],
  });

  const created = await svc.create(claims, {
    name: "promo",
    category: "MARKETING",
    language: "en_US",
    parameterFormat: "POSITIONAL",
    body: "Hello there",
    accountId: SECOND_ACCOUNT_ID,
  } as CreateTemplateDto);

  assert.equal(created.businessAccountId, "waba-2");
  assert.deepEqual(metaState.createCalls, [
    { waba: "waba-2", token: "token-2" },
  ]);
  assert.equal(
    rows.find((row) => row.name === "promo")?.businessAccountId,
    "waba-2",
  );
});

test("syncing the default WABA adopts legacy null-WABA rows instead of duplicating them", async () => {
  const { svc, rows } = harness({
    rows: [
      initialRow(60 * 60_000, {
        id: "tpl-legacy",
        businessAccountId: null,
        name: "welcome",
        language: "en_US",
        metaId: "meta-1",
      }),
    ],
  });

  const result = await svc.list(claims, true);

  assert.equal(result.businessAccountId, "waba-1");
  assert.equal(rows.length, 1);
  assert.equal(rows[0].businessAccountId, "waba-1");
  assert.equal(rows[0].status, "APPROVED");
});

test("editing, deleting and reading analytics use the number that owns the template's WABA", async () => {
  const { svc, metaState, rows } = harness({
    accounts: [
      accountRow({
        id: DEFAULT_ACCOUNT_ID,
        businessAccountId: "waba-1",
        isDefault: true,
      }),
      accountRow({
        id: SECOND_ACCOUNT_ID,
        businessAccountId: "waba-2",
        accessTokenCipher: "sealed:token-2",
      }),
    ],
    rows: [
      initialRow(60 * 60_000, {
        id: "tpl-2",
        businessAccountId: "waba-2",
        metaId: "meta-2",
        name: "promo",
        language: "en_US",
        status: "APPROVED",
      }),
    ],
  });

  const edited = await svc.update(claims, "tpl-2", {
    body: "Updated body",
  } as UpdateTemplateDto);
  assert.equal(edited.businessAccountId, "waba-2");
  assert.deepEqual(metaState.updateCalls, [
    { metaId: "meta-2", token: "token-2" },
  ]);

  const analytics = await svc.analytics(claims, "tpl-2", 7);
  assert.equal(analytics.templateId, "tpl-2");
  assert.deepEqual(metaState.analyticsWabas, ["waba-2"]);

  const removed = await svc.remove(claims, "tpl-2");
  assert.equal(removed.removed, true);
  assert.deepEqual(metaState.deleteCalls, [
    { waba: "waba-2", token: "token-2" },
  ]);
  assert.equal(rows[0].status, "DELETED");
});

test("enabling template insights switches the selected WABA and stamps every number on it", async () => {
  const { svc, metaState, accounts } = harness({
    accounts: [
      accountRow({
        id: DEFAULT_ACCOUNT_ID,
        businessAccountId: "waba-1",
        isDefault: true,
        insightsEnabledAt: null,
      }),
      accountRow({
        id: SECOND_ACCOUNT_ID,
        businessAccountId: "waba-2",
        insightsEnabledAt: null,
      }),
      accountRow({
        id: THIRD_ACCOUNT_ID,
        businessAccountId: "waba-2",
        createdAt: new Date("2026-02-01T00:00:00.000Z"),
        insightsEnabledAt: null,
      }),
    ],
  });

  const enabled = await svc.enableInsights(claims, SECOND_ACCOUNT_ID);
  assert.equal(enabled.enabled, true);
  assert.deepEqual(metaState.insightsWabas, ["waba-2"]);

  assert.equal(
    accounts.find((a) => a.id === DEFAULT_ACCOUNT_ID)?.insightsEnabledAt,
    null,
  );
  assert.ok(accounts.find((a) => a.id === SECOND_ACCOUNT_ID)?.insightsEnabledAt);
  assert.ok(accounts.find((a) => a.id === THIRD_ACCOUNT_ID)?.insightsEnabledAt);

  // Asking again for either number on that WABA answers the stored stamp.
  const again = await svc.enableInsights(claims, THIRD_ACCOUNT_ID);
  assert.equal(again.enabled, true);
  assert.deepEqual(metaState.insightsWabas, ["waba-2"]);
});
