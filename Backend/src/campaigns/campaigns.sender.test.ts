import { test } from "node:test";
import assert from "node:assert/strict";

import {
  BadRequestException,
  ConflictException,
  NotFoundException,
} from "@nestjs/common";
import { AudienceSource } from "@prisma/client";

import type { AuthClaims } from "../auth/auth.types";
import type { InboxSender } from "../inbox/inbox.sender";
import type { PrismaService } from "../prisma/prisma.service";
import type { TemplatePhoto } from "../templates/template-photo";
import type { WorkspacesService } from "../workspaces/workspaces.service";
import { Deliverer } from "./campaigns.delivery";
import type { CampaignsEngine } from "./campaigns.engine";
import { CampaignsService } from "./campaigns.service";
import type { CampaignRow, SendAccount } from "./campaigns.types";
import type { CreateCampaignDto } from "./dto/create-campaign.dto";
import type { UpdateCampaignDto } from "./dto/update-campaign.dto";

/**
 * A campaign sends from one number, and a template sends on one WABA.
 *
 * These tests pin the save-time rules: a named sender must be a live number of
 * this workspace (same errors as the inbox filter), the template's WABA must
 * match the sender's, an absent sender stays unpinned for the engine to pin on
 * first send, and list/detail answer with the number each campaign uses.
 */

const WS = "ws-1";
const USER = "user-1";

const ACC_A = "11111111-1111-4111-8111-111111111111";
const ACC_B = "22222222-2222-4222-8222-222222222222";
const ACC_C = "33333333-3333-4333-8333-333333333333";
const ACC_OFF = "44444444-4444-4444-8444-444444444444";
const ACC_FOREIGN = "55555555-5555-4555-8555-555555555555";
const ACC_GONE = "66666666-6666-4666-8666-666666666666";

const TPL_A = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const TPL_B = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const TPL_LEGACY = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
const TPL_PENDING = "dddddddd-dddd-4ddd-8ddd-dddddddddddd";

const CAMPAIGN_PINNED = "aaaaaaaa-0000-4000-8000-000000000001";
const CAMPAIGN_DRAFT = "aaaaaaaa-0000-4000-8000-000000000002";
const CAMPAIGN_ORPHAN = "aaaaaaaa-0000-4000-8000-000000000003";

const claims = { id: USER, email: "owner@test.dev" } as AuthClaims;

type AccountRow = {
  id: string;
  workspaceId: string;
  label: string | null;
  isDefault: boolean;
  phoneNumberId: string;
  displayPhoneNumber: string | null;
  verifiedName: string | null;
  status: "VERIFIED" | "DISCONNECTED";
  createdAt: Date;
  businessAccountId: string;
};

type TemplateRow = {
  id: string;
  workspaceId: string;
  name: string;
  language: string;
  category: "UTILITY" | "MARKETING";
  status: "APPROVED" | "PENDING";
  businessAccountId: string | null;
  parameterFormat: "NAMED";
  components: CampaignRow["template"]["components"];
  mediaPath: null;
  updatedAt: Date;
};

type Where = Record<string, unknown>;

type Args = {
  where?: Where;
  select?: Record<string, unknown>;
  orderBy?: unknown;
  take?: number;
  data?: unknown;
  by?: string[];
};

