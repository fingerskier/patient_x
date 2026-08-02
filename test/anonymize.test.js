import test from "node:test";
import assert from "node:assert/strict";
import { Anonymizer } from "../src/anonymize.js";

test("redacts emails deterministically", () => {
  const a = new Anonymizer();
  const out = a.redact("contact jane.doe@example.com or jane.doe@example.com");
  assert.equal(out, "contact [EMAIL_1] or [EMAIL_1]");
});

test("redacts SSNs and phone numbers", () => {
  const a = new Anonymizer();
  const out = a.redact("SSN 123-45-6789, cell (555) 867-5309");
  assert.ok(!out.includes("123-45-6789"));
  assert.ok(!out.includes("867-5309"));
  assert.match(out, /\[SSN_1\]/);
  assert.match(out, /\[PHONE_1\]/);
});

test("redacts labeled MRN and DOB", () => {
  const a = new Anonymizer();
  const out = a.redact("MRN: A123456 / DOB: 1980-04-02");
  assert.ok(!out.includes("A123456"));
  assert.ok(!out.includes("1980-04-02"));
});

test("redacts configured names case-insensitively", () => {
  const a = new Anonymizer({ names: ["Jane Doe"] });
  const out = a.redact("Patient JANE DOE, also written Jane Doe.");
  assert.equal(out, "Patient [NAME_1], also written [NAME_1].");
});

test("redacts street addresses and GPS coordinates", () => {
  const a = new Anonymizer();
  const out = a.redact("Lives at 123 Main St Apt 4. Run started at 37.774929,-122.419416.");
  assert.ok(!out.includes("123 Main St"));
  assert.ok(!out.includes("37.774929"));
});

test("keeps ordinary medical dates and values intact", () => {
  const a = new Anonymizer();
  const input = "2024-03-01 glucose 98 mg/dL, resting HR 61 bpm";
  assert.equal(a.redact(input), input);
});

test("redactDeep walks objects and arrays", () => {
  const a = new Anonymizer({ names: ["Jane Doe"] });
  const out = a.redactDeep({ owner: "Jane Doe", files: ["report for jane.doe@example.com"] });
  assert.equal(out.owner, "[NAME_1]");
  assert.match(out.files[0], /\[EMAIL_1\]/);
});

test("learn() redacts bare values of labeled PII in other text", () => {
  const a = new Anonymizer();
  a.learn("Patient record — DOB: 1980-04-02, MRN: A123456");
  const out = a.redact('{"dateRange":{"first":"1980-04-02"},"ref":"A123456"}');
  assert.ok(!out.includes("1980-04-02"));
  assert.ok(!out.includes("A123456"));
  // unrelated dates survive
  assert.equal(a.redact("visit on 2024-03-01"), "visit on 2024-03-01");
});

test("token counters resume from an existing map", () => {
  const a = new Anonymizer({ map: { "old@example.com": "[EMAIL_3]" } });
  const out = a.redact("new@example.com and old@example.com");
  assert.equal(out, "[EMAIL_4] and [EMAIL_3]");
});
