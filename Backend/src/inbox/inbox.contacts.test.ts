import assert from "node:assert/strict";
import { test } from "node:test";

import {
  ConflictException,
  NotFoundException,
} from "@nestjs/common";
import type { ConversationStatus, LeadInterest } from "@prisma/client";

import type { AuthClaims } from "../auth/auth.types";
import type { PrismaService } from "../prisma/prisma.service";
import type { TemplatePhoto } from "../templates/template-photo";
import type { WorkspacesService } from "../workspaces/workspaces.service";
import type { InboxSender } from "./inbox.sender";
import { InboxService } from "./inbox.service";
import type { MediaStorage } from "./media.storage";

/**
 * Inbox search meets the workspace address book: `GET /v1/inbox/contacts`
 * surfaces recommended or matching contacts, and `POST /v1/inbox/conversations`
 * opens (or reuses) the thread with one without sending anything.
 */

const claims = { id: "user-1", email: "one@test.dev" } as AuthClaims;

type ContactRow = {
  id: string;
  workspaceId: string;
  waId: string;
  profileName: string | null;
  phoneDisplay: string | null;
  email: string | null;
  tags: string[];
  createdAt: Date;
  updatedAt: Date;
};

type ConversationRow = {
  id: string;
  workspaceId: string;
  accountId: string;
  contactId: string;
  status: ConversationStatus;
  interest: LeadInterest;
  interestScore: number | null;
  interestReason: string | null;
  interestAt: Date | null;
  followUpTasks: { id: string; title: string; dueAt: Date | null; status: "OPEN" }[];
  aiPausedAt: Date | null;
  aiPauseReason: string | null;
  unreadCount: number;
  lastInboundAt: Date | null;
  lastMessageAt: Date;
  lastMessagePreview: string | null;
  contact: {
    id: string;
    waId: string;
    profileName: string | null;
    phoneDisplay: string | null;
  };
  account: {
    id: string;
    label: string | null;
    whatsapp: { displayPhoneNumber: string | null; verifiedName: string | null } | null;
  };
  assignedTo: { id: string; fullName: string | null; email: string } | null;
  agent: { id: string; name: string } | null;
};

function makeContact(overrides: Partial<ContactRow> = {}): ContactRow {
  return {
    id: "contact-1",
    workspaceId: "ws-1",
    waId: "919876543210",
    profileName: "Ramesh",
    phoneDisplay: "9876543210",
    email: "r@x.com",
    tags: ["VIP"],
    createdAt: new Date("2026-11-01T10:00:00.000Z"),
    updatedAt: new Date("2026-11-01T10:00:00.000Z"),
    ...overrides,
  };
}

function makeConversation(
  id: string,
  contact: ContactRow,
  accountId = "acct-1",
  workspaceId = "ws-1",
): ConversationRow {
  return {
    id,
    workspaceId,
    accountId,
    contactId: contact.id,
    status: "OPEN",
    interest: "UNKNOWN",
    interestScore: null,
    interestReason: null,
    interestAt: null,
    followUpTasks: [],
    aiPausedAt: null,
    aiPauseReason: null,
    unreadCount: 0,
    lastInboundAt: null,
    lastMessageAt: new Date("2026-12-01T10:00:00.000Z"),
    lastMessagePreview: null,
    contact: {
      id: contact.id,
      waId: contact.waId,
      profileName: contact.profileName,
      phoneDisplay: contact.phoneDisplay,
    },
    account: {
      id: accountId,
      label: null,
      whatsapp: { displayPhoneNumber: null, verifiedName: null },
    },
    assignedTo: null,
    agent: null,
  };
}

function matchesOr(row: ContactRow, clause: Record<string, unknown>): boolean {
  for (const [field, condition] of Object.entries(clause)) {
    const value = (row as unknown as Record<string, unknown>)[field];
    if (typeof value !== "string" || typeof condition !== "object" || condition === null) {
      continue;
    }

    const contains = (condition as { contains?: string }).contains;
    if (typeof contains === "string" && value.toLowerCase().includes(contains.toLowerCase())) {
      return true;
    }
  }

  return false;
}

