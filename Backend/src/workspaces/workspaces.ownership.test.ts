import assert from "node:assert/strict";
import { test } from "node:test";
import {
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from "@nestjs/common";

import type { AuthClaims } from "../auth/auth.types";
import { WorkspacesService, ownershipRefusal } from "./workspaces.service";

const OWNER = "11111111-1111-1111-1111-111111111111";
const MEMBER = "33333333-3333-3333-3333-333333333333";
const STRANGER = "44444444-4444-4444-4444-444444444444";

test("only the main owner may hand over, to someone else on the team", () => {
  const ok = { callerIsOwner: true, self: false, targetIsMember: true };
  assert.equal(ownershipRefusal(ok), null);
  assert.ok(ownershipRefusal({ ...ok, callerIsOwner: false }) instanceof ForbiddenException);
  assert.ok(ownershipRefusal({ ...ok, self: true }) instanceof ConflictException);
  assert.ok(ownershipRefusal({ ...ok, targetIsMember: false }) instanceof NotFoundException);
});

function harness(callerId: string, recordedOwner = OWNER) {
  const writes: unknown[] = [];
  const tx = {
    workspace: {
      findUniqueOrThrow: async () => ({ ownerId: recordedOwner }),
      update: async (input: unknown) => { writes.push(["workspace", input]); },
    },
    workspaceMember: {
      findUnique: async (input: { where: { workspaceId_userId: { userId: string } } }) =>
        input.where.workspaceId_userId.userId === STRANGER ? null : { userId: MEMBER },
      update: async (input: unknown) => { writes.push(["member", input]); },
    },
  };
  const prisma = {
    workspaceMember: { findFirst: async () => ({ workspaceId: "ws-1", role: "OWNER" }) },
    $transaction: async (run: (t: typeof tx) => Promise<unknown>) => run(tx),
  };
  const users = { syncFromClaims: async () => ({ id: callerId }) };
  const claims = { id: callerId } as unknown as AuthClaims;
  return {
    claims,
    writes,
    service: new WorkspacesService(prisma as unknown as never, users as unknown as never),
  };
}

test("a transfer moves the owner seat and makes the old owner an Admin", async () => {
  const { service, claims, writes } = harness(OWNER);
  assert.deepEqual(await service.transferOwnership(claims, MEMBER), { ownerId: MEMBER });
  assert.deepEqual(writes, [
    ["workspace", { where: { id: "ws-1" }, data: { ownerId: MEMBER } }],
    ["member", { where: { workspaceId_userId: { workspaceId: "ws-1", userId: MEMBER } }, data: { role: "OWNER" } }],
    ["member", { where: { workspaceId_userId: { workspaceId: "ws-1", userId: OWNER } }, data: { role: "ADMIN" } }],
  ]);
});

test("a second owner cannot take the seat, and nothing is written", async () => {
  const { service, claims, writes } = harness(MEMBER);
  await assert.rejects(service.transferOwnership(claims, MEMBER), ForbiddenException);
  assert.deepEqual(writes, []);
});

test("someone who is not on the team cannot receive it", async () => {
  const { service, claims, writes } = harness(OWNER);
  await assert.rejects(service.transferOwnership(claims, STRANGER), NotFoundException);
  assert.deepEqual(writes, []);
});
