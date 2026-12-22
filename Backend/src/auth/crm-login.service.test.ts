import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { ForbiddenException, ServiceUnavailableException, UnauthorizedException } from "@nestjs/common";

import { CrmLoginService } from "./crm-login.service";

/** Synthetic values only: a stub CRM, a stub Supabase and an in-memory Prisma. */
const WORKSPACE = "76d170bf-0000-4000-8000-000000000001";
const SUPA_USER = "aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee";
const CRM_TOKEN = "crm-token-synthetic-0123456789";

const realFetch = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = realFetch;
});

function config(overrides: Record<string, string | undefined> = {}) {
  const values: Record<string, string | undefined> = {
    CRM_API_URL: "https://crm.example.test/api",
    SUPABASE_URL: "https://project.example.test",
    SUPABASE_SECRET_KEY: "sb_secret_synthetic_key_0000000000",
    AOTMS_WORKSPACE_ID: WORKSPACE,
    ...overrides,
  };
  return {
    get: (key: string) => values[key],
    getOrThrow: (key: string) => {
      if (!values[key]) throw new Error(`missing ${key}`);
      return values[key];
    },
  } as never;
}

function prisma(workspaceExists = true) {
  const members: Record<string, unknown>[] = [];
  const users: Record<string, unknown>[] = [];
  return {
    members,
    users,
    workspace: { findUnique: async () => (workspaceExists ? { id: WORKSPACE } : null) },
    user: {
      upsert: async (input: { create: Record<string, unknown> }) => {
        users.push(input.create);
        return { id: input.create.id };
      },
    },
    workspaceMember: {
      upsert: async (input: { create: Record<string, unknown>; update: Record<string, unknown> }) => {
        members.push(input);
        return input.create;
      },
    },
  };
}

type Call = { url: string; init?: RequestInit };

function stubFetch(crmProfile: unknown, crmStatus = 200) {
  const calls: Call[] = [];
  globalThis.fetch = (async (url: string, init?: RequestInit) => {
    calls.push({ url, init });
    if (url.endsWith("/auth/me")) {
      return new Response(JSON.stringify({ user: crmProfile }), { status: crmStatus });
    }
    if (url.endsWith("/auth/v1/admin/users")) {
      return new Response(JSON.stringify({ msg: "already registered" }), { status: 422 });
    }
    if (url.endsWith("/auth/v1/admin/generate_link")) {
      return new Response(
        JSON.stringify({ id: SUPA_USER, email: "staff@aotms.test", hashed_token: "hash-123", verification_type: "magiclink" }),
        { status: 200 },
      );
    }
    return new Response("not found", { status: 404 });
  }) as typeof fetch;
  return calls;
}

const STAFF = { email: "Staff@AOTMS.test", name: "Test Staff", role: "manager", designation: "Sales", clientAccount: null };

test("a CRM staff token becomes a one-time Supabase token and an AOTMS seat", async () => {
  const calls = stubFetch(STAFF);
  const db = prisma();
  const result = await new CrmLoginService(config(), db as never).exchange(CRM_TOKEN);

  assert.deepEqual(result, { email: "staff@aotms.test", tokenHash: "hash-123", verificationType: "magiclink" });
  const me = calls.find((c) => c.url === "https://crm.example.test/api/auth/me");
  assert.equal((me?.init?.headers as Record<string, string>).Authorization, `Bearer ${CRM_TOKEN}`);
  assert.equal(db.members.length, 1);
  assert.deepEqual((db.members[0] as { create: unknown }).create, {
    workspaceId: WORKSPACE,
    userId: SUPA_USER,
    role: "MANAGER",
    designation: "Sales",
  });
  // An existing seat keeps the role its owner gave it.
  assert.deepEqual((db.members[0] as { update: unknown }).update, {});
});

