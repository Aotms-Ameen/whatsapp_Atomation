import assert from "node:assert/strict";
import { test } from "node:test";

import type { StoredInbound } from "../inbox/inbox.store";
import { AgentRouter } from "./agent.router";
import { ReplyIntake } from "./reply.intake";
import { ReplyService, type ClaimedRun } from "./reply.service";

/**
 * Multi-number guarantees for agents:
 *
 * - intake only queues runs for agents bound to the number that received the
 *   message, and queues nothing when that number has no active agent;
 * - the router only considers agents bound to the thread's number, including
 *   when a model proposes an agent from a different number;
 * - the reply worker sends through the conversation's own account credentials
 *   and rebinds a stale owner onto an agent bound to that number.
 */

/** One agent row as the channel-scoped queries read it. */
function agentRow(
  id: string,
  channelAccountId: string,
  patch: {
    name?: string;
    description?: string | null;
    isActive?: boolean;
    createdAt?: Date;
  } = {},
) {
  const createdAt = patch.createdAt ?? new Date(0);

  return {
    id,
    workspaceId: "ws-a",
    channelAccountId,
    name: patch.name ?? id,
    description: patch.description ?? null,
    systemPrompt: "Answer from the business material only.",
    model: "gpt-4o-mini",
    temperature: 0.4,
    maxReplyChars: 900,
    escalateKeywords: [] as string[],
    isActive: patch.isActive ?? true,
    createdByUserId: null,
    createdAt,
    updatedAt: createdAt,
  };
}

const stored = (
  messageId: string,
  conversationId = "conv-1",
  body = "where is my parcel?",
): StoredInbound => ({
  conversationId,
  messageId,
  kind: "TEXT",
  body,
});

function intakeHarness(options: {
  agents: ReturnType<typeof agentRow>[];
  conversations?: { id: string; agentId: string | null }[];
}) {
  const queries: any[] = [];
  const created: any[][] = [];

  const prisma = {
    conversation: {
      findMany: async (args: any) => {
        const wanted = new Set<string>(args.where.id.in);

        return (options.conversations ?? []).filter((row) => wanted.has(row.id));
      },
    },
    agent: {
      findMany: async (args: any) => {
        queries.push(args);

        return options.agents
          .filter((row) => row.channelAccountId === args.where.channelAccountId)
          .sort(
            (left, right) => left.createdAt.getTime() - right.createdAt.getTime(),
          )
          .map((row) => ({ id: row.id, isActive: row.isActive }));
      },
    },
    agentRun: {
      createMany: async (args: any) => {
        created.push(args.data);

        return { count: args.data.length };
      },
    },
  };

  return { intake: new ReplyIntake(prisma as never), queries, created };
}

function routerHarness(
  agents: ReturnType<typeof agentRow>[],
  ai?: { configured: boolean; chat: (request: any) => Promise<any> },
) {
  const queries: any[] = [];

  const prisma = {
    agent: {
      findMany: async (args: any) => {
        queries.push(args);

        return agents
          .filter(
            (row) =>
              row.channelAccountId === args.where.channelAccountId &&
              (args.where.isActive === undefined ||
                row.isActive === args.where.isActive),
          )
          .sort(
            (left, right) => left.createdAt.getTime() - right.createdAt.getTime(),
          )
          .slice(0, args.take ?? 12)
          .map((row) => ({
            id: row.id,
            name: row.name,
            description: row.description,
          }));
      },
    },
  };

  return { router: new AgentRouter(prisma as never, ai as never), queries };
}

