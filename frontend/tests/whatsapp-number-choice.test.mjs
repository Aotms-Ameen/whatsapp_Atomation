// Run with Node 22.18+ from frontend: node --test tests/whatsapp-number-choice.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import {
  numberChoiceLabel,
  parseNumberChoice,
} from "../src/features/whatsapp/components/number-choice.ts";

const details = {
  code: "NUMBER_CHOICE_REQUIRED",
  message:
    "The WhatsApp Business account you authorised has several numbers. Choose which one to connect.",
  numbers: [
    {
      phoneNumberId: "109800000000000",
      displayPhoneNumber: "+91 98000 00000",
      verifiedName: "Dosa",
    },
    {
      phoneNumberId: "109800000000001",
      displayPhoneNumber: null,
      verifiedName: null,
    },
  ],
  selectionToken: "sealed-token",
};

test("a NUMBER_CHOICE_REQUIRED refusal becomes a picker", () => {
  const choice = parseNumberChoice("NUMBER_CHOICE_REQUIRED", details);

  assert.deepEqual(choice, {
    code: "NUMBER_CHOICE_REQUIRED",
    message: details.message,
    numbers: details.numbers,
    selectionToken: "sealed-token",
  });
});

test("other failures are not turned into a picker", () => {
  assert.equal(parseNumberChoice("NUMBER_TAKEN", details), null);
  assert.equal(parseNumberChoice("SELECTION_EXPIRED", details), null);
  assert.equal(parseNumberChoice(undefined, details), null);
  assert.equal(parseNumberChoice("NUMBER_CHOICE_REQUIRED", null), null);
  assert.equal(parseNumberChoice("NUMBER_CHOICE_REQUIRED", undefined), null);
  assert.equal(
    parseNumberChoice("NUMBER_CHOICE_REQUIRED", "sealed-token"),
    null,
  );
});

test("a malformed choice list is refused instead of half-rendered", () => {
  for (const broken of [
    { selectionToken: "" },
    { selectionToken: "   " },
    { selectionToken: null },
    { numbers: [] },
    { numbers: "one" },
    { numbers: [{ displayPhoneNumber: "+91 98000 00000" }] },
    { numbers: [...details.numbers, null] },
    { numbers: [details.numbers[0], { phoneNumberId: 1098 }] },
  ]) {
    assert.equal(
      parseNumberChoice("NUMBER_CHOICE_REQUIRED", { ...details, ...broken }),
      null,
    );
  }
});

test("a missing message falls back to a readable sentence", () => {
  const choice = parseNumberChoice("NUMBER_CHOICE_REQUIRED", {
    ...details,
    message: "  ",
  });

  assert.ok(choice);
  assert.equal(choice.message, "Choose which WhatsApp number to connect.");
});

test("picker labels prefer the display number and fall back to the id", () => {
  assert.equal(
    numberChoiceLabel({
      phoneNumberId: "109800000000000",
      displayPhoneNumber: "+91 98000 00000",
      verifiedName: "Dosa",
    }),
    "+91 98000 00000",
  );
  assert.equal(
    numberChoiceLabel({
      phoneNumberId: "109800000000001",
      displayPhoneNumber: null,
      verifiedName: null,
    }),
    "Number ID 109800000000001",
  );
});
