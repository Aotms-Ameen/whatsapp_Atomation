import assert from "node:assert/strict";
import { test } from "node:test";

import {
  creatorAccountTarget,
  openCreatorAccounts,
  showsCreatorPicker,
} from "../src/features/ai-assistant/account-picker.ts";

const account = (
  id,
  status = "CONNECTED",
  channel = "WHATSAPP",
  display = id,
) => ({ id, channel, display, status });

test("a disconnected account is not offered for a new agent", () => {
  const accounts = [
    account("num-a", "CONNECTED", "WHATSAPP", "+91 98000 00001"),
    account("num-b", "DISCONNECTED", "WHATSAPP", "+91 98000 00002"),
    account("num-c", "TOKEN_EXPIRED", "WHATSAPP", "+91 98000 00003"),
  ];

  assert.deepEqual(
    openCreatorAccounts(accounts).map((row) => row.id),
    ["num-a", "num-c"],
  );
});

test("one open account is not a choice, two are", () => {
  assert.equal(showsCreatorPicker([account("num-a")]), false);
  assert.equal(
    showsCreatorPicker([account("num-a"), account("num-b", "DISCONNECTED")]),
    false,
  );
  assert.equal(
    showsCreatorPicker([account("num-a"), account("num-b")]),
    true,
  );
});

test("two connected WhatsApp numbers surface the picker", () => {
  const accounts = [
    account("num-a", "CONNECTED", "WHATSAPP", "+91 98000 00001"),
    account("num-b", "CONNECTED", "WHATSAPP", "+91 98000 00002"),
  ];

  assert.equal(showsCreatorPicker(accounts), true);
  assert.equal(creatorAccountTarget(accounts, null), "num-a");
});

test("the creator keeps the account the owner picked", () => {
  const accounts = [account("num-a"), account("num-b"), account("ig-1", "CONNECTED", "INSTAGRAM", "@shop")];

  assert.equal(creatorAccountTarget(accounts, "num-b"), "num-b");
  assert.equal(creatorAccountTarget(accounts, "ig-1"), "ig-1");
});

test("a chosen account that was disconnected falls back to the first open account", () => {
  const accounts = [
    account("num-a", "CONNECTED", "WHATSAPP", "+91 98000 00001"),
    account("num-b", "DISCONNECTED", "WHATSAPP", "+91 98000 00002"),
  ];

  assert.equal(creatorAccountTarget(accounts, "num-b"), "num-a");
});

test("no open account leaves no target, so create stays disabled", () => {
  assert.equal(creatorAccountTarget([], null), null);
  assert.equal(
    creatorAccountTarget([account("num-a", "DISCONNECTED")], "num-a"),
    null,
  );
});
