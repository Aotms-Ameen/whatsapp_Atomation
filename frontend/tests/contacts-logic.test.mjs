// Run with Node 22.18+ from frontend: node --test tests/contacts-logic.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import {
  parseCsv,
  normalizePhoneInput,
  validatePhone,
  validateEmail,
  validatePhoneField,
  toWaId,
  fromWaId,
  formatPhone,
  parseContactRows,
  toImportRows,
  filterContacts,
  toCsv,
  toggleSelection,
  setPageSelected,
  pruneSelection,
  isAllSelected,
  isSomeSelected,
} from "../src/features/contacts/contacts-logic.ts";

test("parseCsv splits plain rows and handles CRLF", () => {
  assert.deepEqual(parseCsv("a,b\n1,2"), [["a", "b"], ["1", "2"]]);
  assert.deepEqual(parseCsv("a,b\r\n1,2\r\n"), [["a", "b"], ["1", "2"]]);
});

test("parseCsv keeps quoted commas, escaped quotes and newlines", () => {
  assert.deepEqual(
    parseCsv('name,note\n"Kumar, R","said ""hi""\nthere"'),
    [["name", "note"], ["Kumar, R", 'said "hi"\nthere']],
  );
});

test("parseCsv skips blank lines and rejects an unclosed quote", () => {
  assert.deepEqual(parseCsv("a,b\n\n1,2\n"), [["a", "b"], ["1", "2"]]);
  assert.throws(() => parseCsv('a,"b'), /Unclosed quote/);
});

test("normalizePhoneInput keeps 10 digits, drops +91 and caps length", () => {
  assert.equal(normalizePhoneInput("98765 43210"), "9876543210");
  assert.equal(normalizePhoneInput("+91 98765 43210"), "9876543210");
  assert.equal(normalizePhoneInput("919876543210"), "9876543210");
  assert.equal(normalizePhoneInput("987654321099"), "9876543210");
  assert.equal(normalizePhoneInput("9198765432"), "9198765432");
  assert.equal(normalizePhoneInput("91"), "91");
  assert.equal(normalizePhoneInput("abc"), "");
});

test("validatePhone enforces required, 10 digits and Indian first digit", () => {
  assert.equal(validatePhone(""), "Mobile number is required (10 digits).");
  assert.equal(validatePhone("98765"), "Exactly 10 digits required (5/10 entered).");
  assert.equal(validatePhone("1234567890"), "Indian mobile numbers must start with 6, 7, 8, or 9.");
  assert.equal(validatePhone("9876543210"), "");
  for (const first of ["6", "7", "8", "9"]) {
    assert.equal(validatePhone(`${first}000000000`), "");
  }
});

test("validateEmail accepts valid addresses and explains invalid ones", () => {
  assert.equal(validateEmail(""), "Email address is required.");
  assert.equal(validateEmail("   "), "Email address is required.");
  assert.equal(validateEmail("name@domain.com"), "");
  assert.equal(validateEmail("name@domain"), "Enter a valid email address (e.g., name@domain.com).");
  assert.equal(validateEmail("bad"), "Enter a valid email address (e.g., name@domain.com).");
});

test("toWaId adds +91 to a 10-digit Indian number and keeps international digits", () => {
  assert.equal(toWaId("9876543210"), "919876543210");
  assert.equal(toWaId("+91 98765 43210"), "919876543210");
  assert.equal(toWaId("919876543210"), "919876543210");
  assert.equal(toWaId("09876543210"), "919876543210");
  assert.equal(toWaId("00919876543210"), "919876543210");
  assert.equal(toWaId("14155550123"), "14155550123");
  assert.equal(toWaId("abc"), "");
});

test("fromWaId turns an Indian +91 number back into 10 editable digits", () => {
  assert.equal(fromWaId("919876543210"), "9876543210");
  assert.equal(fromWaId("14155550123"), "14155550123");
  assert.equal(fromWaId("9198765432"), "9198765432");
});

test("formatPhone groups Indian numbers and falls back to a plus-prefixed number", () => {
  assert.equal(formatPhone("919876543210"), "+91 98765 43210");
  assert.equal(formatPhone("14155550123"), "+14155550123");
  assert.equal(formatPhone("9876543210"), "+9876543210");
});

test("validatePhoneField accepts 10-digit Indian or 11-15 digit international numbers", () => {
  assert.equal(validatePhoneField(""), "Mobile number is required (10 digits).");
  assert.equal(
    validatePhoneField("98765"),
    "Enter a 10-digit Indian mobile number or a full international number with country code.",
  );
  assert.equal(validatePhoneField("1234567890"), "Indian mobile numbers must start with 6, 7, 8, or 9.");
  assert.equal(validatePhoneField("9876543210"), "");
  assert.equal(validatePhoneField("09876543210"), "");
  assert.equal(validatePhoneField("919876543210"), "");
  assert.equal(validatePhoneField("+1 415 555 0123"), "");
  assert.equal(
    validatePhoneField("1234567890123456"),
    "Enter a 10-digit Indian mobile number or a full international number with country code.",
  );
});

