// Run with Node 22.18+ from frontend: node --test tests/sso-link.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { readSsoLink } from "../src/lib/auth/sso-link.ts";

test("the CRM's WhatsApp link opens the dashboard", () => {
  assert.deepEqual(readSsoLink("#code=abc_-1&next=%2F"), { code: "abc_-1", next: "/workspace" });
  assert.deepEqual(readSsoLink("#code=abc"), { code: "abc", next: "/workspace" });
});
test("a link to one screen keeps that screen", () => {
  assert.equal(readSsoLink("#code=abc&next=%2Fwhatsapp-blast").next, "/whatsapp-blast");
});
test("a crafted next never leaves the site", () => {
  for (const bad of ["https://evil.test", "//evil.test", "/\\evil.test", "javascript:alert(1)", "/a?x=1"]) {
    assert.equal(readSsoLink(`#code=abc&next=${encodeURIComponent(bad)}`).next, "/workspace");
  }
});
test("no code is reported as empty", () => {
  assert.equal(readSsoLink("").code, "");
});
