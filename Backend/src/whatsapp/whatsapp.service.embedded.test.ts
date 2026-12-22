import assert from "node:assert/strict";
import { test } from "node:test";

import { BadGatewayException, BadRequestException } from "@nestjs/common";
import type { ConfigService } from "@nestjs/config";

import type { AuthClaims } from "../auth/auth.types";
import type { SecretBox } from "../common/crypto/secret-box";
import type { PrismaService } from "../prisma/prisma.service";
import type { WorkspacesService } from "../workspaces/workspaces.service";
import type { CoexistenceStarter } from "./coexistence.starter";
import type { EmbeddedSignupDto } from "./dto/embedded-signup.dto";
import {
  MetaRequestError,
  type MetaGraph,
  type PhoneNumberDetails,
} from "./meta-graph";
import { WhatsAppService } from "./whatsapp.service";

/**
 * A coexistence finish reports the business account and nothing else, so the
 * number has to come from the account. These tests pin both halves: the single
 * number is used, and a choice between several is refused rather than guessed.
 */

const claims = { id: "user-1", email: "one@test.dev" } as AuthClaims;

function service(
  owned: string[],
  isOnBizApp = false,
  previous: Record<string, unknown> | null = null,
  overrides: {
    list?: () => Promise<string[]>;
    phone?: (id: string) => Promise<PhoneNumberDetails>;
    subscribe?: () => Promise<void>;
  } = {},
) {
  const written: Record<string, unknown>[] = [];
  const started: { onBizApp: boolean }[] = [];
  const calls = { list: 0, phone: [] as string[] };

  const prisma = {
    whatsAppAccount: {
      findUnique: async () =>
        previous
          ? {
              workspaceId: "ws-1",
              appId: "app-1",
              verifyTokenCipher: "sealed:old-token",
              status: "VERIFIED",
              ...previous,
            }
          : null,
      count: async () => 0,
      // Promotion after the upsert: nothing else is connected, so it finds no
      // default and no candidate and leaves the row as written.
      findFirst: async () => null,
      upsert: async (args: { create: Record<string, unknown> }) => {
        written.push(args.create);
        return {
          label: null,
          isDefault: true,
          appId: "app-1",
          source: "EMBEDDED_SIGNUP",
          tokenExpiresAt: null,
          lastVerifiedAt: new Date(),
          lastCheckAt: new Date(),
          failureReason: null,
          appSecretCipher: null,
          webhookVerifiedAt: new Date(),
          lastEventAt: null,
          eventCount: 0,
          ...args.create,
        };
      },
    },
  } as unknown as PrismaService;

  const meta = {
    exchangeCode: async () => "token-1",
    listBusinessPhoneNumberIds: async () => {
      calls.list += 1;
      return overrides.list ? overrides.list() : owned;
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
    getBusinessAccount: async () => ({ id: "102290129340398", name: "Dosa" }),
    ensureSubscribed: async () => {
      if (overrides.subscribe) await overrides.subscribe();
    },
    debugToken: async () => ({ isValid: true, expiresAt: 1_800_000_000 }),
  } as unknown as MetaGraph;

  const config = {
    get: (key: string) =>
      ({
        META_APP_ID: "app-1",
        META_APP_SECRET: "secret-1",
        META_ES_CONFIG_ID: "cfg-1",
      })[key],
  } as unknown as ConfigService;

  const box = {
    seal: (value: string) => `sealed:${value}`,
    open: (value: string) => value.replace("sealed:", ""),
    hint: (value: string) => `••${value.slice(-4)}`,
  } as unknown as SecretBox;

  const workspaces = {
    primaryFor: async () => ({ userId: "user-1", workspaceId: "ws-1" }),
  } as unknown as WorkspacesService;

  return {
    service: new WhatsAppService(prisma, workspaces, meta, box, config, {
      begin: async (row: { onBizApp: boolean }) => {
        started.push(row);
      },
    } as unknown as CoexistenceStarter),
    written,
    started,
    calls,
  };
}

const wabaOnly = {
  code: "0123456789abcdef",
  wabaId: "102290129340398",
} as EmbeddedSignupDto;

const fromDialog = {
  code: "0123456789abcdef",
  wabaId: "102290129340398",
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

test("a finish that names only the account connects its one number", async () => {
  const { service: whatsapp, written } = service(["109800000000000"]);

  const result = await whatsapp.connectEmbedded(claims, wabaOnly);

  assert.equal(written[0].phoneNumberId, "109800000000000");
  assert.equal(written[0].businessAccountId, "102290129340398");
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

test("an account with several numbers is refused, not guessed", async () => {
  const { service: whatsapp, written } = service([
    "109800000000000",
    "109800000000001",
  ]);

  await assert.rejects(
    () => whatsapp.connectEmbedded(claims, wabaOnly),
    BadRequestException,
  );

  assert.equal(written.length, 0);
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