function accounts(): AccountRow[] {
  return [
    {
      id: ACC_A,
      workspaceId: WS,
      label: "Sales",
      isDefault: true,
      phoneNumberId: "pn-a",
      displayPhoneNumber: "+91 90000 00001",
      verifiedName: "Dosa HQ",
      status: "VERIFIED",
      createdAt: new Date("2026-01-01T10:00:00.000Z"),
      businessAccountId: "waba-a",
    },
    {
      id: ACC_C,
      workspaceId: WS,
      label: null,
      isDefault: false,
      phoneNumberId: "pn-c",
      displayPhoneNumber: "+91 90000 00004",
      verifiedName: "Dosa Counter",
      status: "VERIFIED",
      createdAt: new Date("2026-01-03T10:00:00.000Z"),
      businessAccountId: "waba-a",
    },
    {
      id: ACC_B,
      workspaceId: WS,
      label: "Branch",
      isDefault: false,
      phoneNumberId: "pn-b",
      displayPhoneNumber: "+91 90000 00002",
      verifiedName: "Dosa Branch",
      status: "VERIFIED",
      createdAt: new Date("2026-02-01T10:00:00.000Z"),
      businessAccountId: "waba-b",
    },
    {
      id: ACC_OFF,
      workspaceId: WS,
      label: "Old counter",
      isDefault: false,
      phoneNumberId: "pn-off",
      displayPhoneNumber: "+91 90000 00003",
      verifiedName: "Dosa Old",
      status: "DISCONNECTED",
      createdAt: new Date("2026-03-01T10:00:00.000Z"),
      businessAccountId: "waba-a",
    },
    {
      id: ACC_FOREIGN,
      workspaceId: "ws-2",
      label: "Other tenant",
      isDefault: true,
      phoneNumberId: "pn-x",
      displayPhoneNumber: "+91 90000 00009",
      verifiedName: "Other HQ",
      status: "VERIFIED",
      createdAt: new Date("2026-01-01T10:00:00.000Z"),
      businessAccountId: "waba-x",
    },
  ];
}

function templates(): TemplateRow[] {
  const body = [{ type: "BODY", text: "Hello" }];

  return [
    {
      id: TPL_A,
      workspaceId: WS,
      name: "order_update",
      language: "en",
      category: "UTILITY",
      status: "APPROVED",
      businessAccountId: "waba-a",
      parameterFormat: "NAMED",
      components: body,
      mediaPath: null,
      updatedAt: new Date("2026-11-01T10:00:00.000Z"),
    },
    {
      id: TPL_B,
      workspaceId: WS,
      name: "branch_offer",
      language: "en",
      category: "UTILITY",
      status: "APPROVED",
      businessAccountId: "waba-b",
      parameterFormat: "NAMED",
      components: body,
      mediaPath: null,
      updatedAt: new Date("2026-11-02T10:00:00.000Z"),
    },
    {
      id: TPL_LEGACY,
      workspaceId: WS,
      name: "legacy_hello",
      language: "en",
      category: "UTILITY",
      status: "APPROVED",
      businessAccountId: null,
      parameterFormat: "NAMED",
      components: body,
      mediaPath: null,
      updatedAt: new Date("2026-11-03T10:00:00.000Z"),
    },
    {
      id: TPL_PENDING,
      workspaceId: WS,
      name: "draft_update",
      language: "en",
      category: "UTILITY",
      status: "PENDING",
      businessAccountId: "waba-a",
      parameterFormat: "NAMED",
      components: body,
      mediaPath: null,
      updatedAt: new Date("2026-11-04T10:00:00.000Z"),
    },
  ];
}

function campaignRow(
  overrides: Partial<CampaignRow> & { templateId?: string } = {},
): CampaignRow {
  const { templateId, ...rest } = overrides;
  const template = templates().find((row) => row.id === (templateId ?? TPL_A))!;

  return {
    id: CAMPAIGN_PINNED,
    workspaceId: WS,
    whatsappAccountId: null,
    name: "Diwali offer",
    status: "DRAFT",
    templateName: template.name,
    templateLanguage: template.language,
    templateCategory: template.category,
    audienceSource: AudienceSource.SEGMENT,
    audienceTags: [],
    variables: {},
    buttonUrls: {},
    optInConfirmed: false,
    scheduledAt: null,
    startedAt: null,
    completedAt: null,
    pausedAt: null,
    totalCount: 0,
    sentCount: 0,
    failedCount: 0,
    skippedCount: 0,
    createdAt: new Date("2026-11-01T10:00:00.000Z"),
    template: {
      id: template.id,
      name: template.name,
      language: template.language,
      category: template.category,
      businessAccountId: template.businessAccountId,
      components: template.components,
      parameterFormat: template.parameterFormat,
      mediaPath: template.mediaPath,
    },
    ...rest,
  };
}

