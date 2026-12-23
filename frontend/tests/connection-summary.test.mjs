import assert from "node:assert/strict";
import { test } from "node:test";

import {
  connectedHeadline,
  connectionHeroCopy,
  connectionStatusLabel,
  connectionTooltip,
  connectionWebhookCopy,
} from "../src/lib/workspace/connection-summary.ts";

const status = (state, count, liveCount, reason = null) => ({
  state,
  count,
  liveCount,
  reason,
});

test("two numbers with one live reports the count and health", () => {
  const twoLive = status("live", 2, 1);

  assert.equal(connectedHeadline(twoLive), "2 numbers connected, 1 live");
  assert.equal(connectionStatusLabel(twoLive), "WhatsApp Live");
  assert.equal(connectionTooltip(twoLive), "WhatsApp: 2 numbers connected, 1 live");
});

test("all numbers live says so instead of repeating a ratio", () => {
  assert.equal(
    connectedHeadline(status("live", 2, 2)),
    "2 numbers connected, all live",
  );
  assert.equal(
    connectedHeadline(status("live", 3, 3)),
    "3 numbers connected, all live",
  );
});

test("a single live number stays singular and keeps the existing badge", () => {
  const one = status("live", 1, 1);

  assert.equal(connectedHeadline(one), "1 number connected, live");
  assert.equal(connectionStatusLabel(one), "WhatsApp Live");
  assert.equal(
    connectionHeroCopy(one),
    "Your WhatsApp Business Cloud API is connected and streaming live delivery, replies, and Meta billing.",
  );
  assert.equal(
    connectionWebhookCopy(one),
    "Receiving Meta webhook events normally.",
  );
});

test("multi-number hero copy names how many are live", () => {
  assert.match(
    connectionHeroCopy(status("live", 2, 1)),
    /^1 of 2 WhatsApp numbers are connected/,
  );
  assert.match(
    connectionHeroCopy(status("live", 2, 2)),
    /^All 2 WhatsApp numbers are connected/,
  );
  assert.match(
    connectionHeroCopy(status("pending", 2, 0)),
    /Connect or verify your WhatsApp Business numbers/,
  );
});

test("webhook copy reflects every number receiving", () => {
  assert.equal(
    connectionWebhookCopy(status("live", 2, 1)),
    "Receiving Meta webhook events on 1 of 2 numbers.",
  );
  assert.equal(
    connectionWebhookCopy(status("live", 2, 2)),
    "Receiving Meta webhook events on all 2 numbers.",
  );
  assert.equal(
    connectionWebhookCopy(status("pending", 2, 0)),
    "Configure your Meta webhook on every number to stream real-time events.",
  );
});

test("saved-but-unconfirmed numbers are counted as waiting, not live", () => {
  assert.equal(
    connectedHeadline(status("pending", 2, 0)),
    "2 numbers saved, waiting for Meta",
  );
  assert.equal(
    connectedHeadline(status("pending", 1, 0)),
    "1 number saved, waiting for Meta",
  );
  assert.equal(
    connectionStatusLabel(status("pending", 2, 0)),
    "Awaiting Meta Webhook",
  );
});

test("error state surfaces the credential reason on the first broken number", () => {
  const failed = status("error", 2, 0, "Meta no longer accepts these credentials.");

  assert.equal(
    connectedHeadline(failed),
    "2 numbers connected, none live — one needs attention",
  );
  assert.equal(connectionStatusLabel(failed), "Needs Attention");
  assert.equal(
    connectionTooltip(failed),
    "WhatsApp: 2 numbers connected, none live — one needs attention — Meta no longer accepts these credentials.",
  );
  assert.equal(
    connectionWebhookCopy(failed),
    "Meta no longer accepts these credentials.",
  );
});

test("nothing connected reads as empty without pretending a number exists", () => {
  const none = status("none", 0, 0);

  assert.equal(connectedHeadline(none), "No WhatsApp numbers connected");
  assert.equal(connectionStatusLabel(none), "Not Connected");
  assert.equal(connectionTooltip(none), "WhatsApp: No WhatsApp numbers connected");
});

test("counts are clamped so stale payloads cannot claim more live than connected", () => {
  const odd = status("live", 1, 4);

  assert.equal(connectedHeadline(odd), "1 number connected, live");
});