test("parseContactRows finds the header after a preamble and maps flexible columns", () => {
  const raw = [
    ["Report", "", "", ""],
    ["Party Name", "Mobile No", "Email", "Group"],
    ["Ramesh", "9876543210", "r@x.com", "Client"],
    ["", "", "", ""],
    ["Sita", "9123456789", "", ""],
  ];
  assert.deepEqual(parseContactRows(raw), [
    { name: "Ramesh", phone: "9876543210", email: "r@x.com", identity: "Client" },
    { name: "Sita", phone: "9123456789", email: "", identity: "Client" },
  ]);
});

test("parseContactRows falls back to column order and names blank rows", () => {
  const raw = [
    ["A", "B", "C", "D"],
    ["Ramesh", "9876543210", "r@x.com", "Vendor"],
    ["", "9988776655", "", ""],
  ];
  assert.deepEqual(parseContactRows(raw), [
    { name: "Ramesh", phone: "9876543210", email: "r@x.com", identity: "Vendor" },
    { name: "Contact 2", phone: "9988776655", email: "", identity: "Client" },
  ]);
});

test("parseContactRows skips rows without a name or phone and handles empty input", () => {
  assert.deepEqual(parseContactRows([]), []);
  assert.deepEqual(parseContactRows([["Name", "Phone"], ["", ""]]), []);
});

test("toImportRows prefixes Indian rows with 91 for the API", () => {
  assert.deepEqual(
    toImportRows([
      { name: "Ramesh", phone: "9876543210", email: "r@x.com", identity: "Client" },
      { name: "Sita", phone: "+91 91234 56789", email: "", identity: "Client" },
      { name: "Alex", phone: "14155550123", email: "", identity: "Client" },
    ]),
    [
      { name: "Ramesh", phone: "919876543210", email: "r@x.com", identity: "Client" },
      { name: "Sita", phone: "919123456789", email: "", identity: "Client" },
      { name: "Alex", phone: "14155550123", email: "", identity: "Client" },
    ],
  );
});

test("filterContacts searches name, phone, email and identity case-insensitively", () => {
  const list = [
    { id: "1", name: "Ramesh Kumar", phone: "9876543210", email: "ramesh@example.com", identity: "Client" },
    { id: "2", name: "Sita", phone: "9123456789", email: "sita@shop.in", identity: "Vendor" },
  ];
  assert.deepEqual(filterContacts(list, "ramesh").map((c) => c.id), ["1"]);
  assert.deepEqual(filterContacts(list, "VENDOR").map((c) => c.id), ["2"]);
  assert.deepEqual(filterContacts(list, "912345").map((c) => c.id), ["2"]);
  assert.deepEqual(filterContacts(list, "shop.in").map((c) => c.id), ["2"]);
  assert.deepEqual(filterContacts(list, "zzz"), []);
  assert.deepEqual(filterContacts(list, "").map((c) => c.id), ["1", "2"]);
});

test("toCsv quotes commas, quotes and newlines in exported fields", () => {
  const csv = toCsv([
    { name: 'Kumar, "R"', phone: "9876543210", email: "r@x.com", identity: "Client", segment: "New" },
    { name: "Line\nBreak", phone: "9123456789", email: "", identity: "", segment: "" },
  ]);
  assert.equal(
    csv,
    'First name,Phone,Email,Identity,Segment\r\n"Kumar, ""R""",9876543210,r@x.com,Client,New\r\n"Line\nBreak",9123456789,,,\r\n',
  );
});

test("selection helpers never mutate the previous set", () => {
  const base = new Set(["a"]);
  assert.deepEqual([...toggleSelection(base, "a")], []);
  assert.deepEqual([...base], ["a"]);
  assert.deepEqual([...toggleSelection(base, "b")].sort(), ["a", "b"]);
});

test("page selection adds and removes only the given page ids", () => {
  assert.deepEqual([...setPageSelected(new Set(["x"]), ["a", "b"], true)].sort(), ["a", "b", "x"]);
  assert.deepEqual([...setPageSelected(new Set(["a", "x"]), ["a", "b"], false)], ["x"]);
});

test("pruneSelection keeps only ids that still exist", () => {
  assert.deepEqual([...pruneSelection(new Set(["a", "b"]), ["b", "c"])], ["b"]);
  assert.deepEqual([...pruneSelection(new Set(["a"]), [])], []);
});

test("isAllSelected and isSomeSelected drive the select-page checkbox", () => {
  assert.equal(isAllSelected(new Set(["a", "b"]), ["a", "b"]), true);
  assert.equal(isAllSelected(new Set(["a"]), ["a", "b"]), false);
  assert.equal(isAllSelected(new Set(), []), false);
  assert.equal(isSomeSelected(new Set(["a"]), ["a", "b"]), true);
  assert.equal(isSomeSelected(new Set(["a", "b"]), ["a", "b"]), false);
  assert.equal(isSomeSelected(new Set(["c"]), ["a", "b"]), false);
});
