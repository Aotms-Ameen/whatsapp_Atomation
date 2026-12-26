import assert from "node:assert/strict";
import { test } from "node:test";

import type { ConfigService } from "@nestjs/config";

import type { AuthClaims } from "../auth/auth.types";
import type { SecretBox } from "../common/crypto/secret-box";
import type { PrismaService } from "../prisma/prisma.service";
import type { WorkspacesService } from "../workspaces/workspaces.service";
import type { CoexistenceStarter } from "./coexistence.starter";
import type { ConnectWhatsAppDto } from "./dto/connect-whatsapp.dto";
import type { MetaGraph } from "./meta-graph";
import { WhatsAppService } from "./whatsapp.service";

const claims = { id: "user-1", email: "one@test.dev" } as AuthClaims;

const input = {
  accessToken: "token-12345678901234567890",
  phoneNumberId: "109800000000000",
  appSecret: "secret-1234567890abcdef",
  graphVersion: "v27.0",
  appId: "120700000000000",
  businessAccountId: "102290129340398",
} as ConnectWhatsAppDto;

function service(previous: Record<string, unknown> | null = null) {
  const upserts: Record<string, unknown>[] = [];

  const prisma = {
    whatsAppAccount: {
      findUnique: async () => previous,
      count: async () => 0,
      findFirst: async () => null,
      upsert: async (args: Record<string, unknown>) => {
        upserts.push(args);
        const create = args.create as Record<string, unknown>;
        return {
          id: "acct-1",
          label: null,
          isDefault: create.isDefault,
          source: "MANUAL",
          status: "VERIFIED",
          onBizApp: false,
          tokenExpiresAt: null,
          lastVerifiedAt: new Date(),
          lastCheckAt: new Date(),
          failureReason: null,
          webhookVerifiedAt: null,
          lastEventAt: null,
          eventCount: 0,
          ...create,
        };
      },
      update: async () => ({}),
    },
    webhookAttempt: { findFirst: async () => null },
  } as unknown as PrismaService;

  const meta = {
    getPhoneNumber: async () => ({
      id: "109800000000000",
      display_phone_number: "+91 98000 00000",
      verified_name: "Dosa",
      quality_rating: "GREEN",
      is_on_biz_app: false,
    }),
    getBusinessAccount: async () => ({ id: "102290129340398", name: "Dosa" }),
    ensureSubscribed: async () => undefined,
  } as unknown as MetaGraph;

  const box = {
    seal: (value: string) => `sealed:${value}`,
    open: (value: string) => value.replace("sealed:", ""),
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
      { get: () => undefined } as unknown as ConfigService,
      { begin: async () => undefined } as unknown as CoexistenceStarter,
    ),
    upserts,
  };
}

test("a new manual number is written with the channel identity row it hangs off", async () => {
  const { service: whatsapp, upserts } = service();

  const result = await whatsapp.connect(claims, input);

  assert.equal(result.ok, true);
  const create = upserts[0].create as Record<string, unknown>;

  // `whatsapp_accounts.id` references `channel_accounts.id`; a create without
  // the parent row is refused by Postgres before the connection is stored.
  assert.deepEqual(create.channel, {
    create: {
      workspaceId: "ws-1",
      userId: "user-1",
      channel: "WHATSAPP",
      externalId: "109800000000000",
    },
  });
  assert.deepEqual(create.user, { connect: { id: "user-1" } });
  assert.deepEqual(create.workspace, { connect: { id: "ws-1" } });
});

test("a manual reconnect marks a signup-created number as a manual connection", async () => {
  const previous = {
    workspaceId: "ws-1",
    appId: "2169660783840617",
    // Disconnect erased the old credentials, so this is a fresh start.
    verifyTokenCipher: null,
    status: "DISCONNECTED",
  };
  const { service: whatsapp, upserts } = service(previous);

  const result = await whatsapp.connect(claims, input);

  assert.equal(result.ok, true);
  const update = upserts[0].update as Record<string, unknown>;

  // Reconnecting through the form is a manual connection from here on, even
  // though the row began life through Meta's signup dialog: the verify token is
  // shown, the app secret is the one just pasted, and the next reconnect opens
  // the credentials form instead of the Facebook popup.
  assert.equal(update.source, "MANUAL");
  assert.equal(update.status, "VERIFIED");
  assert.equal(update.disconnectedAt, null);
  assert.match(String(update.verifyTokenCipher), /^sealed:wa_[0-9a-f]{32}$/);
});
