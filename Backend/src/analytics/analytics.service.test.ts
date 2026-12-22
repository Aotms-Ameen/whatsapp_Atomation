import assert from "node:assert/strict";
import { test } from "node:test";

import type { ConfigService } from "@nestjs/config";

import type { AuthClaims } from "../auth/auth.types";
import type { SecretBox } from "../common/crypto/secret-box";
import type { PrismaService } from "../prisma/prisma.service";
import type { WorkspacesService } from "../workspaces/workspaces.service";
import { MetaRequestError, type MetaGraph } from "../whatsapp/meta-graph";
import {
  isRateLimitError,
  MetaRateLimitService,
} from "../whatsapp/meta-rate-limit";
import { AnalyticsService } from "./analytics.service";

const claims = { id: "user-1", email: "one@test.dev" } as AuthClaims;
const account = {
  id: "acc-1",
  graphVersion: "v23.0",
  businessAccountId: "waba-1",
  accessTokenCipher: "sealed:token-1",
  currency: "INR",
};

function pause(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function metaOf(limits: MetaRateLimitService) {
  const state = {
    wabaCalls: 0,
    pricingCalls: 0,
    error: null as unknown,
  };

  const fail = () => {
    if (!state.error) return;
    const error = state.error;
    if (isRateLimitError(error)) limits.recordError("waba-1", error);
    throw error;
  };

  const meta = {
    getWabaAnalytics: async (
      _version: string,
      _waba: string,
      _token: string,
      query: { granularity: string; productTypes?: number[] },
    ) => {
      state.wabaCalls += 1;
      fail();
      const start = Math.floor(Date.now() / 1000) - 3600;
      const sent = query.productTypes ? 2 : 10;
      return {
        currency: "INR",
        points: [
          { start, end: start + 1800, sent, delivered: sent - 1 },
        ],
      };
    },
    getPricingAnalytics: async () => {
      state.pricingCalls += 1;
      fail();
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
  } as unknown as MetaGraph;

  return { meta, state };
}

function service(
  options: {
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
    cooldownMs?: string;
  } = {},
) {
  const config = {
    get: (key: string) =>
      key === "META_RATE_LIMIT_COOLDOWN_MS" ? options.cooldownMs : undefined,
  } as unknown as ConfigService;
  const limits = new MetaRateLimitService(config);
  const { meta, state } = metaOf(limits);
  const prisma = {
    whatsAppAccount: { findFirst: async () => ({ ...account }) },
    templateDailyStat: { findMany: async () => options.templateRows ?? [] },
    pricingDailyStat: { findMany: async () => options.pricingRows ?? [] },
  } as unknown as PrismaService;
  const box = {
    open: (value: string) => value.replace("sealed:", ""),
  } as unknown as SecretBox;
  const workspaces = {
    primaryFor: async () => ({ workspaceId: "ws-1" }),
  } as unknown as WorkspacesService;

  return {
    svc: new AnalyticsService(prisma, box, meta, workspaces, limits),
    limits,
    state,
  };
}

test("overview reads Meta once and serves the cached answer without repeat calls", async () => {
  const { svc, state } = service();

  const first = await svc.overview(claims, false);
  assert.equal(state.wabaCalls, 5);
  assert.equal(state.pricingCalls, 1);
  assert.equal(first.stale, false);
  assert.equal(first.totals?.sent, 10);
  assert.equal(first.totals?.delivered, 9);
  assert.equal(first.totals?.inbound, 2);
  assert.equal(first.daily?.length, 1);

  const second = await svc.overview(claims, false);
  assert.equal(state.wabaCalls, 5);
  assert.equal(state.pricingCalls, 1);
  assert.equal(second.syncedAt, first.syncedAt);
  assert.deepEqual(second.daily, first.daily);
});

test("cached overview is reused beyond the old 60-second TTL", async (t) => {
  t.mock.timers.enable({ apis: ["Date"] });

  try {
    const { svc, state } = service();

    await svc.overview(claims, false);
    t.mock.timers.tick(61_000);
    await svc.overview(claims, false);

    assert.equal(state.wabaCalls, 5);
    assert.equal(state.pricingCalls, 1);
  } finally {
    t.mock.timers.reset();
  }
});

test("during a #80008 cooldown overview serves stale cache without calling Meta", async () => {
  const { svc, limits, state } = service();

  const first = await svc.overview(claims, false);
  limits.recordError("waba-1", {
    status: 400,
    code: 80008,
    message: "(#80008) too many calls",
  });

  const stale = await svc.overview(claims, true);
  assert.equal(state.wabaCalls, 5);
  assert.equal(state.pricingCalls, 1);
  assert.equal(stale.stale, true);
  assert.match(stale.warning ?? "", /#80008/);
  assert.match(stale.warning ?? "", /cached/);
  assert.deepEqual(stale.daily, first.daily);
  assert.deepEqual(stale.pricing, first.pricing);
});

test("a #80008 failure on live reads falls back to stale cache and stops further Meta calls", async () => {
  const { svc, limits, state } = service();

  const first = await svc.overview(claims, false);
  state.error = new MetaRequestError(400, {
    message: "(#80008) too many calls to this account",
    code: 80008,
  });

  const failed = await svc.overview(claims, true);
  assert.equal(failed.stale, true);
  assert.match(failed.warning ?? "", /80008/);
  assert.deepEqual(failed.daily, first.daily);
  assert.ok(limits.openFor("waba-1"));

  const callsAfterFailure = state.wabaCalls + state.pricingCalls;
  const again = await svc.overview(claims, true);
  assert.equal(state.wabaCalls + state.pricingCalls, callsAfterFailure);
  assert.equal(again.stale, true);
});

test("without a cache, an open breaker serves stored daily analytics from the database", async () => {
  const synced = new Date("2026-12-02T03:00:00.000Z");
  const { svc, limits, state } = service({
    templateRows: [
      {
        date: new Date("2026-12-01T00:00:00.000Z"),
        sentCount: 12,
        deliveredCount: 10,
        lastSyncedAt: synced,
      },
    ],
    pricingRows: [
      {
        pricingCategory: "marketing",
        volume: 20,
        cost: "12.5",
        lastSyncedAt: synced,
      },
    ],
  });

  limits.recordError("waba-1", {
    status: 400,
    code: 80008,
    message: "(#80008) too many calls",
  });

  const result = await svc.overview(claims, false);
  assert.equal(state.wabaCalls + state.pricingCalls, 0);
  assert.equal(result.connected, true);
  assert.equal(result.stale, true);
  assert.equal(result.totals, null);
  assert.equal(result.daily?.length, 1);
  assert.equal(result.daily?.[0].sent, 12);
  assert.equal(result.daily?.[0].delivered, 10);
  assert.equal(result.pricing?.[0].category, "MARKETING");
  assert.equal(result.pricing?.[0].volume, 20);
  assert.equal(result.pricing?.[0].cost, 12.5);
  assert.equal(result.currency, "INR");
  assert.equal(result.syncedAt, synced.toISOString());
  assert.match(result.warning ?? "", /#80008/);
  assert.match(result.warning ?? "", /database/);
});

test("after the cooldown expires live reads recover and refresh the cache", async () => {
  const { svc, limits, state } = service({ cooldownMs: "250" });

  await svc.overview(claims, false);
  limits.recordError("waba-1", {
    status: 400,
    code: 80008,
    message: "(#80008) too many calls",
  });

  const paused = await svc.overview(claims, true);
  assert.equal(state.wabaCalls, 5);
  assert.equal(state.pricingCalls, 1);
  assert.equal(paused.stale, true);

  await pause(350);

  const recovered = await svc.overview(claims, true);
  assert.equal(limits.openFor("waba-1"), null);
  assert.equal(state.wabaCalls, 10);
  assert.equal(state.pricingCalls, 2);
  assert.equal(recovered.stale, false);
});
