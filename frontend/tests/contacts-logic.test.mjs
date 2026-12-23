import test from "node:test";
import assert from "node:assert/strict";
import {
  parseCsv,
  normaliseLabels,
  parseLabels,
  toWaId,
  formatPhone,
  composePhone,
  splitPhone,
  validateContactPhone,
  validateOptionalEmail,
  parseContactRows,
  toImportRows,
  displayName,
  labelsOf,
  isLegacyLabel,
  initialsOf,
  filterContacts,
  hasContactFilters,
  collectLabels,
  groupContacts,
  toCsv,
  MAX_LABELS,
  MAX_LABEL_LENGTH,
} from "../src/features/contacts/contacts-logic.ts";

test("parseCsv splits plain rows and handles CRLF and quoted cells", () => {
  assert.deepEqual(parseCsv("a,b\n1,2"), [["a", "b"], ["1", "2"]]);
  assert.deepEqual(parseCsv("a,b\r\n1,2\r\n"), [["a", "b"], ["1", "2"]]);
  assert.deepEqual(
    parseCsv('name,labels\n"Kumar, R","VIP; said ""hi""\nthere"'),
    [["name", "labels"], ["Kumar, R", 'VIP; said "hi"\nthere']],
  );
  assert.deepEqual(parseCsv("a,b\n\n1,2\n"), [["a", "b"], ["1", "2"]]);
  assert.throws(() => parseCsv('a,"b'), /Unclosed quote/);
});

test("normaliseLabels trims, collapses spaces, dedupes case-insensitively and caps", () => {
  assert.deepEqual(normaliseLabels([" VIP ", "vip", "  Whole   sale "]), ["VIP", "Whole sale"]);
  assert.deepEqual(normaliseLabels(undefined), []);
  assert.deepEqual(normaliseLabels(["", "   ", "New"]), ["New"]);

  const many = Array.from({ length: 15 }, (_, index) => `Label ${index + 1}`);
  assert.equal(normaliseLabels(many).length, MAX_LABELS);

  const long = normaliseLabels(["x".repeat(80)])[0];
  assert.equal(long.length, MAX_LABEL_LENGTH);
});

