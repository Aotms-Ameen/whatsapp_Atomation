// Run with Node 22.18+ from frontend: node --test tests/workspace-path.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { workspacePath } from "../src/lib/workspace-path.ts";

test("business bookmarks resolve to the client workspace", () => {
  assert.equal(workspacePath("/automation"), "/workspace");
  for (const page of "inbox contacts campaigns crm qr-codes templates chatbot automations ai analytics whatsapp instagram team billing profile".split(" ")) {
    assert.equal(workspacePath("/automation/" + page), "/workspace/" + page);
  }
});
test("staff bookmarks stay separate from client pages", () => {
  for (const [from, to] of Object.entries({
    "/contacts": "contacts", "/whatsapp": "inbox", "/whatsapp-blast": "blasting",
    "/whatsapp-leads": "blasting", "/developer/clients": "clients",
    "/developer/clients/abc123": "clients/abc123", "/integrations": "integrations",
    "/integrations/setup/google-sheets": "integrations/setup/google-sheets",
    "/integrations/123": "integrations/123",
  })) assert.equal(workspacePath(from), "/workspace/aotms/" + to);
});
test("unrelated and malformed paths are untouched", () => {
  for (const path of ["/login", "/auth/callback", "/workspace/inbox", "/automation/aotms/inbox",
    "/automation/../login", "/developer/clients/..", "/integrations/%2F", "/automationx", "/api"]) {
    assert.equal(workspacePath(path), path);
  }
});
