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
import { TemplatesService } from "./templates.service";

const claims = { id: "user-1", email: "one@test.dev" } as AuthClaims;

interface Row {
  id: string;
  workspaceId: string;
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

function pause(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function initialRow(ageMs = 60 * 60_000): Row {
  const at = new Date(Date.now() - ageMs);
  return {
    id: "tpl-1",
    workspaceId: "ws-1",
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
  };
}

function configOf(values: Record<string, string> = {}): ConfigService {
  return {
    get: (key: string) => values[key],
  } as unknown as ConfigService;
}

function harness(
  options: {
    row?: Row;
    configValues?: Record<string, string>;
    items?: MessageTemplateDetails[];
  } = {},
) {
  const rows: Row[] = [options.row ?? initialRow()];
  const config = configOf(options.configValues ?? {});
  const limits = new MetaRateLimitService(config);

  const prisma = {
    whatsAppAccount: {
      findFirst: async () => ({
        id: "acc-1",
        graphVersion: "v23.0",
        businessAccountId: "waba-1",
        accessTokenCipher: "sealed:token-1",
        appId: "app-1",
        insightsEnabledAt: new Date("2026-01-01T00:00:00.000Z"),
      }),
    },
    messageTemplate: {
      findMany: async () => rows.map((row) => ({ ...row })),
      findFirst: async (args: { where?: Record<string, unknown> }) => {
        const where = args?.where ?? {};

        if (typeof where.id === "string") {
          return rows.find((row) => row.id === where.id) ?? null;
        }

        return (
          rows.find(
            (row) =>
              row.workspaceId === where.workspaceId &&
              row.name === where.name &&
              row.language === where.language,
          ) ?? null
        );
      },
      update: async (args: {
        where: { id: string };
        data: Record<string, unknown>;
      }) => {
        const row = rows.find((candidate) => candidate.id === args.where.id);
        if (!row) throw new Error("missing template row");
        Object.assign(row, args.data);
        row.updatedAt = new Date();
        return row;
      },
      create: async (args: { data: Record<string, unknown> }) => {
        const now = new Date();
        const row = {
          id: `tpl-${rows.length + 1}`,
          mediaPath: null,
          createdAt: now,
          updatedAt: now,
          ...args.data,
        } as Row;
        rows.push(row);
        return row;
      },
      updateMany: async () => ({ count: 0 }),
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
  };

  const meta = {
    listMessageTemplates: async () => {
      metaState.listCalls += 1;
      if (metaState.listError) {
        const error = metaState.listError;
        if (isRateLimitError(error)) limits.recordError("waba-1", error);
        throw error;
      }
      return { items: metaState.items, complete: true };
    },
    getTemplateAnalytics: async () => {
      metaState.analyticsCalls += 1;
      return { currency: "INR", points: [] };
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

  return { svc, limits, metaState, rows };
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
