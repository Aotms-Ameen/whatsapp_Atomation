import test from "node:test";
import assert from "node:assert/strict";
import {
  campaignSenderSummary,
  campaignSenderTitle,
  defaultSenderNumber,
  findSenderNumber,
  liveSenderNumbers,
  resolveSenderAccountId,
  senderFormProblem,
  senderNumberDetail,
  senderNumberTitle,
  senderOptions,
  templateFitsSenderWaba,
  templatesForSender,
} from "../src/features/campaigns/sender.ts";

const sales = {
  id: "acc-sales",
  accountId: "acc-sales",
  label: "Sales",
  isDefault: true,
  phoneNumberId: "pn-sales",
  displayPhoneNumber: "+91 90000 00001",
  verifiedName: "Dosa HQ",
  businessAccountId: "waba-1",
  businessName: "Dosa Works",
  status: "VERIFIED",
  source: "EMBEDDED_SIGNUP",
};

const sameWaba = {
  ...sales,
  id: "acc-sales-2",
  accountId: "acc-sales-2",
  label: "Sales 2",
  isDefault: false,
  phoneNumberId: "pn-sales-2",
  displayPhoneNumber: "+91 90000 00003",
};

const branch = {
  ...sales,
  id: "acc-branch",
  accountId: "acc-branch",
  label: null,
  isDefault: false,
  phoneNumberId: "pn-branch",
  displayPhoneNumber: "+91 90000 00002",
  verifiedName: "Dosa Branch",
  businessAccountId: "waba-2",
  businessName: null,
  source: "MANUAL",
};

const disconnected = {
  ...sales,
  id: "acc-old",
  accountId: "acc-old",
  label: "Old",
  isDefault: false,
  status: "DISCONNECTED",
};

const tplA = { id: "tpl-a", businessAccountId: "waba-1" };
const tplB = { id: "tpl-b", businessAccountId: "waba-2" };
const tplLegacy = { id: "tpl-legacy", businessAccountId: null };

test("disconnected numbers are left out of the live sender list", () => {
  assert.deepEqual(
    liveSenderNumbers([sales, disconnected, branch]).map((row) => row.id),
    ["acc-sales", "acc-branch"],
  );
});

test("sender titles prefer label, then phone, then verified name, then id", () => {
  assert.equal(senderNumberTitle(sales), "Sales");
  assert.equal(senderNumberTitle(branch), "+91 90000 00002");
  assert.equal(
    senderNumberTitle({ ...branch, displayPhoneNumber: null }),
    "Dosa Branch",
  );
  assert.equal(
    senderNumberTitle({
      ...branch,
      displayPhoneNumber: "  ",
      verifiedName: null,
    }),
    "Number ID pn-branch",
  );
});

test("sender detail keeps the WABA and drops what the title already says", () => {
  assert.equal(
    senderNumberDetail(sales),
    "+91 90000 00001 · Dosa HQ · Dosa Works · WABA waba-1",
  );
  assert.equal(senderNumberDetail(branch), "Dosa Branch · WABA waba-2");
});

test("sender lookup matches either id field", () => {
  const aliased = { ...sales, id: "row-1", accountId: "acc-sales" };
  assert.equal(findSenderNumber([aliased], "acc-sales")?.id, "row-1");
  assert.equal(findSenderNumber([aliased], "row-1")?.id, "row-1");
  assert.equal(findSenderNumber([aliased], "  "), null);
});

test("default sender prefers stated default, then flag, then first live", () => {
  assert.equal(
    defaultSenderNumber([sales, branch], "acc-branch")?.id,
    "acc-branch",
  );
  assert.equal(defaultSenderNumber([sales, branch], null)?.id, "acc-sales");
  assert.equal(
    defaultSenderNumber([{ ...sales, isDefault: false }, branch], null)?.id,
    "acc-sales",
  );
  assert.equal(defaultSenderNumber([], "acc-sales"), null);
});

test("resolveSenderAccountId honours a requested live number first", () => {
  assert.equal(
    resolveSenderAccountId([sales, branch], "acc-branch", "acc-sales"),
    "acc-branch",
  );
  assert.equal(
    resolveSenderAccountId([sales, branch], "acc-old", "acc-sales"),
    "acc-sales",
  );
  assert.equal(resolveSenderAccountId([], "acc-sales"), null);
});

