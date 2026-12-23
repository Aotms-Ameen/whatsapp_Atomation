// Run with Node 22.18+ from frontend: node --test tests/whatsapp-number-scope.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import {
  accountFromSearch,
  findNumber,
  numberDetail,
  numberTitle,
  resolveAccountId,
  usableNumbers,
  withAccountQuery,
} from "../src/features/whatsapp/components/number-scope.ts";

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
  isDefault: false,
  status: "DISCONNECTED",
};

test("disconnected numbers are left out of the picker", () => {
  assert.deepEqual(
    usableNumbers([sales, disconnected, branch]).map((row) => row.id),
    ["acc-sales", "acc-branch"],
  );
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

test("number detail keeps the WABA and drops what the title already says", () => {
  assert.equal(
    numberDetail(sales),
    "+91 90000 00001 · Dosa HQ · Dosa Works · WABA waba-1",
  );
  assert.equal(numberDetail(branch), "Dosa Branch · WABA waba-2");
});

test("the requested number wins when usable, then default, then flagged default", () => {
  assert.equal(
    resolveAccountId([sales, branch], "acc-branch", "acc-sales"),
    "acc-branch",
  );
  assert.equal(
    resolveAccountId([sales, branch], "acc-gone", "acc-branch"),
    "acc-branch",
  );
  assert.equal(
    resolveAccountId([sales, branch], "acc-gone", null),
    "acc-sales",
  );
  assert.equal(
    resolveAccountId(
      [{ ...sales, isDefault: false }, branch],
      "acc-gone",
      null,
    ),
    "acc-sales",
  );
  assert.equal(resolveAccountId([], "acc-sales"), null);
});

test("a disconnected requested number falls through to a working one", () => {
  assert.equal(
    resolveAccountId([sales, branch], "acc-old", "acc-sales"),
    "acc-sales",
  );
});

test("number lookup matches either id field", () => {
  const aliased = { ...sales, id: "row-1", accountId: "acc-sales" };
  assert.equal(findNumber([aliased], "acc-sales")?.id, "row-1");
  assert.equal(findNumber([aliased], "row-1")?.id, "row-1");
  assert.equal(findNumber([aliased], "  "), null);
});

test("reading accountId from a search string treats blanks as absent", () => {
  assert.equal(
    accountFromSearch("?accountId=acc-branch&x=1"),
    "acc-branch",
  );
  assert.equal(accountFromSearch("?accountId=%20%20"), null);
  assert.equal(accountFromSearch(""), null);
});

test("links gain, replace and drop accountId without losing other parts", () => {
  assert.equal(
    withAccountQuery("/workspace/qr-codes", "acc-branch"),
    "/workspace/qr-codes?accountId=acc-branch",
  );
  assert.equal(
    withAccountQuery(
      "/workspace/qr-codes?accountId=acc-sales&view=grid",
      "acc-branch",
    ),
    "/workspace/qr-codes?accountId=acc-branch&view=grid",
  );
  assert.equal(
    withAccountQuery("/workspace/qr-codes?accountId=acc-sales", null),
    "/workspace/qr-codes",
  );
  assert.equal(
    withAccountQuery("/workspace/qr-codes#codes", "acc-sales"),
    "/workspace/qr-codes?accountId=acc-sales#codes",
  );
});
