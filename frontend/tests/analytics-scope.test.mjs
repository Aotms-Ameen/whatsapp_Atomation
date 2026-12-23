// Run with Node 22.18+ from frontend: node --test tests/analytics-scope.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import {
  analyticsAccountFromSearch,
  analyticsNumberDetail,
  analyticsNumberTitle,
  findAnalyticsNumber,
  resolveAnalyticsAccountId,
  usableAnalyticsNumbers,
  withAnalyticsAccountQuery,
} from "../src/features/analytics/scope.ts";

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

test("disconnected numbers are left out of the analytics picker", () => {
  assert.deepEqual(
    usableAnalyticsNumbers([sales, disconnected, branch]).map((row) => row.id),
    ["acc-sales", "acc-branch"],
  );
});

test("analytics number titles prefer label, then phone, then verified name, then id", () => {
  assert.equal(analyticsNumberTitle(sales), "Sales");
  assert.equal(analyticsNumberTitle(branch), "+91 90000 00002");
  assert.equal(
    analyticsNumberTitle({ ...branch, displayPhoneNumber: null }),
    "Dosa Branch",
  );
  assert.equal(
    analyticsNumberTitle({
      ...branch,
      displayPhoneNumber: "  ",
      verifiedName: null,
    }),
    "Number ID pn-branch",
  );
});

test("analytics number detail keeps the WABA and drops what the title already says", () => {
  assert.equal(
    analyticsNumberDetail(sales),
    "+91 90000 00001 · Dosa HQ · Dosa Works · WABA waba-1",
  );
  assert.equal(analyticsNumberDetail(branch), "Dosa Branch · WABA waba-2");
});

test("the requested analytics number wins when usable, then default, then flagged default", () => {
  assert.equal(
    resolveAnalyticsAccountId([sales, branch], "acc-branch", "acc-sales"),
    "acc-branch",
  );
  assert.equal(
    resolveAnalyticsAccountId([sales, branch], "acc-gone", "acc-branch"),
    "acc-branch",
  );
  assert.equal(
    resolveAnalyticsAccountId([sales, branch], "acc-gone", null),
    "acc-sales",
  );
  assert.equal(
    resolveAnalyticsAccountId(
      [{ ...sales, isDefault: false }, branch],
      "acc-gone",
      null,
    ),
    "acc-sales",
  );
  assert.equal(resolveAnalyticsAccountId([], "acc-sales"), null);
});

test("a disconnected requested number falls through to a working one", () => {
  assert.equal(
    resolveAnalyticsAccountId([sales, branch], "acc-old", "acc-sales"),
    "acc-sales",
  );
});

test("analytics number lookup matches either id field", () => {
  const aliased = { ...sales, id: "row-1", accountId: "acc-sales" };
  assert.equal(findAnalyticsNumber([aliased], "acc-sales")?.id, "row-1");
  assert.equal(findAnalyticsNumber([aliased], "row-1")?.id, "row-1");
  assert.equal(findAnalyticsNumber([aliased], "  "), null);
});

test("reading accountId from an analytics search string treats blanks as absent", () => {
  assert.equal(
    analyticsAccountFromSearch("?accountId=acc-branch&x=1"),
    "acc-branch",
  );
  assert.equal(analyticsAccountFromSearch("?accountId=%20%20"), null);
  assert.equal(analyticsAccountFromSearch(""), null);
});

test("analytics links gain, replace and drop accountId without losing other parts", () => {
  assert.equal(
    withAnalyticsAccountQuery("/workspace/analytics", "acc-branch"),
    "/workspace/analytics?accountId=acc-branch",
  );
  assert.equal(
    withAnalyticsAccountQuery(
      "/workspace/analytics?accountId=acc-sales&from=2026-12-01",
      "acc-branch",
    ),
    "/workspace/analytics?accountId=acc-branch&from=2026-12-01",
  );
  assert.equal(
    withAnalyticsAccountQuery("/workspace/analytics?accountId=acc-sales", null),
    "/workspace/analytics",
  );
  assert.equal(
    withAnalyticsAccountQuery("/workspace/analytics#spend", "acc-sales"),
    "/workspace/analytics?accountId=acc-sales#spend",
  );
});