test("normaliseLabels and parseLabels split a CSV cell on semicolons and pipes", () => {
  assert.deepEqual(parseLabels("Priority; Wholesale; Diwali"), [
    "Priority",
    "Wholesale",
    "Diwali",
  ]);
  assert.deepEqual(parseLabels("VIP|Repeat"), ["VIP", "Repeat"]);
  assert.deepEqual(parseLabels("VIP; vip;  "), ["VIP"]);
  assert.deepEqual(parseLabels(""), []);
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

test("formatPhone groups Indian numbers and falls back to a plus-prefixed number", () => {
  assert.equal(formatPhone("919876543210"), "+91 98765 43210");
  assert.equal(formatPhone("14155550123"), "+14155550123");
  assert.equal(formatPhone("9876543210"), "+9876543210");
});

test("composePhone joins the selected country code with the typed number", () => {
  assert.equal(composePhone("+91", "9876543210"), "919876543210");
  assert.equal(composePhone("+1", "4155550123"), "14155550123");
  assert.equal(composePhone("+91", "09876543210"), "919876543210");
  assert.equal(composePhone("+91", "00919876543210"), "919876543210");
  assert.equal(composePhone("+91", "+1 415 555 0123"), "14155550123");
  assert.equal(composePhone("", "919876543210"), "919876543210");
  assert.equal(composePhone("+91", ""), "");
});

test("splitPhone picks the longest known dial code and falls back to an unknown one", () => {
  assert.deepEqual(splitPhone("919876543210"), { dial: "+91", local: "9876543210" });
  assert.deepEqual(splitPhone("14155550123"), { dial: "+1", local: "4155550123" });
  assert.deepEqual(splitPhone("971501234567"), { dial: "+971", local: "501234567" });
  assert.deepEqual(splitPhone("447911123456"), { dial: "+44", local: "7911123456" });
  assert.deepEqual(splitPhone("234567890123"), { dial: "", local: "234567890123" });
});

test("validateContactPhone enforces Indian 10-digit rules and international bounds", () => {
  assert.equal(validateContactPhone("+91", ""), "WhatsApp number is required.");
  assert.equal(validateContactPhone("+91", "abc"), "Enter the number in digits.");
  assert.equal(
    validateContactPhone("+91", "98765"),
    "Indian mobile numbers need 10 digits (5/10 entered).",
  );
  assert.equal(
    validateContactPhone("+91", "1234567890"),
    "Indian mobile numbers start with 6, 7, 8 or 9.",
  );
  assert.equal(validateContactPhone("+91", "9876543210"), "");
  assert.equal(validateContactPhone("+91", "09876543210"), "");
  assert.equal(validateContactPhone("+91", "+1 415 555 0123"), "");
  assert.equal(validateContactPhone("+1", "4155550123"), "");
  assert.equal(validateContactPhone("+91", "00919876543210"), "");
  assert.equal(
    validateContactPhone("+1", "41555"),
    "Enter a valid number with its country code (8 to 15 digits).",
  );
  assert.equal(
    validateContactPhone("+1", "1234567890123456"),
    "Enter a valid number with its country code (8 to 15 digits).",
  );
});

test("validateOptionalEmail allows blank and explains invalid addresses", () => {
  assert.equal(validateOptionalEmail(""), "");
  assert.equal(validateOptionalEmail("   "), "");
  assert.equal(validateOptionalEmail("name@domain.com"), "");
  assert.equal(
    validateOptionalEmail("name@domain"),
    "Enter a valid email address (e.g., name@domain.com).",
  );
  assert.equal(
    validateOptionalEmail("bad"),
    "Enter a valid email address (e.g., name@domain.com).",
  );
});

test("parseContactRows finds the header after a preamble and reads labels", () => {
  const raw = [
    ["Report", "", "", ""],
    ["Party Name", "Mobile No", "Email", "Labels"],
    ["Ramesh", "9876543210", "r@x.com", "VIP; Wholesale"],
    ["", "", "", ""],
    ["Sita", "9123456789", "", ""],
  ];
  assert.deepEqual(parseContactRows(raw), [
    { name: "Ramesh", phone: "9876543210", email: "r@x.com", tags: ["VIP", "Wholesale"] },
    { name: "Sita", phone: "9123456789", email: "", tags: [] },
  ]);
});

test("parseContactRows falls back to column order and keeps rows without a name", () => {
  const raw = [
    ["A", "B", "C", "D"],
    ["Ramesh", "9876543210", "r@x.com", "New; VIP"],
    ["", "9988776655", "", ""],
  ];
  assert.deepEqual(parseContactRows(raw), [
    { name: "Ramesh", phone: "9876543210", email: "r@x.com", tags: ["New", "VIP"] },
    { name: "", phone: "9988776655", email: "", tags: [] },
  ]);
});

test("parseContactRows skips rows without a name or phone and handles empty input", () => {
  assert.deepEqual(parseContactRows([]), []);
  assert.deepEqual(parseContactRows([["Name", "Phone"], ["", ""]]), []);
});

test("toImportRows prefixes Indian rows with 91 and normalises labels", () => {
  assert.deepEqual(
    toImportRows([
      { name: "Ramesh", phone: "9876543210", email: "r@x.com", tags: ["VIP", "Wholesale"] },
      { name: "Sita", phone: "+91 91234 56789", email: "", tags: [" vip "] },
      { name: "Alex", phone: "14155550123", email: "", tags: [] },
    ]),
    [
      { name: "Ramesh", phone: "919876543210", email: "r@x.com", tags: ["VIP", "Wholesale"] },
      { name: "Sita", phone: "919123456789", email: "", tags: ["vip"] },
      { name: "Alex", phone: "14155550123", email: "", tags: [] },
    ],
  );
});

test("displayName uses the saved name or falls back to the formatted number", () => {
  assert.equal(displayName({ name: "  Ramesh Kumar " }), "Ramesh Kumar");
  assert.equal(displayName({ name: "", phone: "919876543210" }), "+91 98765 43210");
  assert.equal(displayName({ phone: "14155550123" }), "+14155550123");
  assert.equal(displayName({}), "Unnamed contact");
});

test("labelsOf prefers tags and falls back to the legacy identity", () => {
  assert.deepEqual(labelsOf({ tags: ["VIP", " Wholesale "] }), ["VIP", "Wholesale"]);
  assert.deepEqual(labelsOf({ tags: ["VIP"], identity: "Client" }), ["VIP"]);
  assert.deepEqual(labelsOf({ tags: [], identity: "Client" }), ["Client"]);
  assert.deepEqual(labelsOf({ identity: "  " }), []);
  assert.equal(isLegacyLabel({ tags: [], identity: "Client" }), true);
  assert.equal(isLegacyLabel({ tags: ["VIP"], identity: "Client" }), false);
  assert.equal(isLegacyLabel({ tags: [], identity: "" }), false);
});

test("initialsOf builds avatar text from the name", () => {
  assert.equal(initialsOf("Ramesh Kumar"), "RK");
  assert.equal(initialsOf("Sita"), "SI");
  assert.equal(initialsOf(""), "WA");
  assert.equal(initialsOf("", false), "?");
});

test("filterContacts searches name, number, email and labels and filters by exact label", () => {
  const list = [
    {
      id: "1",
      name: "Ramesh Kumar",
      phone: "919876543210",
      phoneDisplay: "+91 98765 43210",
      email: "ramesh@example.com",
      identity: "Client",
      tags: ["VIP", "Wholesale"],
    },
    {
      id: "2",
      name: "Sita",
      phone: "919123456789",
      phoneDisplay: "+91 91234 56789",
      email: "sita@shop.in",
      identity: "Vendor",
      tags: ["Retail"],
    },
    {
      id: "3",
      name: "",
      phone: "14155550123",
      phoneDisplay: null,
      email: "",
      identity: "",
      tags: [],
    },
  ];

  assert.deepEqual(filterContacts(list, "ramesh").map((c) => c.id), ["1"]);
  assert.deepEqual(filterContacts(list, "WHOLESALE").map((c) => c.id), ["1"]);
  assert.deepEqual(filterContacts(list, "912345").map((c) => c.id), ["2"]);
  assert.deepEqual(filterContacts(list, "shop.in").map((c) => c.id), ["2"]);
  assert.deepEqual(filterContacts(list, "919876").map((c) => c.id), ["1"]);
  // Phone digit search needs at least three digits once spacing is ignored.
  assert.deepEqual(filterContacts(list, "5 5").map((c) => c.id), []);
  assert.deepEqual(filterContacts(list, "5 5 5").map((c) => c.id), ["3"]);
  assert.deepEqual(filterContacts(list, "zzz"), []);
  assert.deepEqual(filterContacts(list, "").map((c) => c.id), ["1", "2", "3"]);

  assert.deepEqual(filterContacts(list, "", "vip").map((c) => c.id), ["1"]);
  assert.deepEqual(filterContacts(list, "", "Whole").map((c) => c.id), []);
  assert.deepEqual(filterContacts(list, "sita", "VIP").map((c) => c.id), []);
  assert.deepEqual(filterContacts(list, "sita", "retail").map((c) => c.id), ["2"]);
});

test("collectLabels gathers unique tags sorted A-Z and ignores legacy identity", () => {
  const list = [
    { tags: ["VIP", "Wholesale"] },
    { tags: ["retail", "vip"] },
    { identity: "Client", tags: [] },
  ];
  assert.deepEqual(collectLabels(list), ["retail", "VIP", "Wholesale"]);
  assert.deepEqual(collectLabels([]), []);
});

test("groupContacts sorts alphabetically with # last", () => {
  const list = [
    { name: "Ramesh" },
    { name: "9 Telecom" },
    { name: "Anita" },
    { name: "bala" },
  ];
  const groups = groupContacts(list);
  assert.deepEqual(groups.map((group) => group.letter), ["A", "B", "R", "#"]);
  assert.deepEqual(
    groups.flatMap((group) => group.items.map((item) => item.name)),
    ["Anita", "bala", "Ramesh", "9 Telecom"],
  );
});

test("toCsv writes Name,Phone,Email,Labels with quoting and semicolon labels", () => {
  const csv = toCsv([
    { name: 'Kumar, "R"', phone: "919876543210", email: "r@x.com", tags: ["VIP", "Wholesale"] },
    { name: "Line\nBreak", phone: "919123456789", email: "", tags: [] },
  ]);
  assert.equal(
    csv,
    'Name,Phone,Email,Labels\r\n"Kumar, ""R""",919876543210,r@x.com,VIP; Wholesale\r\n"Line\nBreak",919123456789,,\r\n',
  );
});

test("filterContacts narrows by email presence", () => {
  const list = [
    { id: "1", name: "Ramesh", email: "ramesh@example.com" },
    { id: "2", name: "Sita", email: "  " },
    { id: "3", name: "Alex" },
  ];

  assert.deepEqual(
    filterContacts(list, "", "", { email: "with" }).map((c) => c.id),
    ["1"],
  );
  assert.deepEqual(
    filterContacts(list, "", "", { email: "without" }).map((c) => c.id),
    ["2", "3"],
  );
  assert.deepEqual(
    filterContacts(list, "", "", { email: "any" }).map((c) => c.id),
    ["1", "2", "3"],
  );
});

test("filterContacts narrows by date added with a fixed clock", () => {
  const now = Date.parse("2026-12-23T00:00:00.000Z");
  const daysAgo = (days) => new Date(now - days * 86_400_000).toISOString();
  const list = [
    { id: "2d", createdAt: daysAgo(2) },
    { id: "20d", createdAt: daysAgo(20) },
    { id: "60d", createdAt: daysAgo(60) },
    { id: "120d", createdAt: daysAgo(120) },
    { id: "missing" },
    { id: "bad", createdAt: "not-a-date" },
  ];

  assert.deepEqual(
    filterContacts(list, "", "", { added: "7d", now }).map((c) => c.id),
    ["2d"],
  );
  assert.deepEqual(
    filterContacts(list, "", "", { added: "30d", now }).map((c) => c.id),
    ["2d", "20d"],
  );
  assert.deepEqual(
    filterContacts(list, "", "", { added: "90d", now }).map((c) => c.id),
    ["2d", "20d", "60d"],
  );
});

test("filterContacts narrows by last seen and combines every filter", () => {
  const now = Date.parse("2026-12-23T00:00:00.000Z");
  const daysAgo = (days) => new Date(now - days * 86_400_000).toISOString();
  const list = [
    {
      id: "1",
      name: "Ramesh Kumar",
      email: "ramesh@example.com",
      tags: ["VIP"],
      createdAt: daysAgo(3),
      lastSeenAt: daysAgo(1),
    },
    {
      id: "2",
      name: "Ramesh Sita",
      email: "",
      tags: ["VIP"],
      createdAt: daysAgo(3),
      lastSeenAt: null,
    },
    {
      id: "3",
      name: "Ramesh Old",
      email: "old@example.com",
      tags: ["VIP"],
      createdAt: daysAgo(45),
      lastSeenAt: daysAgo(2),
    },
  ];

  assert.deepEqual(
    filterContacts(list, "", "", { lastSeen: "seen" }).map((c) => c.id),
    ["1", "3"],
  );
  assert.deepEqual(
    filterContacts(list, "", "", { lastSeen: "never" }).map((c) => c.id),
    ["2"],
  );
  assert.deepEqual(
    filterContacts(list, "ramesh", "vip", {
      email: "with",
      added: "30d",
      lastSeen: "seen",
      now,
    }).map((c) => c.id),
    ["1"],
  );
  assert.deepEqual(
    filterContacts(list, "", "vip", { email: "without", added: "7d", now }).map(
      (c) => c.id,
    ),
    ["2"],
  );
});

test("hasContactFilters is true only when an extra filter is active", () => {
  assert.equal(hasContactFilters(), false);
  assert.equal(hasContactFilters({ email: "any", added: "any", lastSeen: "any" }), false);
  assert.equal(hasContactFilters({ email: "with" }), true);
  assert.equal(hasContactFilters({ added: "7d" }), true);
  assert.equal(hasContactFilters({ lastSeen: "seen" }), true);
});