test("a template fits only a number on its WABA", () => {
  assert.equal(templateFitsSenderWaba("waba-1", sales, sales), true);
  assert.equal(templateFitsSenderWaba(" waba-1 ", sales, sales), true);
  assert.equal(templateFitsSenderWaba("waba-2", sales, sales), false);
  assert.equal(templateFitsSenderWaba("waba-1", null, sales), false);
});

test("legacy templates without a WABA follow the default number's WABA", () => {
  assert.equal(templateFitsSenderWaba(null, sales, sales), true);
  assert.equal(templateFitsSenderWaba(null, sameWaba, sales), true);
  assert.equal(templateFitsSenderWaba(null, branch, sales), false);
  assert.equal(templateFitsSenderWaba(null, sales, null), false);
});

test("templatesForSender keeps only the sender's WABA, legacy included", () => {
  const all = [tplA, tplB, tplLegacy];

  assert.deepEqual(
    templatesForSender(all, sales, sales).map((row) => row.id),
    ["tpl-a", "tpl-legacy"],
  );
  assert.deepEqual(
    templatesForSender(all, branch, sales).map((row) => row.id),
    ["tpl-b"],
  );
  assert.deepEqual(templatesForSender(all, null, sales), []);
});

test("sender options list live numbers and append a non-live pin", () => {
  const plain = senderOptions([sales, disconnected, branch], null);
  assert.deepEqual(
    plain.map((row) => [row.id, row.live]),
    [
      ["acc-sales", true],
      ["acc-branch", true],
    ],
  );

  assert.equal(
    senderOptions([sales, disconnected, branch], "acc-sales").length,
    2,
  );

  const stale = senderOptions([sales, disconnected, branch], "acc-old");
  assert.equal(stale.length, 3);
  assert.equal(stale[2].id, "acc-old");
  assert.equal(stale[2].live, false);
  assert.match(stale[2].detail, /Disconnected/);

  const gone = senderOptions([sales, branch], "acc-gone");
  assert.deepEqual(gone[2], {
    id: "acc-gone",
    title: "Removed number",
    detail: "This number is no longer in the workspace.",
    live: false,
  });
});

test("a failed or loading number read blocks the form with one line", () => {
  const base = {
    loading: false,
    failed: false,
    editing: false,
    selectedSenderId: "acc-sales",
    baselineSenderId: null,
    selectedNumber: sales,
    template: tplA,
    defaultNumber: sales,
  };

  assert.match(
    senderFormProblem({ ...base, failed: true }),
    /could not be read/,
  );
  assert.match(
    senderFormProblem({ ...base, loading: true }),
    /Reading the numbers/,
  );
});

test("creating needs a live sender that fits the chosen template", () => {
  const base = {
    loading: false,
    failed: false,
    editing: false,
    selectedSenderId: "acc-sales",
    baselineSenderId: null,
    selectedNumber: sales,
    template: tplA,
    defaultNumber: sales,
  };

  assert.equal(senderFormProblem(base), null);
  assert.equal(senderFormProblem({ ...base, template: null }), null);
  assert.match(
    senderFormProblem({ ...base, selectedSenderId: null }),
    /Connect a WhatsApp number before creating a campaign/,
  );
  assert.match(
    senderFormProblem({
      ...base,
      selectedSenderId: "acc-old",
      selectedNumber: disconnected,
    }),
    /Choose a live WhatsApp number/,
  );
  assert.match(
    senderFormProblem({ ...base, template: tplB }),
    /same WhatsApp Business account/,
  );
  assert.match(
    senderFormProblem({ ...base, selectedNumber: null }),
    /Choose a live WhatsApp number/,
  );
});

test("editing keeps an untouched disconnected pin saveable", () => {
  const base = {
    loading: false,
    failed: false,
    editing: true,
    selectedSenderId: "acc-old",
    baselineSenderId: "acc-old",
    selectedNumber: disconnected,
    template: tplA,
    defaultNumber: sales,
  };

  assert.equal(senderFormProblem(base), null);

  assert.equal(
    senderFormProblem({
      ...base,
      selectedSenderId: "acc-sales",
      selectedNumber: sales,
    }),
    null,
  );
});

test("editing an unpinned draft with no live number may still save", () => {
  const base = {
    loading: false,
    failed: false,
    editing: true,
    selectedSenderId: null,
    baselineSenderId: null,
    selectedNumber: null,
    template: tplA,
    defaultNumber: null,
  };

  assert.equal(senderFormProblem(base), null);
});

