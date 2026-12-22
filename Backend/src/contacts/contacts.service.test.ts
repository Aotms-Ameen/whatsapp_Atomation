import assert from "node:assert/strict";
import { test } from "node:test";
import {
  BadRequestException,
  ConflictException,
  NotFoundException,
} from "@nestjs/common";

import type { AuthClaims } from "../auth/auth.types";
import type { PrismaService } from "../prisma/prisma.service";
import type { WorkspacesService } from "../workspaces/workspaces.service";
import { contactView, ContactsService, normaliseTags } from "./contacts.service";

const claims = { id: "user-1", email: "one@test.dev" } as AuthClaims;

type Row = {
  id: string;
  workspaceId: string;
  waId: string;
  profileName: string | null;
  phoneDisplay: string | null;
  email: string | null;
  externalId: string | null;
  tags: string[];
  createdAt: Date;
  lastSeenAt: Date | null;
};

function makeRow(overrides: Partial<Row> = {}): Row {
  return {
    id: "contact-1",
    workspaceId: "ws-1",
    waId: "919876543210",
    profileName: "Ramesh",
    phoneDisplay: "9876543210",
    email: "r@x.com",
    externalId: "Client",
    tags: [],
    createdAt: new Date("2026-11-01T10:00:00.000Z"),
    lastSeenAt: null,
    ...overrides,
  };
}

function setup(
  initial: Row[] = [],
  history = { conversations: 0, campaignRows: 0 },
) {
  const rows = initial.map((r) => ({ ...r }));
  let seq = rows.length;
  const lastWhere: { workspaceId?: string; contactId?: string }[] = [];
  let createManyCalls = 0;

  const prisma = {
    contact: {
      findMany: async (args: {
        where: { workspaceId: string; waId?: { in: string[] } };
      }) => {
        lastWhere.push(args.where);
        return rows
          .filter((r) => r.workspaceId === args.where.workspaceId)
          .filter((r) => !args.where.waId || args.where.waId.in.includes(r.waId))
          .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
      },
      findUnique: async (args: {
        where: { workspaceId_waId: { workspaceId: string; waId: string } };
      }) => {
        const { workspaceId, waId } = args.where.workspaceId_waId;
        return rows.find((r) => r.workspaceId === workspaceId && r.waId === waId) ?? null;
      },
      findFirst: async (args: { where: { id: string; workspaceId: string } }) =>
        rows.find((r) => r.id === args.where.id && r.workspaceId === args.where.workspaceId) ??
        null,
      findFirstOrThrow: async (args: { where: { id: string; workspaceId: string } }) => {
        const found = rows.find(
          (r) => r.id === args.where.id && r.workspaceId === args.where.workspaceId,
        );
        if (!found) throw new Error("not found");
        return found;
      },
      create: async (args: { data: Partial<Row> & { workspaceId: string; waId: string } }) => {
        const created: Row = {
          id: `contact-${++seq}`,
          workspaceId: args.data.workspaceId,
          waId: args.data.waId,
          profileName: args.data.profileName ?? null,
          phoneDisplay: args.data.phoneDisplay ?? null,
          email: args.data.email ?? null,
          externalId: args.data.externalId ?? null,
          tags: args.data.tags ?? [],
          createdAt: new Date("2026-12-01T10:00:00.000Z"),
          lastSeenAt: null,
        };
        rows.push(created);
        return created;
      },
      update: async (args: { where: { id: string }; data: Partial<Row> }) => {
        const found = rows.find((r) => r.id === args.where.id);
        if (!found) throw new Error("not found");
        Object.assign(found, args.data);
        return found;
      },
      createMany: async (args: {
        data: (Partial<Row> & { workspaceId: string; waId: string })[];
        skipDuplicates?: boolean;
      }) => {
        createManyCalls += 1;
        let count = 0;
        for (const entry of args.data) {
          const duplicate = rows.some(
            (r) => r.workspaceId === entry.workspaceId && r.waId === entry.waId,
          );
          if (duplicate && args.skipDuplicates) continue;
          rows.push({
            id: `contact-${++seq}`,
            workspaceId: entry.workspaceId,
            waId: entry.waId,
            profileName: entry.profileName ?? null,
            phoneDisplay: entry.phoneDisplay ?? null,
            email: entry.email ?? null,
            externalId: entry.externalId ?? null,
            tags: entry.tags ?? [],
            createdAt: new Date("2026-12-01T10:00:00.000Z"),
            lastSeenAt: null,
          });
          count += 1;
        }
        return { count };
      },
      count: async (args: { where: { workspaceId: string } }) =>
        rows.filter((r) => r.workspaceId === args.where.workspaceId).length,
      delete: async (args: { where: { id: string } }) => {
        const index = rows.findIndex((r) => r.id === args.where.id);
        if (index >= 0) rows.splice(index, 1);
        return { id: args.where.id };
      },
    },
    conversation: {
      count: async (args: { where: { contactId: string } }) => {
        lastWhere.push(args.where);
        return history.conversations;
      },
    },
    campaignRecipient: {
      count: async () => history.campaignRows,
    },
    $transaction: async (ops: Promise<unknown>[]) => Promise.all(ops),
  } as unknown as PrismaService;

  const workspaces = {
    primaryFor: async () => ({ userId: "user-1", workspaceId: "ws-1", role: "OWNER" }),
  } as unknown as WorkspacesService;

  return {
    contacts: new ContactsService(prisma, workspaces),
    rows,
    lastWhere,
    createManyCalls: () => createManyCalls,
  };
}

