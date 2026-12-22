import assert from "node:assert/strict";
import { test } from "node:test";

import { judgeCrmProfile, workspaceRoleFor } from "./crm-staff";

test("CRM roles map to workspace roles, never to OWNER", () => {
  assert.equal(workspaceRoleFor("admin"), "ADMIN");
  assert.equal(workspaceRoleFor("Manager"), "MANAGER");
  assert.equal(workspaceRoleFor("employee"), "AGENT");
  assert.equal(workspaceRoleFor("caller"), "AGENT");
  assert.equal(workspaceRoleFor(undefined), "AGENT");
});

test("an approved AOTMS staff member is accepted, address lower-cased", () => {
  const verdict = judgeCrmProfile({
    email: " Staff@AOTMS.test ",
    name: "Test Staff",
    role: "employee",
    productAccess: { whatsapp: true },
    designation: "Tele Caller",
    approvalStatus: "approved",
    isActive: true,
    clientAccount: null,
  });
  assert.deepEqual(verdict, {
    ok: true,
    email: "staff@aotms.test",
    fullName: "Test Staff",
    designation: "Tele Caller",
    role: "AGENT",
  });
});

test("a client business's CRM user is refused", () => {
  const verdict = judgeCrmProfile({ email: "a@client.test", role: "admin", clientAccount: "665f0c0c0c0c0c0c0c0c0c0c" });
  assert.deepEqual(verdict, { ok: false, reason: "client-account" });
});

test("pending, rejected and inactive accounts are refused; an admin always passes", () => {
  assert.deepEqual(judgeCrmProfile({ email: "p@aotms.test", approvalStatus: "pending" }), { ok: false, reason: "inactive" });
  assert.deepEqual(judgeCrmProfile({ email: "r@aotms.test", approvalStatus: "rejected" }), { ok: false, reason: "inactive" });
  assert.deepEqual(judgeCrmProfile({ email: "i@aotms.test", isActive: false }), { ok: false, reason: "inactive" });
  assert.equal(judgeCrmProfile({ email: "boss@aotms.test", role: "admin", approvalStatus: "pending" }).ok, true);
});

test("a profile without an email is refused", () => {
  assert.deepEqual(judgeCrmProfile({ name: "No Email" }), { ok: false, reason: "no-email" });
  assert.deepEqual(judgeCrmProfile(null), { ok: false, reason: "no-email" });
});

test("staff need WhatsApp access in the CRM; an older CRM answer falls back to the role", () => {
  const email = "s@aotms.test";
  const no = { ok: false, reason: "no-access" };
  assert.deepEqual(judgeCrmProfile({ email, role: "employee", productAccess: { whatsapp: false } }), no);
  assert.deepEqual(judgeCrmProfile({ email, role: "manager", productAccess: { whatsapp: false } }), no);
  assert.equal(judgeCrmProfile({ email, role: "employee", productAccess: { whatsapp: true } }).ok, true);
  assert.deepEqual(judgeCrmProfile({ email, role: "employee" }), no);
  assert.equal(judgeCrmProfile({ email, role: "manager" }).ok, true);
  assert.equal(judgeCrmProfile({ email, role: "employee", accessProfile: "admin" }).ok, true);
});