function replyHarness(options: {
  agents: ReturnType<typeof agentRow>[];
  runAgentId: string;
  conversationAgentId: string | null;
  conversationAccountId: string;
  account: {
    channel: "WHATSAPP" | "INSTAGRAM";
    externalId: string;
    whatsapp: {
      phoneNumberId: string | null;
      graphVersion: string;
      accessTokenCipher: string | null;
    } | null;
    instagram: { graphVersion: string; accessTokenCipher: string | null } | null;
  };
}) {
  const runRow = {
    id: "run-1",
    workspaceId: "ws-a",
    agentId: options.runAgentId,
    conversationId: "conv-1",
    inboundMessageId: "msg-in-1",
    kind: "REPLY",
    status: "CLAIMED",
    createdAt: new Date(0),
    agent: options.agents.find((row) => row.id === options.runAgentId) ?? null,
  };
  const runUpdates: any[] = [];
  const conversationUpdates: any[] = [];
  const routerQueries: any[] = [];
  const sent: any[] = [];
  const typing: any[] = [];

  const prisma = {
    agentRun: {
      findUnique: async () => runRow,
      count: async () => 0,
      update: async (args: any) => {
        runUpdates.push(args);

        return { ...runRow, ...args.data };
      },
    },
    conversation: {
      findUnique: async () => ({
        id: "conv-1",
        workspaceId: "ws-a",
        accountId: options.conversationAccountId,
        agentId: options.conversationAgentId,
        aiPausedAt: null,
        aiPauseReason: null,
        lastInboundAt: new Date(),
        contact: { waId: "919876543210" },
        workspace: { replyMode: "LIVE", allowedNumbers: [] },
        account: options.account,
      }),
      updateMany: async (args: any) => {
        conversationUpdates.push(args);

        return { count: 1 };
      },
    },
    message: {
      findUnique: async () => ({
        body: "what is the delivery time?",
        payload: null,
        kind: "TEXT",
      }),
      findMany: async () => [],
    },
    agent: {
      findMany: async (args: any) => {
        routerQueries.push(args);

        return options.agents
          .filter(
            (row) =>
              row.channelAccountId === args.where.channelAccountId &&
              (args.where.isActive === undefined ||
                row.isActive === args.where.isActive),
          )
          .sort(
            (left, right) => left.createdAt.getTime() - right.createdAt.getTime(),
          )
          .slice(0, args.take ?? 12)
          .map((row) => ({
            id: row.id,
            name: row.name,
            description: row.description,
          }));
      },
      findUnique: async (args: any) =>
        options.agents.find((row) => row.id === args.where.id) ?? null,
    },
  };

  const sender = {
    typing: async (target: any) => {
      typing.push(target);
    },
    text: async (input: any) => {
      sent.push(input);

      return { id: "out-1" };
    },
  };

  const service = new ReplyService(
    prisma as never,
    sender as never,
    { search: async () => ({ chunks: [] }) } as never,
    new AgentRouter(prisma as never),
    { read: async () => null } as never,
    { deliver: async () => ({ sent: false, reason: "not-asked" }) } as never,
    {} as never,
    {} as never,
    {
      configured: true,
      chat: async () => ({
        ok: true,
        text: "Delivery usually takes two days.",
      }),
    } as never,
  );

  const run: ClaimedRun = {
    id: "run-1",
    workspaceId: "ws-a",
    agentId: options.runAgentId,
    conversationId: "conv-1",
    inboundMessageId: "msg-in-1",
  };

  return {
    service,
    run,
    runUpdates,
    conversationUpdates,
    routerQueries,
    sent,
    typing,
  };
}

// Intake -------------------------------------------------------------------

test("a delivery only queues runs with agents bound to the number that received it", async () => {
  const { intake, queries, created } = intakeHarness({
    agents: [
      agentRow("agent-first", "num-a", { createdAt: new Date(0) }),
      agentRow("agent-owned", "num-a", { createdAt: new Date(1000) }),
      agentRow("agent-other", "num-b", { createdAt: new Date(2000) }),
    ],
    conversations: [
      { id: "conv-1", agentId: null },
      { id: "conv-2", agentId: "agent-owned" },
    ],
  });

  const count = await intake.enqueue({ id: "num-a", workspaceId: "ws-a" }, [
    stored("msg-1", "conv-1"),
    stored("msg-2", "conv-2"),
  ]);

  assert.equal(count, 2);
  assert.deepEqual(queries[0]?.where, { channelAccountId: "num-a" });
  assert.deepEqual(
    created[0]?.map((run: any) => [
      run.conversationId,
      run.agentId,
      run.inboundMessageId,
    ]),
    [
      ["conv-1", "agent-first", "msg-1"],
      ["conv-2", "agent-owned", "msg-2"],
    ],
  );
  assert.ok(created[0]?.every((run: any) => run.agentId !== "agent-other"));
});