/** The slice of Prisma's where semantics these tests exercise. */
function matchesWhere<T extends object>(row: T, where: Where): boolean {
  const fields = row as unknown as Record<string, unknown>;

  for (const [key, expected] of Object.entries(where)) {
    if (expected === undefined) continue;

    const condition =
      expected !== null && typeof expected === "object" && !Array.isArray(expected)
        ? (expected as Record<string, unknown>)
        : null;

    if (condition && "not" in condition) {
      if (fields[key] === condition.not) return false;
      continue;
    }

    if (condition && Array.isArray(condition.in)) {
      if (!condition.in.includes(fields[key])) return false;
      continue;
    }

    if (fields[key] !== expected) return false;
  }

  return true;
}

function pick(
  row: object,
  select: Record<string, unknown> | undefined,
): Record<string, unknown> {
  if (!select) return { ...row };

  const fields = row as Record<string, unknown>;
  const out: Record<string, unknown> = {};

  for (const [key, wanted] of Object.entries(select)) {
    if (!wanted) continue;

    if (
      wanted !== null &&
      typeof wanted === "object" &&
      "select" in (wanted as object)
    ) {
      const nested = (wanted as { select: Record<string, unknown> }).select;
      const value = fields[key];
      out[key] =
        value && typeof value === "object"
          ? pick(value as object, nested)
          : value;
      continue;
    }

    out[key] = fields[key];
  }

  return out;
}

function sortAccounts(rows: AccountRow[]): AccountRow[] {
  return [...rows].sort(
    (a, b) =>
      Number(b.isDefault) - Number(a.isDefault) ||
      a.createdAt.getTime() - b.createdAt.getTime(),
  );
}

function bodyOf(err: unknown): { code?: unknown; message?: unknown } {
  return (err as { getResponse(): Record<string, unknown> }).getResponse();
}

function setup(
  options: {
    accounts?: AccountRow[];
    campaigns?: CampaignRow[];
  } = {},
) {
  const accountRows = options.accounts ?? accounts();
  const templateRows = templates();
  const campaignRows = [...(options.campaigns ?? [])];

  const createdCampaigns: Record<string, unknown>[] = [];
  const updatedCampaigns: { where: Where; data: Record<string, unknown> }[] = [];
  const accountFindMany: Args[] = [];
  const accountFindFirst: Args[] = [];

  const prisma = {
    whatsAppAccount: {
      findMany: async (args: Args) => {
        accountFindMany.push(args);
        return accountRows
          .filter((row) => matchesWhere(row, args.where ?? {}))
          .map((row) => pick(row, args.select));
      },
      findFirst: async (args: Args) => {
        accountFindFirst.push(args);
        const matched = accountRows.filter((row) =>
          matchesWhere(row, args.where ?? {}),
        );
        const sorted = args.orderBy ? sortAccounts(matched) : matched;
        const row = sorted[0];
        return row ? pick(row, args.select) : null;
      },
    },
    messageTemplate: {
      findMany: async (args: Args) => {
        return templateRows
          .filter((row) => matchesWhere(row, args.where ?? {}))
          .map((row) => pick(row, args.select));
      },
      findFirst: async (args: Args) => {
        const row = templateRows.find((candidate) =>
          matchesWhere(candidate, args.where ?? {}),
        );
        return row ? pick(row, args.select) : null;
      },
    },
    campaign: {
      findMany: async (args: Args) => {
        const matched = campaignRows
          .filter((row) => matchesWhere(row, args.where ?? {}))
          .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
        return matched
          .slice(0, args.take ?? matched.length)
          .map((row) => pick(row, args.select));
      },
      findFirst: async (args: Args) => {
        const row = campaignRows.find((candidate) =>
          matchesWhere(candidate, args.where ?? {}),
        );
        return row ? pick(row, args.select) : null;
      },
      create: async (args: Args) => {
        const data = args.data as Record<string, unknown>;
        createdCampaigns.push(data);
        const template = templateRows.find(
          (row) => row.id === (data.templateId as string),
        )!;
        const row = campaignRow({
          id: `campaign-${campaignRows.length + 1}`,
          templateId: template.id,
          whatsappAccountId:
            (data.whatsappAccountId as string | null | undefined) ?? null,
          name: data.name as string,
          status: (data.status as CampaignRow["status"] | undefined) ?? "DRAFT",
          audienceSource: data.audienceSource as CampaignRow["audienceSource"],
          audienceTags: (data.audienceTags as string[]) ?? [],
          variables: data.variables as CampaignRow["variables"],
          buttonUrls: data.buttonUrls as CampaignRow["buttonUrls"],
          optInConfirmed: Boolean(data.optInConfirmed),
          scheduledAt: (data.scheduledAt as Date | undefined) ?? null,
        });
        campaignRows.push(row);
        return pick(row, args.select);
      },
      update: async (args: Args) => {
        const data = (args.data ?? {}) as Record<string, unknown>;
        updatedCampaigns.push({ where: args.where ?? {}, data });
        const index = campaignRows.findIndex((row) =>
          matchesWhere(row, args.where ?? {}),
        );
        const current = campaignRows[index];
        if (!current) throw new Error("campaign not found in fixture");
        const next = { ...current, ...data } as CampaignRow;
        campaignRows[index] = next;
        return pick(next, args.select);
      },
    },
    campaignRecipient: {
      findMany: async () => [],
      count: async () => 0,
    },
    message: {
      groupBy: async () => [],
    },
    $queryRaw: async () => [{ tag: "VIP" }, { tag: "Repeat" }],
  } as unknown as PrismaService;

  const workspaces = {
    primaryFor: async () => ({ workspaceId: WS, userId: USER, role: "OWNER" }),
  } as unknown as WorkspacesService;

  const engine = {} as unknown as CampaignsEngine;
  const deliverer = {} as unknown as Deliverer;

  return {
    service: new CampaignsService(prisma, workspaces, engine, deliverer),
    createdCampaigns,
    updatedCampaigns,
    accountFindMany,
    accountFindFirst,
  };
}

