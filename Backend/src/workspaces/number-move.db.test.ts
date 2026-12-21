import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test } from "node:test";
import { PrismaClient } from "@prisma/client";

import type { AuthClaims } from "../auth/auth.types";
import { AOTMS_NUMBER } from "./number-move";
import { NumberMoveService } from "./number-move.service";
import { WorkspacesService } from "./workspaces.service";

/**
 * Runs the real statement on a real, disposable Postgres holding this repo's
 * schema: `TEST_DATABASE_URL=… npm test`. Skipped without one.
 * It empties every table first, so it only ever accepts a local address.
 */
const url = process.env.TEST_DATABASE_URL;
const local = Boolean(url && ["localhost", "127.0.0.1"].includes(new URL(url).hostname));

async function world(prisma: PrismaClient) {
  await prisma.$executeRawUnsafe("TRUNCATE users, workspaces, whatsapp_accounts, channel_accounts, agent_runs, number_moves CASCADE");
  const [owner, staff, outsider] = await Promise.all(
    ["owner", "staff", "outsider"].map((name) =>
      prisma.user.create({ data: { id: randomUUID(), email: `${name}@example.test` } })),
  );
  const space = (name: string, ownerId: string, extra: string[] = []) =>
    prisma.workspace.create({
      data: {
        name, slug: name, ownerId,
        members: { create: [{ userId: ownerId, role: "OWNER" as const }, ...extra.map((userId) => ({ userId, role: "AGENT" as const }))] },
      },
    });
  const home = await space("home", owner!.id, [staff!.id]);
  const old = await space("old", outsider!.id, [staff!.id]);
  const client = await space("client", outsider!.id);

  const number = async (workspaceId: string, phoneNumberId: string, display: string, isDefault = true) => {
    const id = randomUUID();
    await prisma.channelAccount.create({
      data: { id, workspaceId, userId: outsider!.id, channel: "WHATSAPP", externalId: phoneNumberId },
    });
    return prisma.whatsAppAccount.create({
      data: {
        id, workspaceId, userId: outsider!.id, phoneNumberId, businessAccountId: "1",
        graphVersion: "v1", displayPhoneNumber: display, isDefault, accessTokenCipher: "kept",
      },
    });
  };
  const chat = async (workspaceId: string, accountId: string, waId: string, options: { contactId?: string; agentId?: string; assignee?: string } = {}) => {
    const contactId = options.contactId ??
      (await prisma.contact.create({ data: { workspaceId, waId, profileName: `name ${waId}` } })).id;
    return prisma.conversation.create({
      data: {
        workspaceId, accountId, contactId, agentId: options.agentId, assignedToUserId: options.assignee,
        messages: { create: [1, 2].map((n) => ({ workspaceId, direction: "INBOUND" as const, body: `m${n}` })) },
      },
    });
  };

  const ours = await number(old.id, AOTMS_NUMBER.phoneNumberId, "+91 80199 74443");
  const second = await number(old.id, "2222", "+91 90000 00000", false);
  const theirs = await number(client.id, "3333", "+91 91111 11111");
  const agent = await prisma.agent.create({
    data: {
      workspaceId: old.id, channelAccountId: ours.id, name: "bot", systemPrompt: "p", isActive: true,
      botFlow: { create: { workspaceId: old.id, data: {} } },
    },
  });
  await prisma.agentRun.create({ data: { workspaceId: old.id, agentId: agent.id, status: "QUEUED" } });

  // plain · already known at home · in a campaign · also on the second number
  const plain = await chat(old.id, ours.id, "1001", { agentId: agent.id, assignee: outsider!.id });
  const known = await chat(old.id, ours.id, "1002", { assignee: staff!.id });
  const knownHome = await prisma.contact.create({ data: { workspaceId: home.id, waId: "1002", tags: ["keep"] } });
  const inCampaign = await chat(old.id, ours.id, "1003");
  const both = await chat(old.id, ours.id, "1004");
  const other = await chat(old.id, second.id, "1004", { contactId: both.contactId });
  const imported = await prisma.contact.create({ data: { workspaceId: old.id, waId: "1005" } });
  const clientChat = await chat(client.id, theirs.id, "1001");

  await prisma.followUpTask.create({
    data: { workspaceId: old.id, conversationId: plain.id, assignedToUserId: outsider!.id, title: "call" },
  });
  await prisma.leadAlert.create({
    data: { workspaceId: old.id, conversationId: plain.id, recipientPhone: "1", kind: "price" },
  });
  const template = await prisma.messageTemplate.create({
    data: { workspaceId: old.id, name: "t", language: "en", category: "UTILITY", components: [] },
  });
  const campaign = await prisma.campaign.create({
    data: {
      workspaceId: old.id, name: "c", status: "COMPLETED", templateId: template.id, templateName: "t",
      templateLanguage: "en", templateCategory: "UTILITY", whatsappAccountId: ours.id,
      recipients: { create: { contactId: inCampaign.contactId, waId: "1003" } },
    },
  });

  const config = { get: (key: string) => (key === "AOTMS_WORKSPACE_ID" ? home.id : undefined) };
  const as = (userId: string) => {
    const users = { syncFromClaims: async () => ({ id: userId }) };
    const workspaces = new WorkspacesService(prisma as never, users as never, config as never);
    return new NumberMoveService(prisma as never, workspaces);
  };
  return {
    owner: owner!, staff: staff!, outsider: outsider!, home, old, client, ours, second, theirs, agent,
    plain, known, knownHome, inCampaign, both, other, imported, clientChat, campaign, as,
  };
}

