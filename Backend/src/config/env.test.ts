import assert from "node:assert/strict";
import { test } from "node:test";

import { envSchema } from "./env";

const base = {
  SUPABASE_URL: "https://example.supabase.co",
  SUPABASE_POSTGRES_URL: "postgresql://user:pass@host:6543/postgres",
  WHATSAPP_ENCRYPTION_KEY: "x".repeat(40),
};

test("a deployment with no Instagram app still boots", () => {
  const parsed = envSchema.parse(base);

  assert.equal(parsed.INSTAGRAM_APP_ID, undefined);
  assert.equal(parsed.INSTAGRAM_CONFIG_ID, undefined);
  assert.equal(parsed.INSTAGRAM_GRAPH_BASE_URL, "https://graph.facebook.com");
});

test("a blank Instagram app id is not a value", () => {
  const parsed = envSchema.parse({ ...base, INSTAGRAM_APP_ID: "" });

  assert.equal(parsed.INSTAGRAM_APP_ID, undefined);
});

test("an app id that is not numeric is rejected", () => {
  const parsed = envSchema.safeParse({ ...base, INSTAGRAM_APP_ID: "app-1" });

  assert.equal(parsed.success, false);
});

test("a configuration id that is not numeric is rejected", () => {
  const parsed = envSchema.safeParse({ ...base, INSTAGRAM_CONFIG_ID: "cfg-1" });

  assert.equal(parsed.success, false);
});

test("the WhatsApp number cap defaults to 10 and accepts a positive override", () => {
  assert.equal(envSchema.parse(base).WHATSAPP_MAX_NUMBERS_PER_WORKSPACE, 10);
  assert.equal(
    envSchema.parse({ ...base, WHATSAPP_MAX_NUMBERS_PER_WORKSPACE: "" })
      .WHATSAPP_MAX_NUMBERS_PER_WORKSPACE,
    10,
  );
  assert.equal(
    envSchema.parse({ ...base, WHATSAPP_MAX_NUMBERS_PER_WORKSPACE: "4" })
      .WHATSAPP_MAX_NUMBERS_PER_WORKSPACE,
    4,
  );
  assert.equal(
    envSchema.safeParse({ ...base, WHATSAPP_MAX_NUMBERS_PER_WORKSPACE: "0" })
      .success,
    false,
  );
});