test("moving the sender validates the new number and the template WABA", () => {
  const base = {
    loading: false,
    failed: false,
    editing: true,
    selectedSenderId: "acc-branch",
    baselineSenderId: "acc-sales",
    selectedNumber: branch,
    template: tplA,
    defaultNumber: sales,
  };

  assert.match(
    senderFormProblem(base),
    /same WhatsApp Business account/,
  );

  assert.equal(
    senderFormProblem({
      ...base,
      template: tplB,
    }),
    null,
  );

  assert.equal(
    senderFormProblem({
      ...base,
      selectedSenderId: "acc-sales-2",
      selectedNumber: sameWaba,
      template: tplA,
    }),
    null,
  );

  assert.match(
    senderFormProblem({
      ...base,
      selectedSenderId: "acc-old",
      selectedNumber: disconnected,
      template: tplA,
    }),
    /Choose a live WhatsApp number/,
  );
});

test("campaignSenderTitle falls back to Removed number only when the row is gone", () => {
  assert.equal(campaignSenderTitle({ ...sales, id: "acc-sales" }), "Sales");
  assert.equal(
    campaignSenderTitle({
      id: "acc-sales",
      label: null,
      displayPhoneNumber: "+91 90000 00001",
      verifiedName: "Dosa HQ",
      status: "VERIFIED",
    }),
    "+91 90000 00001",
  );
  assert.equal(
    campaignSenderTitle({
      id: "acc-sales",
      label: null,
      displayPhoneNumber: null,
      verifiedName: "Dosa HQ",
      status: "VERIFIED",
    }),
    "Dosa HQ",
  );
  assert.equal(
    campaignSenderTitle({
      id: "acc-sales",
      label: null,
      displayPhoneNumber: null,
      verifiedName: null,
      status: "VERIFIED",
    }),
    "WhatsApp number",
  );
  assert.equal(
    campaignSenderTitle({
      id: "acc-gone",
      label: null,
      displayPhoneNumber: null,
      verifiedName: null,
      status: null,
    }),
    "Removed number",
  );
});

test("an unpinned campaign shows the default number and says it is pending", () => {
  const summary = campaignSenderSummary({
    whatsappAccountId: null,
    sender: {
      id: "acc-sales",
      label: "Sales",
      displayPhoneNumber: "+91 90000 00001",
      verifiedName: "Dosa HQ",
      status: "VERIFIED",
    },
  });

  assert.equal(summary.title, "Sales");
  assert.equal(summary.pending, true);
  assert.match(summary.detail, /Default number, pinned on first send/);
  assert.match(summary.detail, /\+91 90000 00001/);
});

test("a pinned campaign names its sender, status and remaining facts", () => {
  const summary = campaignSenderSummary({
    whatsappAccountId: "acc-sales",
    sender: {
      id: "acc-sales",
      label: null,
      displayPhoneNumber: "+91 90000 00001",
      verifiedName: "Dosa HQ",
      status: "VERIFIED",
    },
  });

  assert.equal(summary.title, "+91 90000 00001");
  assert.equal(summary.pending, false);
  assert.equal(summary.detail, "Dosa HQ");

  const cut = campaignSenderSummary({
    whatsappAccountId: "acc-old",
    sender: {
      id: "acc-old",
      label: "Old",
      displayPhoneNumber: "+91 90000 00009",
      verifiedName: "Dosa Old",
      status: "DISCONNECTED",
    },
  });

  assert.equal(cut.title, "Old");
  assert.match(cut.detail, /^Disconnected · /);
  assert.match(cut.detail, /\+91 90000 00009/);
});

test("a removed pin keeps its id with nothing left to name it", () => {
  const summary = campaignSenderSummary({
    whatsappAccountId: "acc-gone",
    sender: {
      id: "acc-gone",
      label: null,
      displayPhoneNumber: null,
      verifiedName: null,
      status: null,
    },
  });

  assert.equal(summary.title, "Removed number");
  assert.equal(summary.detail, "This number is no longer in the workspace.");
  assert.equal(summary.pending, false);
});

test("no connected sender and no pin reads as no number connected", () => {
  const summary = campaignSenderSummary({
    whatsappAccountId: null,
    sender: null,
  });

  assert.equal(summary.title, "No number connected");
  assert.equal(summary.pending, true);
  assert.match(summary.detail, /default number once one is connected/);
});
