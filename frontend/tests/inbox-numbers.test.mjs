import test from "node:test";
import assert from "node:assert/strict";
import {
  INBOX_ACCOUNT_STORAGE_KEY,
  conversationAccountLabel,
  conversationAccountTitle,
  inboxAccountFromSearch,
  numberSubtitle,
  numberTitle,
  readRememberedAccountId,
  rememberInboxAccountId,
  resolveInboxAccountId,
  summaryFromNumber,
  threadBelongsToAccount,
  withInboxAccountQuery,
} from "../src/features/inbox/numbers.ts";

const sales = {
  id: "acc-sales",
  accountId: "acc-sales",
  phoneNumberId: "pn-sales",
  label: "Sales",
  isDefault: true,
  displayPhoneNumber: "+91 90000 00001",
  verifiedName: "Dosa HQ",
  status: "VERIFIED",
  source: "EMBEDDED_SIGNUP",
  live: true,
  counts: { open: 1, pending: 1, closed: 1, total: 3 },
  unread: 4,
};

const branch = {
  id: "acc-branch",
  accountId: "acc-branch",
  phoneNumberId: "pn-branch",
  label: null,
  isDefault: false,
  displayPhoneNumber: "+91 90000 00002",
  verifiedName: "Dosa Branch",
  status: "VERIFIED",
  source: "MANUAL",
  live: false,
  counts: { open: 2, pending: 0, closed: 1, total: 3 },
  unread: 7,
};

const counter = {
  ...branch,
  id: "acc-counter",
  accountId: "acc-counter",
  phoneNumberId: "pn-counter",
  displayPhoneNumber: "+91 90000 00003",
  verifiedName: "Dosa Counter",
  live: true,
  unread: 0,
};

test("the URL's number wins when it names a live number", () => {
  assert.equal(
    resolveInboxAccountId([sales, branch], {
      urlAccountId: "acc-branch",
      rememberedAccountId: "acc-sales",
      defaultAccountId: "acc-sales",
    }),
    "acc-branch",
  );
});

test("a stale or missing URL number falls to the remembered one", () => {
  assert.equal(
    resolveInboxAccountId([sales, branch], {
      urlAccountId: "acc-gone",
      rememberedAccountId: "acc-branch",
      defaultAccountId: "acc-sales",
    }),
    "acc-branch",
  );
  assert.equal(
    resolveInboxAccountId([sales, branch], {
      urlAccountId: "  ",
      rememberedAccountId: "acc-branch",
      defaultAccountId: "acc-sales",
    }),
    "acc-branch",
  );
  assert.equal(
    resolveInboxAccountId([sales, branch], {
      rememberedAccountId: "acc-branch",
      defaultAccountId: "acc-sales",
    }),
    "acc-branch",
  );
});

test("a stale remembered number falls to the workspace default", () => {
  assert.equal(
    resolveInboxAccountId([sales, branch], {
      urlAccountId: "acc-gone",
      rememberedAccountId: "acc-also-gone",
      defaultAccountId: "acc-sales",
    }),
    "acc-sales",
  );
  assert.equal(
    resolveInboxAccountId([sales, branch], {
      urlAccountId: "acc-gone",
      rememberedAccountId: "acc-also-gone",
      defaultAccountId: null,
    }),
    "acc-sales",
  );
});

test("a disconnected selected number falls back to a live inbox", () => {
  // acc-old was disconnected: the numbers endpoint leaves it out, so both the
  // URL and the browser's memory point at an id the list no longer has.
  assert.equal(
    resolveInboxAccountId([sales, branch], {
      urlAccountId: "acc-old",
      rememberedAccountId: "acc-old",
      defaultAccountId: "acc-sales",
    }),
    "acc-sales",
  );
});

test("with no default, the first live number is chosen; connected only still counts", () => {
  const unverified = { ...branch, id: "acc-new", accountId: "acc-new" };
  const awaiting = [unverified, counter];

  // No defaultId and no isDefault flag: first live, not merely first listed.
  assert.equal(resolveInboxAccountId(awaiting, {}), "acc-counter");

  // None have completed Meta's handshake yet: the first connected is still
  // shown so the owner can see it is waiting.
  const waiting = [
    { ...unverified, live: false },
    { ...counter, live: false },
  ];
  assert.equal(resolveInboxAccountId(waiting, {}), "acc-new");
});

test("no connected numbers resolves to null", () => {
  assert.equal(resolveInboxAccountId([], { urlAccountId: "acc-sales" }), null);
  assert.equal(resolveInboxAccountId([], { rememberedAccountId: "acc-sales" }), null);
});

test("accountId aliases are matched and the canonical id is returned", () => {
  const aliased = { ...sales, id: "row-1", accountId: "acc-sales" };
  assert.equal(
    resolveInboxAccountId([aliased], { urlAccountId: "acc-sales" }),
    "row-1",
  );
});

test("switching updates only accountId and keeps other query parameters", () => {
  assert.equal(
    withInboxAccountQuery("?conversation=c1&status=OPEN&assignee=me", "acc-branch"),
    "?conversation=c1&status=OPEN&assignee=me&accountId=acc-branch",
  );
  assert.equal(
    withInboxAccountQuery("?accountId=acc-sales&status=OPEN", "acc-branch"),
    "?accountId=acc-branch&status=OPEN",
  );
  assert.equal(
    withInboxAccountQuery("?accountId=acc-sales&status=OPEN", null),
    "?status=OPEN",
  );
  assert.equal(withInboxAccountQuery("", "acc-sales"), "?accountId=acc-sales");
  assert.equal(withInboxAccountQuery("?accountId=acc-sales", null), "");
  assert.equal(withInboxAccountQuery("accountId=acc-sales", ""), "");
});