function setup(options: {
  contacts?: ContactRow[];
  conversations?: ConversationRow[];
  account?: { id: string } | null;
  raceOnCreate?: boolean;
} = {}) {
  const contacts = options.contacts ?? [];
  const conversations = [...(options.conversations ?? [])];
  const account = options.account === undefined ? { id: "acct-1" } : options.account;
  let raceOnCreate = options.raceOnCreate ?? false;
  let seq = conversations.length;
  let conversationLookups = 0;
  let createCalls = 0;

  const prisma = {
    contact: {
      findMany: async (args: {
        where: { workspaceId: string; OR?: Record<string, unknown>[] };
        take?: number;
      }) => {
        const matched = contacts
          .filter((row) => row.workspaceId === args.where.workspaceId)
          .filter((row) =>
            !args.where.OR ||
            args.where.OR.some((clause) => matchesOr(row, clause)),
          )
          .sort(
            (a, b) =>
              b.updatedAt.getTime() - a.updatedAt.getTime() ||
              b.createdAt.getTime() - a.createdAt.getTime(),
          );

        return matched.slice(0, args.take ?? matched.length).map((row) => ({
          id: row.id,
          waId: row.waId,
          profileName: row.profileName,
          phoneDisplay: row.phoneDisplay,
          email: row.email,
          tags: row.tags,
        }));
      },
      findFirst: async (args: { where: { id: string; workspaceId: string } }) =>
        contacts.find(
          (row) => row.id === args.where.id && row.workspaceId === args.where.workspaceId,
        ) ?? null,
    },
    conversation: {
      findMany: async (args: {
        where: { workspaceId: string; accountId: string; contactId: { in: string[] } };
      }) => {
        conversationLookups += 1;
        return conversations
          .filter(
            (row) =>
              row.workspaceId === args.where.workspaceId &&
              row.accountId === args.where.accountId &&
              args.where.contactId.in.includes(row.contactId),
          )
          .map((row) => ({ id: row.id, contactId: row.contactId }));
      },
      findUnique: async (args: {
        where: { accountId_contactId: { accountId: string; contactId: string } };
      }) => {
        const key = args.where.accountId_contactId;
        return (
          conversations.find(
            (row) => row.accountId === key.accountId && row.contactId === key.contactId,
          ) ?? null
        );
      },
      create: async (args: {
        data: { workspaceId: string; accountId: string; contactId: string };
      }) => {
        createCalls += 1;
        const contact = contacts.find((row) => row.id === args.data.contactId);
        if (!contact) throw new Error("contact missing");

        if (raceOnCreate) {
          raceOnCreate = false;
          const winner = makeConversation(
            `chat-race-${++seq}`,
            contact,
            args.data.accountId,
            args.data.workspaceId,
          );
          conversations.push(winner);
          throw { code: "P2002" };
        }

        const row = makeConversation(
          `chat-${++seq}`,
          contact,
          args.data.accountId,
          args.data.workspaceId,
        );
        conversations.push(row);
        return row;
      },
    },
    whatsAppAccount: {
      findFirst: async () => account,
    },
  } as unknown as PrismaService;

  const workspaces = {
    primaryFor: async () => ({
      workspaceId: "ws-1",
      userId: "user-1",
      role: "OWNER",
    }),
  } as unknown as WorkspacesService;

  return {
    inbox: new InboxService(
      prisma,
      workspaces,
      {} as InboxSender,
      {} as MediaStorage,
      {} as TemplatePhoto,
    ),
    conversations,
    conversationLookups: () => conversationLookups,
    createCalls: () => createCalls,
  };
}

test("contacts without a search returns the most recently updated as recommended", async () => {
  const older = makeContact({
    id: "c-old",
    waId: "919000000001",
    profileName: "Old",
    updatedAt: new Date("2026-10-01T10:00:00.000Z"),
  });
  const newer = makeContact({
    id: "c-new",
    waId: "919000000002",
    profileName: "New",
    tags: ["Wholesale"],
    updatedAt: new Date("2026-12-01T10:00:00.000Z"),
  });
  const otherTenant = makeContact({
    id: "c-other",
    workspaceId: "ws-2",
    waId: "919000000003",
    profileName: "Other",
    updatedAt: new Date("2026-12-10T10:00:00.000Z"),
  });

  const { inbox } = setup({
    contacts: [older, newer, otherTenant],
    conversations: [makeConversation("chat-new", newer)],
  });

  const result = await inbox.contacts(claims, { take: 5 });

  assert.deepEqual(result.contacts.map((row) => row.id), ["c-new", "c-old"]);
  assert.equal(result.contacts[0].name, "New");
  assert.deepEqual(result.contacts[0].tags, ["Wholesale"]);
  assert.equal(result.contacts[0].conversationId, "chat-new");
  assert.equal(result.contacts[1].conversationId, null);
});

