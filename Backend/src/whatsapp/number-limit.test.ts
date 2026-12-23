import assert from "node:assert/strict";
import { test } from "node:test";

import type { ConfigService } from "@nestjs/config";

import {
  DEFAULT_MAX_NUMBERS_PER_WORKSPACE,
  maxNumbersPerWorkspace,
} from "./number-limit";

function configWith(value: unknown): Pick<ConfigService, "get"> {
  return {
    get: (key: string) =>
      key === "WHATSAPP_MAX_NUMBERS_PER_WORKSPACE" ? value : undefined,
  } as Pick<ConfigService, "get">;
}

test("the number cap defaults when the environment leaves it unset", () => {
  assert.equal(
    maxNumbersPerWorkspace(configWith(undefined)),
    DEFAULT_MAX_NUMBERS_PER_WORKSPACE,
  );
});

test("a valid environment value sets the cap for every plan", () => {
  assert.equal(maxNumbersPerWorkspace(configWith("5")), 5);
  assert.equal(maxNumbersPerWorkspace(configWith(3)), 3);
  assert.equal(maxNumbersPerWorkspace(configWith("2.9")), 2);
});

test("an invalid or too-small cap falls back to the default instead of blocking all numbers", () => {
  assert.equal(
    maxNumbersPerWorkspace(configWith("not-a-number")),
    DEFAULT_MAX_NUMBERS_PER_WORKSPACE,
  );
  assert.equal(
    maxNumbersPerWorkspace(configWith("0")),
    DEFAULT_MAX_NUMBERS_PER_WORKSPACE,
  );
  assert.equal(
    maxNumbersPerWorkspace(configWith("-1")),
    DEFAULT_MAX_NUMBERS_PER_WORKSPACE,
  );
});

test("a failing config read falls back to the default", () => {
  const broken = {
    get: () => {
      throw new Error("config unavailable");
    },
  } as unknown as Pick<ConfigService, "get">;

  assert.equal(
    maxNumbersPerWorkspace(broken),
    DEFAULT_MAX_NUMBERS_PER_WORKSPACE,
  );
});