test("a number with no active agent gets no run even when another number has one", async () => {
  const { intake, created } = intakeHarness({
    agents: [
      agentRow("agent-off", "num-a", { isActive: false }),
      agentRow("agent-other", "num-b", { isActive: true }),
    ],
    conversations: [{ id: "conv-1", agentId: null }],
  });

  const count = await intake.enqueue({ id: "num-a", workspaceId: "ws-a" }, [
    stored("msg-1"),
  ]);

  assert.equal(count, 0);
  assert.equal(created.length, 0);
});

// Router -------------------------------------------------------------------

test("a thread's owner is kept only while that agent answers on the thread's number", async () => {
  const { router, queries } = routerHarness([
    agentRow("agent-a", "num-a", { name: "Billing", createdAt: new Date(0) }),
    agentRow("agent-b", "num-b", {
      name: "Parcel tracking",
      createdAt: new Date(1000),
    }),
  ]);

  // The stored owner belongs to the other number; it must not keep answering
  // a thread that arrived on num-a.
  const routing = await router.choose({
    channelAccountId: "num-a",
    agentId: "agent-b",
    question: "where is my parcel?",
  });

  assert.deepEqual(routing, { agentId: "agent-a", sticky: false });
  assert.deepEqual(queries[0]?.where, {
    channelAccountId: "num-a",
    isActive: true,
  });
});

test("each number routes only to the agents bound to it", async () => {
  const { router } = routerHarness([
    agentRow("billing-a", "num-a", { name: "Billing", createdAt: new Date(0) }),
    agentRow("menu-a", "num-a", {
      name: "Menu and prices",
      createdAt: new Date(1000),
    }),
    agentRow("parcel-b", "num-b", {
      name: "Parcel tracking",
      createdAt: new Date(2000),
    }),
  ]);

  assert.equal(
    (
      await router.choose({
        channelAccountId: "num-a",
        agentId: null,
        question: "what are your prices?",
      })
    ).agentId,
    "menu-a",
  );
  assert.equal(
    (
      await router.choose({
        channelAccountId: "num-b",
        agentId: null,
        question: "where is my parcel?",
      })
    ).agentId,
    "parcel-b",
  );
});

test("a model cannot name an agent bound to another number", async () => {
  const seen: { messages: { content: string }[] }[] = [];
  const { router } = routerHarness(
    [
      agentRow("billing-a", "num-a", { name: "Billing", createdAt: new Date(0) }),
      agentRow("menu-a", "num-a", {
        name: "Menu and prices",
        createdAt: new Date(1000),
      }),
      agentRow("parcel-b", "num-b", {
        name: "Parcel tracking",
        createdAt: new Date(2000),
      }),
    ],
    {
      configured: true,
      chat: async (request: { messages: { content: string }[] }) => {
        seen.push(request);

        // The model tries to route to the agent that belongs to the other number.
        return { ok: true, text: "parcel-b" };
      },
    },
  );

  const routing = await router.chooseSmart({
    channelAccountId: "num-a",
    agentId: null,
    question: "nenu Banglore ki pampinchali",
  });

  assert.equal(routing.agentId, "billing-a");
  assert.equal(routing.via, "fallback");
  assert.equal(seen.length, 1);
  assert.doesNotMatch(
    seen[0]?.messages[1]?.content ?? "",
    /Parcel tracking|parcel-b/,
  );
  assert.match(seen[0]?.messages[1]?.content ?? "", /Billing/);
});

// Reply worker --------------------------------------------------------------

