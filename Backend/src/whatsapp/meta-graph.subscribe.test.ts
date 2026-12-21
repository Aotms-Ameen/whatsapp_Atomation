import assert from "node:assert/strict";
import { afterEach, test } from "node:test";

import type { ConfigService } from "@nestjs/config";

import { MetaGraph } from "./meta-graph";

/**
 * Subscribing again without an address erases the one the account already has,
 * which is how AOTMS's CRM receives its messages. So: never twice.
 */

const realFetch = globalThis.fetch;

afterEach(() => {
  globalThis.fetch = realFetch;
});

const graph = () =>
  new MetaGraph({
    get: (key: string) => (key === "META_GRAPH_BASE_URL" ? "https://graph.test" : undefined),
  } as unknown as ConfigService);

function meta(apps: string[], tokenApp = "app-1", listStatus = 200) {
  const calls: string[] = [];

  globalThis.fetch = (async (url: string | URL, init: RequestInit) => {
    const { pathname } = new URL(String(url));
    calls.push(`${init.method} ${pathname}`);
    const json = (body: unknown, status = 200) =>
      new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

    if (pathname.endsWith("/app")) return json({ id: tokenApp });
    if (init.method === "POST") return json({ success: true });
    if (listStatus !== 200) return json({ error: { message: "no", code: 200 } }, listStatus);
    return json({
      data: apps.map((id) => ({
        whatsapp_business_api_data: { id, name: id },
        override_callback_uri: "https://crm.test/hook",
      })),
    });
  }) as typeof fetch;

  return calls;
}

const input = { version: "v27.0", businessAccountId: "22", token: "tok" };
const post = "POST /v27.0/22/subscribed_apps";

test("an app that is already subscribed is left alone, with its address", async () => {
  const calls = meta(["app-1", "other"]);
  await graph().ensureSubscribed({ ...input, appId: "app-1" });
  assert.equal(calls.includes(post), false);
});

test("without an app id, the token's own app is checked", async () => {
  const calls = meta(["app-1"]);
  await graph().ensureSubscribed(input);
  assert.equal(calls.includes(post), false);
});

test("a new account is subscribed", async () => {
  const calls = meta([]);
  await graph().ensureSubscribed({ ...input, appId: "app-1" });
  assert.equal(calls.includes(post), true);
});

test("another app's subscription does not count as ours", async () => {
  const calls = meta(["other"]);
  await graph().ensureSubscribed({ ...input, appId: "app-1" });
  assert.equal(calls.includes(post), true);
});

test("an unreadable list changes nothing", async () => {
  const calls = meta(["app-1"], "app-1", 403);
  await assert.rejects(graph().ensureSubscribed({ ...input, appId: "app-1" }));
  assert.equal(calls.includes(post), false);
});
