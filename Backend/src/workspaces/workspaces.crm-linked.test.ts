import assert from "node:assert/strict";
import { test } from "node:test";

import type { AuthClaims } from "../auth/auth.types";
import { WorkspacesService } from "./workspaces.service";

/** Synthetic ids only. */
const AOTMS = "76d170bf-0000-4000-8000-000000000001";
const OWN = "99999999-0000-4000-8000-000000000002";
const USER = "11111111-1111-4111-8111-111111111111";

const claims = { id: USER, email: "staff@aotms.test" } as unknown as AuthClaims;

function harness(seats: { workspaceId: string; role: string }[], aotmsId?: string) {
  const prisma = {
    workspaceMember: {
      findFirst: async (input: { where: { workspaceId?: string } }) => {
        if (input.where.workspaceId) {
          return seats.find((s) => s.workspaceId === input.where.workspaceId) ?? null;
        }
        return seats[0] ?? null; // oldest first
      },
    },
    workspaceRoleAccess: { findMany: async () => [] },
  };
  const users = { syncFromClaims: async () => ({ id: USER, email: "staff@aotms.test", fullName: null }) };
  const config = { get: (key: string) => (key === "AOTMS_WORKSPACE_ID" ? aotmsId : undefined) };
  return new WorkspacesService(prisma as never, users as never, config as never);
}

test("a staff member with an older workspace of their own lands in AOTMS's", async () => {
  const service = harness(
    [
      { workspaceId: OWN, role: "OWNER" },
      { workspaceId: AOTMS, role: "AGENT" },
    ],
    AOTMS,
  );
  const context = await service.primaryFor(claims);
  assert.equal(context.workspaceId, AOTMS);
  assert.equal(context.role, "AGENT");
});

test("without the setting, the oldest membership still wins", async () => {
  const service = harness(
    [
      { workspaceId: OWN, role: "OWNER" },
      { workspaceId: AOTMS, role: "AGENT" },
    ],
    undefined,
  );
  assert.equal((await service.primaryFor(claims)).workspaceId, OWN);
});

test("a client's own workspace is unaffected", async () => {
  const service = harness([{ workspaceId: OWN, role: "OWNER" }], AOTMS);
  assert.equal((await service.primaryFor(claims)).workspaceId, OWN);
});
