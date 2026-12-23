// Run with Node 22.18+ from frontend: node --test tests/whatsapp-accounts.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import {
  accountHealth,
  accountSubtitle,
  accountTitle,
  isDisconnected,
  tokenExpiryLabel,
} from "../src/features/whatsapp/components/accounts.ts";

test("a card title prefers the label, then the phone, then Meta's name, then the id", () => {
  const base = {
    label: null,
    displayPhoneNumber: "+91 90000 00001",
    verifiedName: "Dosa",
    phoneNumberId: "1001",
  };

  assert.equal(accountTitle({ ...base, label: "  Main line  " }), "Main line");
  assert.equal(accountTitle(base), "+91 90000 00001");
  assert.equal(
    accountTitle({ ...base, displayPhoneNumber: "  ", verifiedName: "Dosa" }),
    "Dosa",
  );
  assert.equal(
    accountTitle({
      ...base,
      displayPhoneNumber: null,
      verifiedName: null,
    }),
    "Number ID 1001",
  );
});

test("the subtitle is whatever the title did not already say", () => {
  const base = {
    label: "Main line",
    displayPhoneNumber: "+91 90000 00001",
    verifiedName: "Dosa",
    phoneNumberId: "1001",
  };

  assert.equal(accountSubtitle(base), "+91 90000 00001");
  assert.equal(
    accountSubtitle({ ...base, label: null }),
    "Dosa",
  );
  assert.equal(
    accountSubtitle({
      ...base,
      label: "Dosa",
      displayPhoneNumber: null,
      verifiedName: "Dosa",
    }),
    null,
  );
});

test("disconnected rows are recognised and read as off", () => {
  const health = accountHealth({
    status: "DISCONNECTED",
    receiving: true,
  });

  assert.equal(isDisconnected({ status: "DISCONNECTED" }), true);
  assert.equal(isDisconnected({ status: "VERIFIED" }), false);
  assert.equal(health.tone, "off");
  assert.match(health.label, /history kept/);
  assert.equal(health.delivery, "Disconnected");
});

test("a failed number is an error before anything else", () => {
  const health = accountHealth({ status: "FAILED", receiving: true });

  assert.equal(health.tone, "error");
  assert.match(health.delivery, /credentials rejected/);
});

test("receiving makes a number live; otherwise it is waiting", () => {
  const live = accountHealth({ status: "VERIFIED", receiving: true });
  const pending = accountHealth({ status: "VERIFIED", receiving: false });

  assert.equal(live.tone, "live");
  assert.equal(live.delivery, "Meta events are arriving");
  assert.equal(pending.tone, "pending");
  assert.equal(pending.delivery, "No deliveries yet");
});

test("token expiry names never, invalid dates, expired and day counts", () => {
  const now = Date.parse("2026-11-12T00:00:00.000Z");

  assert.equal(tokenExpiryLabel(null, now), "Never expires");
  assert.equal(tokenExpiryLabel("not-a-date", now), "Never expires");
  assert.equal(tokenExpiryLabel("2026-11-11T00:00:00.000Z", now), "Expired — reconnect");
  assert.equal(tokenExpiryLabel("2026-11-13T00:00:00.000Z", now), "in 1 day");
  assert.equal(tokenExpiryLabel("2026-11-17T00:00:00.000Z", now), "in 5 days");
});