function createDto(overrides: Partial<CreateCampaignDto> = {}): CreateCampaignDto {
  return {
    name: "Branch launch",
    templateId: TPL_A,
    audienceSource: AudienceSource.SEGMENT,
    audienceTags: [],
    variables: {},
    buttonUrls: {},
    optInConfirmed: false,
    ...overrides,
  };
}

/* ------------------------------------------------------------------ */
/* GET /v1/campaigns/options                                           */
/* ------------------------------------------------------------------ */

test("options returns approved templates with the WABA each belongs to", async () => {
  const { service } = setup();

  const result = await service.options(claims);
  const byId = new Map(result.templates.map((row) => [row.id, row]));

  assert.equal(byId.get(TPL_A)?.businessAccountId, "waba-a");
  assert.equal(byId.get(TPL_B)?.businessAccountId, "waba-b");
  assert.equal(byId.get(TPL_LEGACY)?.businessAccountId, null);
  // Pending templates never reach the picker.
  assert.equal(byId.has(TPL_PENDING), false);
  assert.equal(result.channel.connected, true);
  assert.equal(result.channel.phoneNumberId, "pn-a");
});

/* ------------------------------------------------------------------ */
/* POST /v1/campaigns                                                  */
/* ------------------------------------------------------------------ */

test("create with a named sender on the template's WABA pins that number", async () => {
  const { service, createdCampaigns } = setup();

  const result = await service.create(
    claims,
    createDto({ templateId: TPL_B, whatsappAccountId: ACC_B }),
  );

  assert.equal(result.campaign.whatsappAccountId, ACC_B);
  assert.deepEqual(result.campaign.sender, {
    id: ACC_B,
    label: "Branch",
    displayPhoneNumber: "+91 90000 00002",
    verifiedName: "Dosa Branch",
    status: "VERIFIED",
  });
  assert.equal(createdCampaigns[0]?.whatsappAccountId, ACC_B);
});

test("create accepts a non-default number on the same WABA as the template", async () => {
  const { service, createdCampaigns } = setup();

  const result = await service.create(
    claims,
    createDto({ templateId: TPL_A, whatsappAccountId: ACC_C }),
  );

  assert.equal(result.campaign.whatsappAccountId, ACC_C);
  assert.equal(result.campaign.sender?.id, ACC_C);
  assert.equal(createdCampaigns[0]?.whatsappAccountId, ACC_C);
});