/** Every table, so "nothing changed" means nothing. */
async function snapshot(prisma: PrismaClient) {
  const tables = [
    "whatsapp_accounts", "channel_accounts", "contacts", "conversations", "messages", "agents", "bot_flows",
    "agent_runs", "follow_up_tasks", "lead_alerts", "campaigns", "campaign_recipients", "message_templates",
  ];
  const out: Record<string, string> = {};
  for (const table of tables) {
    const rows = await prisma.$queryRawUnsafe<{ t: string }[]>(`SELECT x::text AS t FROM ${table} x ORDER BY 1`);
    out[table] = rows.map((row) => row.t).join("\n");
  }
  return out;
}

const claims = {} as AuthClaims;

test("moving the number on a real database", { skip: !local }, async (t) => {
  const prisma = new PrismaClient({ datasources: { db: { url: url! } } });
  t.after(() => prisma.$disconnect());

  await t.test("the preview counts and changes nothing", async () => {
    const w = await world(prisma);
    const before = await snapshot(prisma);
    assert.deepEqual(await w.as(w.owner.id).preview(claims), {
      state: "ready", number: "+91 80199 74443", name: null, connected: true,
      from: { id: w.old.id, name: "old" },
      chats: 4, messages: 8, chatbots: 1, members: 2, membersOutside: 1, undo: null,
    });
    assert.deepEqual(await snapshot(prisma), before);
  });

  await t.test("everything on the number moves and nothing is lost", async () => {
    const w = await world(prisma);
    const contactsBefore = await prisma.contact.count();
    const view = await w.as(w.owner.id).move(claims, w.old.id);
    assert.equal(view.state, "here");
    assert.deepEqual([view.chats, view.messages], [4, 8]);

    const account = await prisma.whatsAppAccount.findUniqueOrThrow({ where: { id: w.ours.id } });
    assert.deepEqual(
      [account.workspaceId, account.userId, account.isDefault, account.accessTokenCipher],
      [w.home.id, w.owner.id, true, "kept"],
    );
    assert.equal((await prisma.channelAccount.findUniqueOrThrow({ where: { id: w.ours.id } })).workspaceId, w.home.id);
    // The old workspace still has a number to answer from.
    assert.equal((await prisma.whatsAppAccount.findUniqueOrThrow({ where: { id: w.second.id } })).isDefault, true);

    const chats = await prisma.conversation.findMany({ where: { accountId: w.ours.id }, include: { contact: true, messages: true } });
    assert.ok(chats.every((c) => c.workspaceId === w.home.id && c.contact.workspaceId === w.home.id));
    assert.ok(chats.every((c) => c.messages.length === 2 && c.messages.every((m) => m.workspaceId === w.home.id)));
    const by = (id: string) => chats.find((c) => c.id === id)!;
    assert.equal(by(w.plain.id).contactId, w.plain.contactId);
    assert.equal(by(w.plain.id).assignedToUserId, null);
    assert.equal(by(w.known.id).contactId, w.knownHome.id);
    assert.equal(by(w.known.id).assignedToUserId, w.staff.id);
    assert.deepEqual(by(w.known.id).contact.tags, ["keep"]);
    assert.equal(by(w.inCampaign.id).contact.waId, "1003");
    assert.notEqual(by(w.inCampaign.id).contactId, w.inCampaign.contactId);

    // Two people had to be copied; nobody was removed.
    assert.equal(await prisma.contact.count(), contactsBefore + 2);
    const agent = await prisma.agent.findUniqueOrThrow({ where: { id: w.agent.id }, include: { botFlow: true, runs: true } });
    assert.deepEqual([agent.workspaceId, agent.isActive, agent.botFlow!.workspaceId, agent.runs[0]!.status],
      [w.home.id, false, w.home.id, "SKIPPED"]);
    const task = await prisma.followUpTask.findFirstOrThrow();
    assert.deepEqual([task.workspaceId, task.assignedToUserId], [w.home.id, null]);
    assert.equal((await prisma.leadAlert.findFirstOrThrow()).workspaceId, w.home.id);
  });

  await t.test("other numbers, campaigns and clients are untouched", async () => {
    const w = await world(prisma);
    const read = async () => ({
      client: await prisma.workspace.findUniqueOrThrow({
        where: { id: w.client.id },
        include: { whatsapp: true, contacts: true, conversations: { include: { messages: true } } },
      }),
      other: await prisma.conversation.findUniqueOrThrow({ where: { id: w.other.id }, include: { contact: true, messages: true } }),
      campaign: await prisma.campaign.findUniqueOrThrow({ where: { id: w.campaign.id }, include: { recipients: { include: { contact: true } } } }),
      imported: await prisma.contact.findUniqueOrThrow({ where: { id: w.imported.id } }),
    });
    const before = await read();
    await w.as(w.owner.id).move(claims, w.old.id);
    assert.deepEqual(await read(), before);
  });

  await t.test("only AOTMS's recorded owner may look or move", async () => {
    const w = await world(prisma);
    const before = await snapshot(prisma);
    for (const user of [w.staff, w.outsider]) {
      await assert.rejects(w.as(user.id).preview(claims), /Only the AOTMS workspace owner/);
      await assert.rejects(w.as(user.id).move(claims, w.old.id), /Only the AOTMS workspace owner/);
    }
    assert.deepEqual(await snapshot(prisma), before);
  });

  await t.test("a stale page, a running campaign and a failure change nothing", async () => {
    const w = await world(prisma);
    let before = await snapshot(prisma);
    await assert.rejects(w.as(w.owner.id).move(claims, w.client.id), /Something changed/);
    assert.deepEqual(await snapshot(prisma), before);

    await prisma.campaign.update({ where: { id: w.campaign.id }, data: { status: "SCHEDULED" } });
    before = await snapshot(prisma);
    assert.equal((await w.as(w.owner.id).preview(claims)).state, "blocked");
    await assert.rejects(w.as(w.owner.id).move(claims, w.old.id), /campaign is still sending/);
    assert.deepEqual(await snapshot(prisma), before);
    await prisma.campaign.update({ where: { id: w.campaign.id }, data: { status: "COMPLETED" } });

    // Fails late, after most of the updates have run.
    await prisma.$executeRawUnsafe("ALTER TABLE lead_alerts ADD CONSTRAINT boom CHECK (workspace_id <> '" + w.home.id + "')");
    try {
      before = await snapshot(prisma);
      await assert.rejects(w.as(w.owner.id).move(claims, w.old.id), /nothing was changed/);
      assert.deepEqual(await snapshot(prisma), before);
    } finally {
      await prisma.$executeRawUnsafe("ALTER TABLE lead_alerts DROP CONSTRAINT boom");
    }
  });

  await t.test("two presses at once move it once", async () => {
    const w = await world(prisma);
    const results = await Promise.allSettled([
      w.as(w.owner.id).move(claims, w.old.id), w.as(w.owner.id).move(claims, w.old.id),
    ]);
    assert.ok(results.some((r) => r.status === "fulfilled"));
    assert.equal((await w.as(w.owner.id).preview(claims)).chats, 4);
    // And pressing again afterwards is harmless.
    assert.equal((await w.as(w.owner.id).move(claims, w.old.id)).state, "here");
  });

  const settled = async () => {
    // `updated_at` moves on, chatbots stay off and a skipped run stays skipped;
    // everything else has to match to the letter.
    const strip = async (table: string, drop: string[]) =>
      prisma.$queryRawUnsafe(
        `SELECT (to_jsonb(x) - '{${["updated_at", ...drop].join(",")}}'::text[])::text AS t FROM ${table} x ORDER BY 1`,
      );
    return {
      whatsapp: await strip("whatsapp_accounts", []), channel: await strip("channel_accounts", []),
      contacts: await strip("contacts", []), chats: await strip("conversations", []),
      messages: await strip("messages", []), agents: await strip("agents", ["is_active"]),
      flows: await strip("bot_flows", []), runs: await strip("agent_runs", ["status", "reason"]),
      tasks: await strip("follow_up_tasks", []), alerts: await strip("lead_alerts", []),
      campaigns: await strip("campaigns", []), recipients: await strip("campaign_recipients", []),
    };
  };

  await t.test("undo puts back exactly what the move changed", async () => {
    const w = await world(prisma);
    const service = w.as(w.owner.id);
    const before = await settled();
    const moved = await service.move(claims, w.old.id);
    assert.notDeepEqual(await settled(), before);
    assert.equal(moved.undo!.toName, "old");
    assert.deepEqual([moved.undo!.newChats, moved.undo!.newMessages, moved.undo!.blocked], [0, 0, false]);

    const view = await service.undo(claims, moved.undo!.moveId);
    assert.deepEqual([view.state, view.from!.id, view.undo], ["ready", w.old.id, null]);
    assert.deepEqual(await settled(), before);
    assert.equal((await prisma.agent.findUniqueOrThrow({ where: { id: w.agent.id } })).isActive, false);

    // One undo per move, and the number can be moved and brought back again.
    await assert.rejects(service.undo(claims, moved.undo!.moveId), /Something changed/);
    const again = await service.move(claims, w.old.id);
    assert.notEqual(again.undo!.moveId, moved.undo!.moveId);
    await service.undo(claims, again.undo!.moveId);
    assert.deepEqual(await settled(), before);
  });

  await t.test("chats that arrived after the move go back too, and used copies are kept", async () => {
    const w = await world(prisma);
    const service = w.as(w.owner.id);
    const moved = await service.move(claims, w.old.id);
    await new Promise((resolve) => setTimeout(resolve, 5));
    const late = await prisma.contact.create({ data: { workspaceId: w.home.id, waId: "2001" } });
    const lateChat = await prisma.conversation.create({
      data: {
        workspaceId: w.home.id, accountId: w.ours.id, contactId: late.id, assignedToUserId: w.owner.id,
        messages: { create: { workspaceId: w.home.id, direction: "INBOUND", body: "late" } },
      },
    });
    const copy = await prisma.contact.findFirstOrThrow({ where: { workspaceId: w.home.id, waId: "1003" } });
    await prisma.contact.update({ where: { id: copy.id }, data: { tags: ["mine"] } });

    const { undo } = await service.preview(claims);
    assert.deepEqual([undo!.newChats, undo!.newMessages], [1, 1]);
    await service.undo(claims, moved.undo!.moveId);

    const back = await prisma.conversation.findUniqueOrThrow({ where: { id: lateChat.id }, include: { contact: true, messages: true } });
    assert.deepEqual(
      [back.workspaceId, back.contact.workspaceId, back.messages[0]!.workspaceId, back.assignedToUserId],
      [w.old.id, w.old.id, w.old.id, null],
    );
    const left = await prisma.contact.findMany({ where: { workspaceId: w.home.id }, orderBy: { waId: "asc" } });
    assert.deepEqual(left.map((c) => c.waId), ["1002", "1003"]);
  });

  await t.test("undo is refused to others, for a stale page, during a campaign, and rolls back", async () => {
    const w = await world(prisma);
    const service = w.as(w.owner.id);
    const { undo } = await service.move(claims, w.old.id);
    const before = await snapshot(prisma);
    for (const user of [w.staff, w.outsider]) {
      await assert.rejects(w.as(user.id).undo(claims, undo!.moveId), /Only the AOTMS workspace owner/);
    }
    await assert.rejects(service.undo(claims, randomUUID()), /Something changed/);
    await prisma.$executeRawUnsafe("ALTER TABLE lead_alerts ADD CONSTRAINT boom CHECK (workspace_id <> '" + w.old.id + "')");
    try {
      await assert.rejects(service.undo(claims, undo!.moveId), /nothing was changed/);
    } finally {
      await prisma.$executeRawUnsafe("ALTER TABLE lead_alerts DROP CONSTRAINT boom");
    }
    assert.deepEqual(await snapshot(prisma), before);

    const template = await prisma.messageTemplate.create({
      data: { workspaceId: w.home.id, name: "t", language: "en", category: "UTILITY", components: [] },
    });
    await prisma.campaign.create({
      data: {
        workspaceId: w.home.id, name: "c", status: "RUNNING", templateId: template.id, templateName: "t",
        templateLanguage: "en", templateCategory: "UTILITY", whatsappAccountId: w.ours.id,
      },
    });
    assert.equal((await service.preview(claims)).undo!.blocked, true);
    await assert.rejects(service.undo(claims, undo!.moveId), /campaign is still sending/);
  });
});
