import assert from "node:assert/strict";
import { test } from "node:test";

import { isAotmsNumber, numberMoveSql } from "./number-move";

const A = "11111111-1111-1111-1111-111111111111";
const B = "22222222-2222-2222-2222-222222222222";

test("only AOTMS's own number is recognised", () => {
  assert.equal(isAotmsNumber("+91 80199 74443"), true);
  assert.equal(isAotmsNumber(null), true);
  assert.equal(isAotmsNumber("+91 80199 42233"), false);
});

test("nothing but four UUIDs can reach the statement", () => {
  const plan = { accountId: A, from: A, to: B, movedBy: A, undo: A };
  assert.match(numberMoveSql(plan), /^\nDO \$move\$/);
  for (const key of ["accountId", "from", "to", "movedBy", "undo"] as const) {
    assert.throws(() => numberMoveSql({ ...plan, [key]: `${A}'; DROP TABLE users; --` }), /four UUIDs/);
  }
  assert.throws(() => numberMoveSql({ ...plan, to: A }), /already in that workspace/);
});

test("a move never deletes", () => {
  assert.doesNotMatch(numberMoveSql({ accountId: A, from: A, to: B, movedBy: A }), /\b(DELETE|TRUNCATE|DROP)\b/i);
});