test("create without a sender stays unpinned and answers with the default", async () => {
  const { service, createdCampaigns } = setup();

  const result = await service.create(claims, createDto({ templateId: TPL_A }));

  assert.equal(result.campaign.whatsappAccountId, null);
  assert.equal(result.campaign.sender?.id, ACC_A);
  assert.equal("whatsappAccountId" in (createdCampaigns[0] ?? {}), false);
});

test("create refuses a template from another WABA before writing anything", async () => {
  const { service, createdCampaigns } = setup();

  await assert.rejects(
    () => service.create(claims, createDto({ templateId: TPL_A, whatsappAccountId: ACC_B })),
    (err: unknown) => {
      assert.ok(err instanceof ConflictException);
      assert.equal(bodyOf(err).code, "TEMPLATE_WRONG_WABA");
      return true;
    },
  );
  assert.equal(createdCampaigns.length, 0);
});

test("create validates an unpinned campaign against the default number's WABA", async () => {
  const { service } = setup();

  // The default (ACC_A) is on waba-a; TPL_B belongs to waba-b.
  await assert.rejects(
    () => service.create(claims, createDto({ templateId: TPL_B })),
    (err: unknown) => {
      assert.ok(err instanceof ConflictException);
      assert.equal(bodyOf(err).code, "TEMPLATE_WRONG_WABA");
      return true;
    },
  );
});

test("a legacy template without a WABA belongs to the default number's WABA", async () => {
  const { service } = setup();

  const defaulted = await service.create(
    claims,
    createDto({ templateId: TPL_LEGACY }),
  );
  assert.equal(defaulted.campaign.sender?.id, ACC_A);

  // Another number on the default's WABA still carries legacy templates.
  const sameWaba = await service.create(
    claims,
    createDto({ templateId: TPL_LEGACY, whatsappAccountId: ACC_C }),
  );
  assert.equal(sameWaba.campaign.whatsappAccountId, ACC_C);

  // A number on a different WABA does not.
  await assert.rejects(
    () =>
      service.create(
        claims,
        createDto({ templateId: TPL_LEGACY, whatsappAccountId: ACC_B }),
      ),
    (err: unknown) => {
      assert.ok(err instanceof ConflictException);
      assert.equal(bodyOf(err).code, "TEMPLATE_WRONG_WABA");
      return true;
    },
  );
});

test("create refuses a malformed, foreign, or disconnected sender", async () => {
  const { service, createdCampaigns } = setup();

  await assert.rejects(
    () =>
      service.create(
        claims,
        createDto({ templateId: TPL_A, whatsappAccountId: "not-a-uuid" }),
      ),
    (err: unknown) => err instanceof BadRequestException && /Unknown number filter/.test(err.message),
  );

  await assert.rejects(
    () =>
      service.create(
        claims,
        createDto({ templateId: TPL_A, whatsappAccountId: ACC_FOREIGN }),
      ),
    (err: unknown) => {
      assert.ok(err instanceof NotFoundException);
      assert.equal(bodyOf(err).code, "NUMBER_MISSING");
      return true;
    },
  );

  await assert.rejects(
    () =>
      service.create(
        claims,
        createDto({ templateId: TPL_A, whatsappAccountId: ACC_OFF }),
      ),
    (err: unknown) => {
      assert.ok(err instanceof BadRequestException);
      assert.equal(bodyOf(err).code, "NUMBER_DISCONNECTED");
      return true;
    },
  );

  assert.equal(createdCampaigns.length, 0);
});

test("create without a sender needs a live number to exist", async () => {
  const { service, createdCampaigns } = setup({
    accounts: accounts().filter(
      (row) => row.workspaceId !== WS || row.status === "DISCONNECTED",
    ),
  });

  await assert.rejects(
    () => service.create(claims, createDto({ templateId: TPL_A })),
    (err: unknown) => {
      assert.ok(err instanceof ConflictException);
      assert.equal(bodyOf(err).code, "NO_CHANNEL");
      return true;
    },
  );
  assert.equal(createdCampaigns.length, 0);
});

/* ------------------------------------------------------------------ */
/* PATCH /v1/campaigns/:id                                             */
/* ------------------------------------------------------------------ */

