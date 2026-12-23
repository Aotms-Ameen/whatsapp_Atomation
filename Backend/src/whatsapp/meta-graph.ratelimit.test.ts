import assert from "node:assert/strict";
import { afterEach, test } from "node:test";

import type { ConfigService } from "@nestjs/config";

import { MetaGraph, MetaRequestError } from "./meta-graph";
import { MetaRateLimitService } from "./meta-rate-limit";

const realFetch = globalThis.fetch;

afterEach(() => {
  globalThis.fetch = realFetch;
});

function config(): ConfigService {
  return {
    get: (key: string) =>
      key === "META_GRAPH_BASE_URL" ? "https://graph.test" : undefined,
  } as unknown as ConfigService;
}

function graph(limits: MetaRateLimitService) {
  return new MetaGraph(config(), limits);
}

function respond(body: unknown, status = 200, headers: Record<string, string> = {}) {
  globalThis.fetch = (async () =>
    new Response(JSON.stringify(body), {
      status,
      headers: { "content-type": "application/json", ...headers },
    })) as typeof fetch;
}

const business = { id: "waba-1", name: "Acme", verification_status: "verified" };

test("captures Meta rate-limit headers on a successful response", async () => {
  const limits = new MetaRateLimitService(config());

  respond(business, 200, {
    "x-business-use-case-usage": JSON.stringify({
      "waba-1": [
        {
          type: "whatsapp_business_account",
          call_count: 40,
          total_cputime: 35,
          total_time: 70,
          estimated_time_to_regain_access: 2,
        },
      ],
    }),
    "x-app-usage": JSON.stringify({ call_count: 10, total_time: 20 }),
    "retry-after": "0",
    "x-unrelated": "ignored",
  });

  const result = await graph(limits).getBusinessAccount("v23.0", "waba-1", "tok");
  assert.equal(result.id, "waba-1");

  const snapshot = limits.snapshot("waba-1");
  assert.ok(snapshot.lastUsage);
  assert.equal(snapshot.lastUsage.peakPercent, 70);
  assert.equal(snapshot.lastUsage.estimatedRegainAccessMinutes, 2);
  assert.equal("x-unrelated" in snapshot.lastUsage.headers, false);
  assert.equal(snapshot.open, false);
});

test("a #80008 answer attaches headers and opens the breaker for the WABA", async () => {
  const limits = new MetaRateLimitService(config());

  respond(
    { error: { message: "(#80008) too many calls to this account", code: 80008 } },
    400,
    {
      "x-business-use-case-usage": JSON.stringify({
        "waba-1": [
          {
            type: "whatsapp_business_account",
            call_count: 100,
            total_time: 100,
            estimated_time_to_regain_access: 1,
          },
        ],
      }),
      "retry-after": "60",
    },
  );

  let caught: unknown;
  try {
    await graph(limits).getBusinessAccount("v23.0", "waba-1", "tok");
  } catch (error) {
    caught = error;
  }

  assert.ok(caught instanceof MetaRequestError);
  assert.equal(caught.code, 80008);
  assert.ok(caught.rateLimit);
  assert.equal(caught.rateLimit.peakPercent, 100);
  assert.equal(caught.rateLimit.retryAfterMs, 60_000);

  const open = limits.openFor("waba-1");
  assert.ok(open);
  // The default 30-minute cooldown wins over the 1-minute header estimate.
  const cooldown = open.openUntil - open.openedAt;
  assert.ok(cooldown >= 30 * 60_000);
  assert.equal(limits.snapshot("waba-1").lastFailureCode, 80008);
});

test("usage headers at the ceiling open the breaker even when the call succeeds", async () => {
  const limits = new MetaRateLimitService(config());

  respond(business, 200, {
    "x-app-usage": JSON.stringify({
      call_count: 100,
      total_time: 75,
      total_cputime: 50,
    }),
  });

  await graph(limits).getBusinessAccount("v23.0", "waba-1", "tok");

  const open = limits.openFor("waba-1");
  assert.ok(open);
  assert.equal(limits.snapshot("waba-1").lastUsage?.peakPercent, 100);
});

test("another asset's usage header does not open this node's breaker", async () => {
  const limits = new MetaRateLimitService(config());

  respond(business, 200, {
    "x-business-use-case-usage": JSON.stringify({
      "waba-other": [
        {
          type: "whatsapp_business_account",
          call_count: 100,
          total_time: 100,
        },
      ],
    }),
  });

  await graph(limits).getBusinessAccount("v23.0", "waba-1", "tok");

  // The ceiling belongs to another account; this node and the other asset are
  // both left untouched by a response addressed to waba-1.
  assert.equal(limits.openFor("waba-1"), null);
  assert.equal(limits.openFor("waba-other"), null);
  assert.equal(limits.snapshot("waba-1").lastUsage?.peakPercent, null);
});

test("a #80008 on one WABA's phone list opens only that WABA", async () => {
  const limits = new MetaRateLimitService(config());

  respond(
    { error: { message: "(#80008) too many calls to this account", code: 80008 } },
    400,
  );

  let caught: unknown;
  try {
    await graph(limits).listBusinessPhoneNumbers({
      version: "v23.0",
      businessAccountId: "waba-1",
      token: "tok",
    });
  } catch (error) {
    caught = error;
  }

  assert.ok(caught instanceof MetaRequestError);
  assert.equal(caught.code, 80008);
  assert.ok(limits.openFor("waba-1"));
  assert.equal(limits.openFor("waba-2"), null);
  assert.equal(limits.openFor("phone-1"), null);
});

test("a non-rate-limit Meta error attaches headers without opening the breaker", async () => {
  const limits = new MetaRateLimitService(config());

  respond(
    { error: { message: "Invalid parameter", code: 100 } },
    400,
    { "x-app-usage": JSON.stringify({ call_count: 20, total_time: 10 }) },
  );

  let caught: unknown;
  try {
    await graph(limits).getBusinessAccount("v23.0", "waba-1", "tok");
  } catch (error) {
    caught = error;
  }

  assert.ok(caught instanceof MetaRequestError);
  assert.equal(caught.code, 100);
  assert.equal(caught.rateLimit?.peakPercent, 20);
  assert.equal(limits.openFor("waba-1"), null);
});