test("reading accountId from a search string treats blanks as absent", () => {
  assert.equal(
    inboxAccountFromSearch("?conversation=c1&accountId=acc-branch"),
    "acc-branch",
  );
  assert.equal(inboxAccountFromSearch("?accountId=%20%20"), null);
  assert.equal(inboxAccountFromSearch("?status=OPEN"), null);
  assert.equal(inboxAccountFromSearch(""), null);
});

test("an open thread stays only on the number that owns it", () => {
  assert.equal(threadBelongsToAccount("acc-sales", "acc-sales"), true);
  assert.equal(threadBelongsToAccount("acc-sales", "acc-branch"), false);
  assert.equal(threadBelongsToAccount("acc-sales", null), false);
  assert.equal(threadBelongsToAccount(null, "acc-sales"), false);
  assert.equal(threadBelongsToAccount(undefined, "acc-sales"), false);
  assert.equal(threadBelongsToAccount("", "acc-sales"), false);
});

test("number titles prefer label, then phone, then verified name, then id", () => {
  assert.equal(numberTitle(sales), "Sales");
  assert.equal(numberTitle(branch), "+91 90000 00002");
  assert.equal(
    numberTitle({ ...branch, displayPhoneNumber: null }),
    "Dosa Branch",
  );
  assert.equal(
    numberTitle({
      ...branch,
      displayPhoneNumber: "  ",
      verifiedName: null,
    }),
    "Number ID pn-branch",
  );
});

test("number subtitles add the details the title could not show", () => {
  assert.equal(numberSubtitle(sales), "+91 90000 00001");
  assert.equal(numberSubtitle(branch), "Dosa Branch");
  assert.equal(
    numberSubtitle({ ...branch, verifiedName: "+91 90000 00002" }),
    null,
  );
  assert.equal(
    numberSubtitle({ ...branch, displayPhoneNumber: null, verifiedName: null }),
    null,
  );
});

test("a conversation's number prefers the display phone in the thread header", () => {
  assert.equal(
    conversationAccountLabel({
      label: "Sales",
      displayPhoneNumber: "+91 90000 00001",
      verifiedName: "Dosa HQ",
    }),
    "+91 90000 00001",
  );
  assert.equal(
    conversationAccountLabel({
      label: "Sales",
      displayPhoneNumber: null,
      verifiedName: "Dosa HQ",
    }),
    "Sales",
  );
  assert.equal(conversationAccountLabel(null), null);
  assert.equal(
    conversationAccountTitle({
      label: "Sales",
      displayPhoneNumber: "+91 90000 00001",
      verifiedName: "Dosa HQ",
    }),
    "Sales · Dosa HQ · +91 90000 00001",
  );
  assert.equal(
    conversationAccountTitle({
      label: null,
      displayPhoneNumber: "+91 90000 00002",
      verifiedName: null,
    }),
    "+91 90000 00002",
  );
  assert.equal(
    conversationAccountTitle({ label: " ", displayPhoneNumber: "", verifiedName: null }),
    null,
  );
});

test("the provisional summary carries the selected number's facts", () => {
  const summary = summaryFromNumber(branch);

  assert.deepEqual(summary, {
    channel: {
      phoneNumberId: "pn-branch",
      display: "+91 90000 00002",
      verifiedName: "Dosa Branch",
      source: "MANUAL",
      live: false,
    },
    counts: { open: 2, pending: 0, closed: 1, total: 3 },
    unread: 7,
  });
  // A copy, not the same object: mutating it must not touch the list row.
  summary.counts.open = 99;
  assert.equal(branch.counts.open, 2);
});

test("the remembered number is stored and cleared defensively", () => {
  const data = new Map();
  const storage = {
    getItem: (key) => (data.has(key) ? data.get(key) : null),
    setItem: (key, value) => data.set(key, value),
    removeItem: (key) => data.delete(key),
  };

  assert.equal(readRememberedAccountId(storage), null);
  rememberInboxAccountId("acc-branch", storage);
  assert.equal(data.get(INBOX_ACCOUNT_STORAGE_KEY), "acc-branch");
  assert.equal(readRememberedAccountId(storage), "acc-branch");
  rememberInboxAccountId("  ", storage);
  assert.equal(data.has(INBOX_ACCOUNT_STORAGE_KEY), false);
  assert.equal(readRememberedAccountId(storage), null);
  assert.equal(readRememberedAccountId(null), null);
});

test("unavailable storage never breaks the inbox", () => {
  const broken = {
    getItem: () => {
      throw new Error("denied");
    },
    setItem: () => {
      throw new Error("denied");
    },
    removeItem: () => {
      throw new Error("denied");
    },
  };

  assert.equal(readRememberedAccountId(broken), null);
  assert.doesNotThrow(() => rememberInboxAccountId("acc-sales", broken));
  assert.doesNotThrow(() => rememberInboxAccountId(null, broken));
});