test("contacts matches by name, email and phone digits of three or more", async () => {
  const contacts = [
    makeContact({ id: "c-name", waId: "919111111111", profileName: "Sita Devi", email: "s@x.com" }),
    makeContact({ id: "c-mail", waId: "919222222222", profileName: "Ramesh", email: "accounts@shop.in" }),
    makeContact({ id: "c-phone", waId: "919333333333", profileName: "Vendor", email: "v@x.com" }),
  ];
  const { inbox } = setup({ contacts });

  const byName = await inbox.contacts(claims, { search: "sita" });
  assert.deepEqual(byName.contacts.map((row) => row.id), ["c-name"]);

  const byEmail = await inbox.contacts(claims, { search: "accounts@shop" });
  assert.deepEqual(byEmail.contacts.map((row) => row.id), ["c-mail"]);

  const byPhone = await inbox.contacts(claims, { search: "333" });
  assert.deepEqual(byPhone.contacts.map((row) => row.id), ["c-phone"]);

  // Two digits are too short to search by number.
  const tooShort = await inbox.contacts(claims, { search: "11" });
  assert.deepEqual(tooShort.contacts, []);
});

test("contacts skips the conversation lookup when no number is connected", async () => {
  const contact = makeContact();
  const { inbox, conversationLookups } = setup({
    contacts: [contact],
    conversations: [makeConversation("chat-1", contact)],
    account: null,
  });

  const result = await inbox.contacts(claims, {});

  assert.equal(result.contacts.length, 1);
  assert.equal(result.contacts[0].conversationId, null);
  assert.equal(conversationLookups(), 0);
});

test("startConversation reuses an existing thread without creating another", async () => {
  const contact = makeContact();
  const existing = makeConversation("chat-existing", contact);
  const { inbox, createCalls } = setup({
    contacts: [contact],
    conversations: [existing],
  });

  const result = await inbox.startConversation(claims, { contactId: contact.id });

  assert.equal(result.created, false);
  assert.equal(result.conversation.id, "chat-existing");
  assert.equal(result.conversation.windowOpen, false);
  assert.equal(createCalls(), 0);
});

test("startConversation creates an empty open thread for a contact with none", async () => {
  const contact = makeContact();
  const { inbox, conversations, createCalls } = setup({ contacts: [contact] });

  const result = await inbox.startConversation(claims, { contactId: contact.id });

  assert.equal(result.created, true);
  assert.equal(result.conversation.contact.id, contact.id);
  assert.equal(result.conversation.status, "OPEN");
  assert.equal(result.conversation.lastMessagePreview, null);
  assert.equal(result.conversation.windowOpen, false);
  assert.equal(createCalls(), 1);
  assert.equal(conversations.length, 1);
});

test("startConversation resolves a unique clash by returning the winner's thread", async () => {
  const contact = makeContact();
  const { inbox, createCalls } = setup({
    contacts: [contact],
    raceOnCreate: true,
  });

  const result = await inbox.startConversation(claims, { contactId: contact.id });

  assert.equal(result.created, false);
  assert.match(result.conversation.id, /^chat-race-/);
  assert.equal(createCalls(), 1);
});

test("startConversation refuses without a number and for an unknown contact", async () => {
  const contact = makeContact();

  const noChannel = setup({ contacts: [contact], account: null });
  await assert.rejects(
    () => noChannel.inbox.startConversation(claims, { contactId: contact.id }),
    (error: unknown) => {
      assert.ok(error instanceof ConflictException);
      const body = error.getResponse() as { code: string; message: string };
      assert.equal(body.code, "NO_CHANNEL");
      assert.match(body.message, /Connect a WhatsApp number/);
      return true;
    },
  );

  const otherTenant = setup({
    contacts: [makeContact({ id: "contact-2", workspaceId: "ws-2" })],
  });
  await assert.rejects(
    () => otherTenant.inbox.startConversation(claims, { contactId: "contact-2" }),
    (error: unknown) => {
      assert.ok(error instanceof NotFoundException);
      const body = error.getResponse() as { code: string; message: string };
      assert.equal(body.code, "CONTACT_MISSING");
      return true;
    },
  );
});
