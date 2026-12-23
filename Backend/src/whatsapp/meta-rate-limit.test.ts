import assert from "node:assert/strict";
import { test } from "node:test";

import type { ConfigService } from "@nestjs/config";

import {
  graphNodeKey,
  MetaRateLimitService,
  parseRateLimitHeaders,
} from "./meta-rate-limit";

function config(values: Record<string, string> = {}): ConfigService {
  return {
    get: (key: string) => values[key],
  } as unknown as ConfigService;
}

function pause(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

test("parses Meta usage headers, ignoring unrelated and malformed values", () => {
  const now = 1_700_000_000_000;
  const usage = parseRateLimitHeaders(
    new Headers({
      authorization: "Bearer should-never-be-captured",
      "x-business-use-case-usage": JSON.stringify({
        "102290129340398": [
          {
            type: "whatsapp_business_account",
            call_count: 40,
            total_cputime: 35,
            total_time: 70,
            estimated_time_to_regain_access: 2,
          },
        ],
      }),
      "x-app-usage": JSON.stringify({
        call_count: 20,
        total_cputime: 25,
        total_time: 30,
      }),
      "retry-after": "15",
    }),
    now,
  );

  assert.ok(usage);
  assert.equal(usage.peakPercent, 70);
  assert.equal(usage.retryAfterMs, 15_000);
  assert.equal(usage.estimatedRegainAccessMinutes, 2);
  assert.deepEqual(Object.keys(usage.headers).sort(), [
    "retry-after",
    "x-app-usage",
    "x-business-use-case-usage",
  ]);
  assert.equal("authorization" in usage.headers, false);
});

test("malformed or hostile rate-limit headers are ignored safely", () => {
  const usage = parseRateLimitHeaders(
    new Headers({
      "x-business-use-case-usage": "{not json",
      "x-app-usage": JSON.stringify({ call_count: "NaN", total_time: null }),
      "retry-after": "soon",
      "x-other-header": "ignored",
    }),
  );

  assert.ok(usage);
  assert.equal(usage.peakPercent, null);
  assert.equal(usage.retryAfterMs, null);
  assert.equal(usage.estimatedRegainAccessMinutes, null);
  assert.deepEqual(Object.keys(usage.headers).sort(), [
    "retry-after",
    "x-app-usage",
    "x-business-use-case-usage",
  ]);
  assert.equal(parseRateLimitHeaders(new Headers()), null);
  assert.equal(parseRateLimitHeaders(null), null);
});

test("usage headers are scoped to the node the response came from", () => {
  const now = 1_700_000_000_000;
  const headers = new Headers({
    "x-business-use-case-usage": JSON.stringify({
      "waba-busy": [{ call_count: 100, total_time: 100 }],
      "waba-idle": [{ call_count: 12, total_time: 30 }],
    }),
  });

  const idle = parseRateLimitHeaders(headers, now, "waba-idle");
  assert.ok(idle);
  assert.equal(idle.peakPercent, 30);

  const busy = parseRateLimitHeaders(headers, now, "waba-busy");
  assert.ok(busy);
  assert.equal(busy.peakPercent, 100);

  // A node absent from the header learns nothing from a sibling's numbers.
  const absent = parseRateLimitHeaders(headers, now, "phone-1");
  assert.ok(absent);
  assert.equal(absent.peakPercent, null);
  assert.equal(absent.estimatedRegainAccessMinutes, null);

  // Without a node key the whole header is still read for standalone callers.
  const whole = parseRateLimitHeaders(headers, now);
  assert.ok(whole);
  assert.equal(whole.peakPercent, 100);
});

test("retry-after also accepts an HTTP date", () => {
  const now = 1_700_000_000_000;
  const usage = parseRateLimitHeaders(
    new Headers({
      "retry-after": new Date(now + 10_000).toUTCString(),
    }),
    now,
  );

  assert.ok(usage);
  // HTTP dates have one-second resolution, so allow rounding.
  assert.ok(usage.retryAfterMs !== null);
  assert.ok(usage.retryAfterMs >= 8_000 && usage.retryAfterMs <= 10_000);
});

test("graphNodeKey extracts the WABA/phone id and skips non-node paths", () => {
  assert.equal(
    graphNodeKey(new URL("https://graph.test/v23.0/109800000000000/messages")),
    "109800000000000",
  );
  assert.equal(
    graphNodeKey(new URL("https://graph.test/v23.0/102290129340398?fields=id")),
    "102290129340398",
  );
  assert.equal(
    graphNodeKey(new URL("https://graph.test/v23.0/oauth/access_token")),
    null,
  );
  assert.equal(
    graphNodeKey(new URL("https://graph.test/v23.0/123/uploads")),
    null,
  );
  assert.equal(
    graphNodeKey(new URL("https://graph.test/v23.0/app")),
    null,
  );
});

test("an #80008 error opens the breaker, expires and recovers", async () => {
  const limits = new MetaRateLimitService(
    config({ META_RATE_LIMIT_COOLDOWN_MS: "250" }),
  );

  const open = limits.recordError("waba-1", {
    status: 400,
    code: 80008,
    message: "(#80008) too many calls",
  });

  assert.ok(open);
  assert.ok(limits.openFor("waba-1") !== null);
  assert.ok(limits.remainingMs("waba-1") > 0);
  // Other WABAs are unaffected.
  assert.equal(limits.openFor("waba-2"), null);

  await pause(350);

  assert.equal(limits.openFor("waba-1"), null);
  assert.equal(limits.remainingMs("waba-1"), 0);

  limits.recordSuccess("waba-1");
  const snapshot = limits.snapshot("waba-1");
  assert.equal(snapshot.open, false);
  assert.equal(snapshot.lastFailureAt, null);
  assert.ok(snapshot.lastSuccessAt !== null);
});

test("usage headers at 100% open the breaker with the usage cooldown", async () => {
  const limits = new MetaRateLimitService(
    config({ META_RATE_LIMIT_USAGE_COOLDOWN_MS: "200" }),
  );

  const opened = limits.recordUsage(
    "waba-1",
    {
      capturedAt: Date.now(),
      headers: {},
      peakPercent: 100,
      retryAfterMs: null,
      estimatedRegainAccessMinutes: null,
    },
    Date.now(),
  );

  assert.ok(opened);
  assert.ok(limits.openFor("waba-1") !== null);

  await pause(300);
  assert.equal(limits.openFor("waba-1"), null);
});

test("non-rate-limit errors do not open the breaker", () => {
  const limits = new MetaRateLimitService(config());

  const opened = limits.recordError("waba-1", {
    status: 400,
    code: 100,
    message: "Invalid parameter",
  });

  assert.equal(opened, null);
  assert.equal(limits.openFor("waba-1"), null);
});

test("#80008 honours a longer Meta regain estimate over the default", () => {
  const limits = new MetaRateLimitService(config());
  const now = Date.now();

  const opened = limits.recordError("waba-1", {
    status: 400,
    code: 80008,
    rateLimit: {
      capturedAt: now,
      headers: {},
      peakPercent: 100,
      retryAfterMs: 60_000,
      estimatedRegainAccessMinutes: 45,
    },
  });

  assert.ok(opened);
  const cooldown = opened.openUntil - now;
  assert.ok(cooldown >= 45 * 60_000);
  assert.ok(cooldown < 46 * 60_000);
});
