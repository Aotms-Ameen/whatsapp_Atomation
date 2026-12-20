import assert from "node:assert/strict";
import test from "node:test";
import { canViewDirectory, summarizeWorkspace } from "./directory";

const owner = { workspaceId: "company", role: "OWNER", userId: "primary" };

test("directory requires the recorded owner in the configured workspace", () => {
  assert.equal(canViewDirectory("company", owner, "primary"), true);
  assert.equal(canViewDirectory(undefined, owner, "primary"), false);
  assert.equal(canViewDirectory("company", owner, undefined), false);
  assert.equal(canViewDirectory("company", owner, "someone-else"), false);
  assert.equal(canViewDirectory("company", { ...owner, workspaceId: "client" }, "primary"), false);
  for (const role of ["AGENT", "MANAGER", "ADMIN"]) {
    assert.equal(canViewDirectory("company", { ...owner, role }, "primary"), false);
  }
});

test("summaries exclude customer records, identifiers and disconnected numbers", () => {
  const source = {
    name: "Demo", plan: "STARTER", replyMode: "TEST", ownerId: "private",
    _count: { members: 2, messages: 9 }, contacts: ["private"],
    whatsapp: [
      { status: "VERIFIED", lastEventAt: new Date(5000), phone: "private" },
      { status: "FAILED", lastEventAt: null },
      { status: "DISCONNECTED", lastEventAt: new Date(8000) },
    ],
  };
  assert.deepEqual(summarizeWorkspace(source), {
    name: "Demo", plan: "STARTER", replyMode: "TEST", members: 2, messages: 9,
    numbers: 2, verified: 1, lastEvent: new Date(5000).toISOString(),
  });
  assert.equal(summarizeWorkspace({ ...source, whatsapp: [] }).lastEvent, null);
});