test("a token the CRM rejects is 401 and touches nothing else", async () => {
  const calls = stubFetch(null, 401);
  const db = prisma();
  await assert.rejects(new CrmLoginService(config(), db as never).exchange(CRM_TOKEN), UnauthorizedException);
  assert.equal(calls.length, 1);
  assert.equal(db.members.length, 0);
});

test("a client business's CRM user is refused before any Supabase call", async () => {
  const calls = stubFetch({ ...STAFF, clientAccount: "665f0c0c0c0c0c0c0c0c0c0c" });
  await assert.rejects(new CrmLoginService(config(), prisma() as never).exchange(CRM_TOKEN), ForbiddenException);
  assert.ok(calls.every((c) => !c.url.includes("/auth/v1/")));
});

test("without the workspace setting the sign-in is 503 and the CRM is not asked", async () => {
  const calls = stubFetch(STAFF);
  await assert.rejects(
    new CrmLoginService(config({ AOTMS_WORKSPACE_ID: undefined }), prisma() as never).exchange(CRM_TOKEN),
    ServiceUnavailableException,
  );
  assert.equal(calls.length, 0);
});

test("a workspace id that does not exist is 503", async () => {
  stubFetch(STAFF);
  await assert.rejects(new CrmLoginService(config(), prisma(false) as never).exchange(CRM_TOKEN), ServiceUnavailableException);
});

test("staff without WhatsApp access get no session and no seat", async () => {
  const calls = stubFetch({ ...STAFF, role: "employee", productAccess: { whatsapp: false } });
  const db = prisma();
  await assert.rejects(new CrmLoginService(config(), db as never).exchange(CRM_TOKEN), /not part of your access/);
  assert.ok(calls.every((c) => !c.url.includes("/auth/v1/")));
  assert.equal(db.members.length, 0);
});

function seatsDb(found: string[]) {
  const seen: Record<string, unknown> = {};
  const record = (name: string, count = 0) => (input: unknown) => {
    seen[name] = input;
    return Promise.resolve({ count });
  };
  return {
    seen,
    workspace: { findUnique: async () => ({ ownerId: "owner" }) },
    workspaceMember: {
      findMany: async (input: unknown) => {
        seen.find = input;
        return found.map((userId) => ({ userId }));
      },
      deleteMany: record("seats", found.length),
    },
    followUpTask: { updateMany: record("tasks") },
    conversation: { updateMany: record("chats") },
    $transaction: (work: Promise<unknown>[]) => Promise.all(work),
  };
}

test("access sync removes refused staff from AOTMS's workspace only, never the owner", async () => {
  globalThis.fetch = (async () => new Response(JSON.stringify({ refused: ["Gone@AOTMS.test"] }), { status: 200 })) as typeof fetch;
  const db = seatsDb(["u1"]);
  assert.deepEqual(await new CrmLoginService(config(), db as never).syncAccess("ticket"), { removed: 1 });
  const where = (db.seen.find as { where: Record<string, unknown> }).where;
  assert.equal(where.workspaceId, WORKSPACE);
  assert.deepEqual(where.userId, { not: "owner" });
  assert.deepEqual(where.role, { not: "OWNER" });
  assert.deepEqual(where.user, { email: { in: ["gone@aotms.test"], mode: "insensitive" } });
  assert.deepEqual((db.seen.tasks as { data: unknown }).data, { assignedToUserId: "owner" });
});

test("access sync changes nothing when the CRM rejects the ticket or fails", async () => {
  const db = seatsDb(["u1"]);
  const service = new CrmLoginService(config(), db as never);
  globalThis.fetch = (async () => new Response("{}", { status: 401 })) as typeof fetch;
  await assert.rejects(service.syncAccess("ticket"), UnauthorizedException);
  globalThis.fetch = (async () => new Response("{}", { status: 200 })) as typeof fetch;
  await assert.rejects(service.syncAccess("ticket"), ServiceUnavailableException);
  assert.deepEqual(db.seen, {});
});
