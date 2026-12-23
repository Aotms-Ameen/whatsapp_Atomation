import test from "node:test";
import assert from "node:assert/strict";
import {
  accountIdForWaba,
  findTemplateNumber,
  resolveTemplateAccountId,
  templateAccountFromSearch,
  templateNumberDetail,
  templateNumberTitle,
  usableTemplateNumbers,
  withTemplateAccountQuery,
} from "../src/features/templates/scope.ts";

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

test("disconnected numbers are left out of template pickers", () => {
  assert.deepEqual(
    usableTemplateNumbers([sales, disconnected, branch]).map((row) => row.id),
    ["acc-sales", "acc-branch"],
  );
});

test("number titles prefer label, then phone, then verified name, then id", () => {
  assert.equal(templateNumberTitle(sales), "Sales");
  assert.equal(templateNumberTitle(branch), "+91 90000 00002");
  assert.equal(
    templateNumberTitle({ ...branch, displayPhoneNumber: null }),
    "Dosa Branch",
  );
  assert.equal(
    templateNumberTitle({
      ...branch,
      displayPhoneNumber: "  ",
      verifiedName: null,
    }),
    "Number ID pn-branch",
  );
});

test("number detail keeps the WABA and drops what the title already says", () => {
  assert.equal(
    templateNumberDetail(sales),
    "+91 90000 00001 · Dosa HQ · Dosa Works · WABA waba-1",
  );
  assert.equal(
    templateNumberDetail(branch),
    "Dosa Branch · WABA waba-2",
  );
});

test("the requested number wins when usable, then default, then flagged default", () => {
  assert.equal(
    resolveTemplateAccountId([sales, branch], "acc-branch", "acc-sales"),
    "acc-branch",
  );
  assert.equal(
    resolveTemplateAccountId([sales, branch], "acc-gone", "acc-branch"),
    "acc-branch",
  );
  assert.equal(
    resolveTemplateAccountId([sales, branch], "acc-gone", null),
    "acc-sales",
  );
  assert.equal(
    resolveTemplateAccountId(
      [{ ...sales, isDefault: false }, branch],
      "acc-gone",
      null,
    ),
    "acc-sales",
  );
  assert.equal(resolveTemplateAccountId([], "acc-sales"), null);
});

test("a disconnected requested number falls through to a working one", () => {
  assert.equal(
    resolveTemplateAccountId(
      [sales, branch],
      "acc-old",
      "acc-sales",
    ),
    "acc-sales",
  );
});

test("account lookup matches either id field", () => {
  const aliased = { ...sales, id: "row-1", accountId: "acc-sales" };
  assert.equal(findTemplateNumber([aliased], "acc-sales")?.id, "row-1");
  assert.equal(findTemplateNumber([aliased], "row-1")?.id, "row-1");
  assert.equal(findTemplateNumber([aliased], "  "), null);
});

test("a WABA maps to one of its numbers, and legacy rows map to none", () => {
  assert.equal(accountIdForWaba([sales, branch], "waba-2"), "acc-branch");
  assert.equal(accountIdForWaba([sales, branch], " waba-1 "), "acc-sales");
  assert.equal(accountIdForWaba([sales, branch], "waba-9"), null);
  assert.equal(accountIdForWaba([sales, branch], null), null);
});

test("reading accountId from a search string treats blanks as absent", () => {
  assert.equal(
    templateAccountFromSearch("?accountId=acc-branch&x=1"),
    "acc-branch",
  );
  assert.equal(templateAccountFromSearch("?accountId=%20%20"), null);
  assert.equal(templateAccountFromSearch(""), null);
});

test("links gain, replace and drop accountId without losing other parts", () => {
  assert.equal(
    withTemplateAccountQuery("/workspace/templates/new", "acc-branch"),
    "/workspace/templates/new?accountId=acc-branch",
  );
  assert.equal(
    withTemplateAccountQuery(
      "/workspace/templates/new?accountId=acc-sales&draft=1",
      "acc-branch",
    ),
    "/workspace/templates/new?accountId=acc-branch&draft=1",
  );
  assert.equal(
    withTemplateAccountQuery("/workspace/templates?accountId=acc-sales", null),
    "/workspace/templates",
  );
  assert.equal(
    withTemplateAccountQuery("/workspace/templates#top", "acc-sales"),
    "/workspace/templates?accountId=acc-sales#top",
  );
});