test("contactView maps the stored row into the screen's shape", () => {
  assert.deepEqual(contactView(makeRow()), {
    id: "contact-1",
    name: "Ramesh",
    phone: "919876543210",
    phoneDisplay: "9876543210",
    email: "r@x.com",
    identity: "Client",
    tags: [],
    createdAt: "2026-11-01T10:00:00.000Z",
    lastSeenAt: null,
  });
});

test("list returns only the caller's workspace, newest first", async () => {
  const { contacts, lastWhere } = setup([
    makeRow({ id: "old", createdAt: new Date("2026-01-01T00:00:00.000Z") }),
    makeRow({
      id: "new",
      createdAt: new Date("2026-06-01T00:00:00.000Z"),
      profileName: null,
    }),
    makeRow({ id: "other", workspaceId: "ws-2" }),
  ]);

  const result = await contacts.list(claims);

  assert.deepEqual(result.contacts.map((c) => c.id), ["new", "old"]);
  assert.equal(result.contacts[0].name, "");
  assert.equal(lastWhere[0].workspaceId, "ws-1");
});

test("create normalises the number and trims the labels", async () => {
  const { contacts, rows } = setup();

  const result = await contacts.create(claims, {
    name: "  Ramesh  ",
    phone: "+91 98765 43210",
    email: " r@x.com ",
    identity: " Client ",
  });

  assert.equal(result.contact.phone, "919876543210");
  assert.equal(result.contact.name, "Ramesh");
  assert.equal(result.contact.email, "r@x.com");
  assert.equal(result.contact.identity, "Client");
  assert.equal(rows[0].phoneDisplay, "+91 98765 43210");
});

test("create refuses an unusable number and a duplicate", async () => {
  const { contacts } = setup([makeRow()]);

  await assert.rejects(
    () => contacts.create(claims, { phone: "abc" }),
    (error: unknown) => error instanceof BadRequestException,
  );

  await assert.rejects(
    () => contacts.create(claims, { phone: "919876543210", name: "Twin" }),
    (error: unknown) => error instanceof ConflictException,
  );
});

test("update changes only the fields it carries", async () => {
  const { contacts, rows } = setup([makeRow()]);

  const result = await contacts.update(claims, "contact-1", { name: "Ramesh K" });

  assert.equal(result.contact.name, "Ramesh K");
  assert.equal(result.contact.email, "r@x.com");
  assert.equal(result.contact.identity, "Client");
  assert.equal(rows[0].profileName, "Ramesh K");
  assert.equal(rows[0].email, "r@x.com");
});

test("update re-normalises a changed number and refuses a clash", async () => {
  const { contacts } = setup([
    makeRow(),
    makeRow({ id: "contact-2", waId: "919000000002", profileName: "Sita" }),
  ]);

  const moved = await contacts.update(claims, "contact-1", { phone: "+91 90000 00001" });
  assert.equal(moved.contact.phone, "919000000001");
  assert.equal(moved.contact.id, "contact-1");

  await assert.rejects(
    () => contacts.update(claims, "contact-1", { phone: "919000000002" }),
    (error: unknown) => error instanceof ConflictException,
  );

  await assert.rejects(
    () => contacts.update(claims, "contact-1", { phone: "123" }),
    (error: unknown) => error instanceof BadRequestException,
  );
});

test("update answers 404 for a contact outside the workspace", async () => {
  const { contacts } = setup([makeRow({ workspaceId: "ws-2" })]);

  await assert.rejects(
    () => contacts.update(claims, "contact-1", { name: "Nope" }),
    (error: unknown) => error instanceof NotFoundException,
  );
});

