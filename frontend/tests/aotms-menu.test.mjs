// Run with Node 22.18+ from frontend: node --test tests/aotms-menu.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { aotmsMenu } from "../src/features/chatbot/aotms-menu.ts";

const flow = aotmsMenu("f");
const ids = new Set(flow.cards.map((c) => c.id));

test("every button and rule leads to a card that exists", () => {
  assert.ok(ids.has(flow.rootCardId));
  assert.equal(ids.size, flow.cards.length);
  for (const c of flow.cards) for (const b of c.buttons) if (b.action.kind === "card") {
    assert.ok(ids.has(b.action.cardId), b.label);
    assert.notEqual(b.action.cardId, c.id);
  }
  for (const r of flow.rules) assert.ok(ids.has(r.replyCardId));
});
test("nothing is cut off by WhatsApp's limits", () => {
  for (const c of flow.cards) {
    assert.ok(c.buttons.length <= 10 && c.info.length <= 1024 && c.title.length <= 60, c.name);
    for (const b of c.buttons) assert.ok(b.label.length <= (c.buttons.length > 3 ? 24 : 20), b.label);
    if (c.openLabel) assert.ok(c.openLabel.length <= 20);
  }
});
test("a customer can always get back or reach a person", () => {
  for (const c of flow.cards) if (c.id !== flow.rootCardId && c.buttons.length) {
    assert.ok(c.buttons.some((b) => b.action.kind === "card" && b.action.cardId === flow.rootCardId), c.name);
  }
});

test("two inboxes: AOTMS sees who each is for, a client sees only Inbox", async () => {
  const source = await (await import("node:fs/promises")).readFile(
    new URL("../src/config/workspace-nav.ts", import.meta.url),
    "utf8",
  );
  assert.match(source, /title: "Inbox",\s+href: "\/workspace\/inbox",[\s\S]{0,120}crmTitle: "Customer Inbox"/);
  assert.match(source, /title: "Demo & Team Inbox",\s+href: "\/workspace\/aotms\/inbox"/);
  assert.match(source, /\(crmLinked && item\.crmTitle\) \|\| item\.title/);
});