test("update moves a draft to another live number on the template's WABA", async () => {
  const { service, updatedCampaigns } = setup({
    campaigns: [
      campaignRow({
        id: CAMPAIGN_PINNED,
        templateId: TPL_A,
        whatsappAccountId: ACC_A,
      }),
    ],
  });

  const result = await service.update(claims, CAMPAIGN_PINNED, {
    whatsappAccountId: ACC_C,
  });

  assert.equal(result.campaign.whatsappAccountId, ACC_C);
  assert.equal(result.campaign.sender?.id, ACC_C);
  assert.equal(updatedCampaigns[0]?.data.whatsappAccountId, ACC_C);
});

test("update refuses a sender on another WABA and changes nothing", async () => {
  const { service, updatedCampaigns } = setup({
    campaigns: [
      campaignRow({
        id: CAMPAIGN_PINNED,
        templateId: TPL_A,
        whatsappAccountId: ACC_A,
      }),
    ],
  });

  await assert.rejects(
    () => service.update(claims, CAMPAIGN_PINNED, { whatsappAccountId: ACC_B }),
    (err: unknown) => {
      assert.ok(err instanceof ConflictException);
      assert.equal(bodyOf(err).code, "TEMPLATE_WRONG_WABA");
      return true;
    },
  );
  assert.equal(updatedCampaigns.length, 0);
});

test("update without a sender leaves the pin untouched and still answers with it", async () => {
  const { service, updatedCampaigns } = setup({
    campaigns: [
      campaignRow({
        id: CAMPAIGN_PINNED,
        templateId: TPL_B,
        whatsappAccountId: ACC_B,
      }),
    ],
  });

  const result = await service.update(claims, CAMPAIGN_PINNED, {
    name: "Branch launch, renamed",
  } satisfies UpdateCampaignDto);

  assert.equal(result.campaign.whatsappAccountId, ACC_B);
  assert.equal(result.campaign.sender?.id, ACC_B);
  assert.equal("whatsappAccountId" in (updatedCampaigns[0]?.data ?? {}), false);
});

/* ------------------------------------------------------------------ */
/* GET /v1/campaigns and GET /v1/campaigns/:id                         */
/* ------------------------------------------------------------------ */

test("list answers each campaign with its pinned sender, the default for a draft, and null facts for a missing row", async () => {
  const { service, accountFindMany, accountFindFirst } = setup({
    campaigns: [
      campaignRow({
        id: CAMPAIGN_PINNED,
        templateId: TPL_B,
        whatsappAccountId: ACC_B,
        createdAt: new Date("2026-11-03T10:00:00.000Z"),
      }),
      campaignRow({
        id: CAMPAIGN_DRAFT,
        templateId: TPL_A,
        whatsappAccountId: null,
        createdAt: new Date("2026-11-02T10:00:00.000Z"),
      }),
      campaignRow({
        id: CAMPAIGN_ORPHAN,
        templateId: TPL_A,
        whatsappAccountId: ACC_GONE,
        createdAt: new Date("2026-11-01T10:00:00.000Z"),
      }),
    ],
  });

  const result = await service.list(claims, {});
  const byId = new Map(result.campaigns.map((row) => [row.id, row]));

  assert.equal(byId.get(CAMPAIGN_PINNED)?.whatsappAccountId, ACC_B);
  assert.equal(byId.get(CAMPAIGN_PINNED)?.sender?.id, ACC_B);
  assert.equal(byId.get(CAMPAIGN_PINNED)?.sender?.verifiedName, "Dosa Branch");

  // Unpinned drafts answer with the default: the number the engine will pin.
  assert.equal(byId.get(CAMPAIGN_DRAFT)?.whatsappAccountId, null);
  assert.equal(byId.get(CAMPAIGN_DRAFT)?.sender?.id, ACC_A);

  // A pinned row whose account is gone keeps the id without inventing facts.
  assert.equal(byId.get(CAMPAIGN_ORPHAN)?.whatsappAccountId, ACC_GONE);
  assert.deepEqual(byId.get(CAMPAIGN_ORPHAN)?.sender, {
    id: ACC_GONE,
    label: null,
    displayPhoneNumber: null,
    verifiedName: null,
    status: null,
  });

  // One batched account query plus one default lookup for the unpinned row.
  assert.equal(accountFindMany.length, 1);
  assert.deepEqual(accountFindMany[0]?.where, {
    workspaceId: WS,
    id: { in: [ACC_B, ACC_GONE] },
  });
  assert.equal(accountFindFirst.length, 1);
  assert.deepEqual(accountFindFirst[0]?.where, {
    workspaceId: WS,
    status: { not: "DISCONNECTED" },
  });
});