test("an automatic reply sends through the conversation's own number and rebinds to its agent", async () => {
  const billing = agentRow("billing-a", "num-a", {
    name: "Billing",
    createdAt: new Date(0),
  });
  const delivery = agentRow("delivery-b", "num-b", {
    name: "Delivery",
    createdAt: new Date(1000),
  });

  const harness = replyHarness({
    agents: [billing, delivery],
    runAgentId: "billing-a",
    conversationAgentId: "billing-a",
    conversationAccountId: "num-b",
    account: {
      channel: "WHATSAPP",
      externalId: "pn-b",
      whatsapp: {
        phoneNumberId: "pn-b",
        graphVersion: "v21.0",
        accessTokenCipher: "cipher-number-b",
      },
      instagram: null,
    },
  });

  await harness.service.answer(harness.run);

  // Routing only looks at agents bound to the number this thread arrived on.
  assert.deepEqual(harness.routerQueries[0]?.where, {
    channelAccountId: "num-b",
    isActive: true,
  });

  // The send uses the conversation account's phone number id and token — not
  // another number in the same workspace.
  assert.equal(harness.sent.length, 1);
  assert.deepEqual(harness.sent[0].account, {
    channel: "WHATSAPP",
    phoneNumberId: "pn-b",
    instagramId: null,
    graphVersion: "v21.0",
    accessTokenCipher: "cipher-number-b",
  });
  assert.equal(harness.typing[0]?.account.phoneNumberId, "pn-b");
  assert.equal(harness.sent[0].conversationId, "conv-1");
  assert.equal(harness.sent[0].waId, "919876543210");
  assert.equal(harness.sent[0].agentId, "delivery-b");
  assert.equal(harness.sent[0].body, "Delivery usually takes two days.");

  // The thread moves off the agent bound to the other number and onto the one
  // that actually answers on this number.
  assert.ok(
    harness.runUpdates.some(
      (call) => call.where.id === "run-1" && call.data.agentId === "delivery-b",
    ),
  );
  assert.deepEqual(harness.conversationUpdates[0], {
    where: { id: "conv-1", agentId: "billing-a" },
    data: { agentId: "delivery-b" },
  });
  assert.equal(harness.runUpdates.at(-1)?.data.status, "SENT");
  assert.equal(harness.runUpdates.at(-1)?.data.outboundMessageId, "out-1");
});

test("a disconnected number skips the reply instead of borrowing another number's token", async () => {
  const delivery = agentRow("delivery-b", "num-b", { name: "Delivery" });

  const harness = replyHarness({
    agents: [delivery],
    runAgentId: "delivery-b",
    conversationAgentId: "delivery-b",
    conversationAccountId: "num-b",
    account: {
      channel: "WHATSAPP",
      externalId: "pn-b",
      whatsapp: {
        phoneNumberId: "pn-b",
        graphVersion: "v21.0",
        accessTokenCipher: null,
      },
      instagram: null,
    },
  });

  await harness.service.answer(harness.run);

  assert.equal(harness.sent.length, 0);
  assert.equal(harness.typing.length, 0);
  assert.deepEqual(harness.runUpdates.at(-1)?.data, {
    status: "SKIPPED",
    reason: "no-channel",
  });
});

test("an Instagram thread sends through its own account and its bound agent", async () => {
  const whatsapp = agentRow("whatsapp-a", "num-a", { name: "Shop WhatsApp" });
  const instagram = agentRow("instagram-ig", "num-ig", {
    name: "Shop Instagram",
    createdAt: new Date(1000),
  });

  const harness = replyHarness({
    agents: [whatsapp, instagram],
    runAgentId: "whatsapp-a",
    conversationAgentId: "whatsapp-a",
    conversationAccountId: "num-ig",
    account: {
      channel: "INSTAGRAM",
      externalId: "igsid-business-ig",
      whatsapp: null,
      instagram: { graphVersion: "v21.0", accessTokenCipher: "cipher-instagram" },
    },
  });

  await harness.service.answer(harness.run);

  assert.deepEqual(harness.routerQueries[0]?.where, {
    channelAccountId: "num-ig",
    isActive: true,
  });
  assert.equal(harness.sent.length, 1);
  assert.deepEqual(harness.sent[0].account, {
    channel: "INSTAGRAM",
    phoneNumberId: null,
    instagramId: "igsid-business-ig",
    graphVersion: "v21.0",
    accessTokenCipher: "cipher-instagram",
  });
  assert.equal(harness.sent[0].agentId, "instagram-ig");
});