test("remove deletes a contact with no history and refuses one in use", async () => {
  const free = setup([makeRow()]);
  assert.deepEqual(await free.contacts.remove(claims, "contact-1"), { deleted: true });
  assert.equal(free.rows.length, 0);

  const talked = setup([makeRow()], { conversations: 1, campaignRows: 0 });
  await assert.rejects(
    () => talked.contacts.remove(claims, "contact-1"),
    (error: unknown) => error instanceof ConflictException,
  );
  assert.equal(talked.rows.length, 1);

  const campaigned = setup([makeRow()], { conversations: 0, campaignRows: 2 });
  await assert.rejects(
    () => campaigned.contacts.remove(claims, "contact-1"),
    (error: unknown) => error instanceof ConflictException,
  );

  await assert.rejects(
    () => free.contacts.remove(claims, "missing"),
    (error: unknown) => error instanceof NotFoundException,
  );
});

test("importContacts adds fresh rows, fills blanks on known ones and reports the rest", async () => {
  const { contacts, rows } = setup([
    makeRow({ waId: "919111111111", profileName: null, email: null, externalId: null }),
  ]);

  const report = await contacts.importContacts(claims, {
    contacts: [
      { name: "Sita", phone: "+91 98765 43210", email: "s@x.com", identity: "Vendor" },
      { name: "Ramesh", phone: "+91 9111111111", email: "r@x.com", identity: "Client" },
      { name: "Dup", phone: "919876543210" },
      { name: "Bad", phone: "not-a-number" },
    ],
  });

  assert.equal(report.added, 1);
  assert.equal(report.total, 2);
  assert.equal(report.duplicates.count, 2);
  assert.equal(report.invalid.count, 1);
  assert.equal(report.invalid.rows[0].phone, "not-a-number");

  const sita = rows.find((r) => r.waId === "919876543210");
  assert.equal(sita?.profileName, "Sita");
  assert.equal(sita?.externalId, "Vendor");

  const ramesh = rows.find((r) => r.waId === "919111111111");
  assert.equal(ramesh?.profileName, "Ramesh");
  assert.equal(ramesh?.email, "r@x.com");
  assert.equal(ramesh?.externalId, "Client");
});

test("importContacts skips the insert when every row is already known", async () => {
  const { contacts, createManyCalls } = setup([makeRow()]);

  const report = await contacts.importContacts(claims, {
    contacts: [{ name: "Twin", phone: "919876543210" }],
  });

  assert.equal(report.added, 0);
  assert.equal(report.total, 1);
  assert.equal(report.duplicates.count, 1);
  assert.equal(createManyCalls(), 0);
});

test("normaliseTags trims, dedupes case-insensitively and caps the list", () => {
  assert.deepEqual(
    normaliseTags(["  VIP ", "vip", "", "  lead   hot  ", "Lead Hot", "New"]),
    ["VIP", "lead hot", "New"],
  );

  const many = Array.from({ length: 15 }, (_, index) => `tag-${index}`);
  assert.equal(normaliseTags(many).length, 10);
  assert.equal(normaliseTags(["x".repeat(60)])[0].length, 32);
  assert.deepEqual(normaliseTags(undefined), []);
});

test("create and update persist cleaned labels", async () => {
  const { contacts, rows } = setup();

  const created = await contacts.create(claims, {
    phone: "919876543210",
    name: "Ramesh",
    tags: [" VIP ", "vip", "Wholesale"],
  });

  assert.deepEqual(created.contact.tags, ["VIP", "Wholesale"]);
  assert.deepEqual(rows[0].tags, ["VIP", "Wholesale"]);

  const updated = await contacts.update(claims, created.contact.id, {
    tags: ["Retail", "retail", "  "],
  });
  assert.deepEqual(updated.contact.tags, ["Retail"]);

  const cleared = await contacts.update(claims, created.contact.id, { tags: [] });
  assert.deepEqual(cleared.contact.tags, []);
});

test("importContacts stores labels on new rows and accumulates them on known rows", async () => {
  const { contacts, rows } = setup([
    makeRow({ waId: "919111111111", profileName: "Ramesh", tags: ["VIP"] }),
  ]);

  const report = await contacts.importContacts(claims, {
    contacts: [
      { name: "Sita", phone: "+91 98765 43210", tags: ["Prospect", "Diwali"] },
      { name: "Ramesh", phone: "919111111111", tags: ["vip", "Wholesale"] },
      { name: "Ramesh", phone: "919111111111", tags: ["Repeat"] },
    ],
  });

  assert.equal(report.added, 1);

  const sita = rows.find((r) => r.waId === "919876543210");
  assert.deepEqual(sita?.tags, ["Prospect", "Diwali"]);

  const ramesh = rows.find((r) => r.waId === "919111111111");
  assert.deepEqual(ramesh?.tags, ["VIP", "Wholesale", "Repeat"]);
});