test("list of only pinned campaigns never asks for the default number", async () => {
  const { service, accountFindFirst } = setup({
    campaigns: [
      campaignRow({ id: CAMPAIGN_PINNED, whatsappAccountId: ACC_B, templateId: TPL_B }),
    ],
  });

  await service.list(claims, {});

  assert.equal(accountFindFirst.length, 0);
});

test("detail carries the same sender the list shows", async () => {
  const { service } = setup({
    campaigns: [
      campaignRow({ id: CAMPAIGN_DRAFT, templateId: TPL_A, whatsappAccountId: null }),
    ],
  });

  const result = await service.detail(claims, CAMPAIGN_DRAFT);

  assert.equal(result.campaign.sender?.id, ACC_A);
  assert.equal(result.campaign.sender?.displayPhoneNumber, "+91 90000 00001");
  assert.deepEqual(result.recipients, { items: [], nextCursor: null });
});

/* ------------------------------------------------------------------ */
/* Deliverer                                                           */
/* ------------------------------------------------------------------ */

test("Deliverer refuses a send when the sender WABA differs, before any side effect", async () => {
  const touched: string[] = [];

  const prisma = {
    contact: {
      findFirstOrThrow: async () => {
        touched.push("contact");
        return { id: "contact-1", profileName: "Asha", waId: "919900000001" };
      },
    },
    conversation: {
      upsert: async () => {
        touched.push("conversation");
        return { id: "chat-1" };
      },
    },
  } as unknown as PrismaService;

  const sender = {
    template: async () => {
      touched.push("template");
      return { id: "msg-1" };
    },
  } as unknown as InboxSender;

  const photos = { linkOf: async () => null } as unknown as TemplatePhoto;
  const deliverer = new Deliverer(prisma, sender, photos);

  const campaign = campaignRow({ templateId: TPL_A });
  const account: SendAccount = {
    id: ACC_B,
    phoneNumberId: "pn-b",
    businessAccountId: "waba-b",
    graphVersion: "v23.0",
    accessTokenCipher: "cipher-b",
  };

  await assert.rejects(
    () =>
      deliverer.send({
        campaign,
        recipient: { contactId: "contact-1", waId: "919900000001" },
        account,
      }),
    (err: unknown) => {
      assert.ok(err instanceof ConflictException);
      assert.equal(bodyOf(err).code, "TEMPLATE_WRONG_WABA");
      return true;
    },
  );
  assert.deepEqual(touched, []);
});

test("Deliverer sends when the sender WABA matches the template's", async () => {
  const sent: Record<string, unknown>[] = [];

  const prisma = {
    contact: {
      findFirstOrThrow: async () => ({
        id: "contact-1",
        profileName: "Asha",
        waId: "919900000001",
      }),
    },
    conversation: {
      upsert: async () => ({ id: "chat-1" }),
    },
  } as unknown as PrismaService;

  const sender = {
    template: async (input: Record<string, unknown>) => {
      sent.push(input);
      return { id: "msg-1" };
    },
  } as unknown as InboxSender;

  const photos = { linkOf: async () => null } as unknown as TemplatePhoto;
  const deliverer = new Deliverer(prisma, sender, photos);

  const campaign = campaignRow({ templateId: TPL_A });
  const account: SendAccount = {
    id: ACC_A,
    phoneNumberId: "pn-a",
    businessAccountId: "waba-a",
    graphVersion: "v23.0",
    accessTokenCipher: "cipher-a",
  };

  const result = await deliverer.send({
    campaign,
    recipient: { contactId: "contact-1", waId: "919900000001" },
    account,
  });

  assert.equal(result.messageId, "msg-1");
  assert.equal(sent.length, 1);
  const sentAccount = sent[0]?.account as { phoneNumberId?: string } | undefined;
  assert.equal(sentAccount?.phoneNumberId, "pn-a");
});
