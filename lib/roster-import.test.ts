// Run with: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { parseCsv, planImport, rowsFromCsv, normalizePhone } from "./roster-import.ts";

test("parses quoted fields, commas and BOM", () => {
  const t = parseCsv('﻿"First Name","Notes"\r\n"Ann","likes ""red"", blue"\r\n');
  assert.deepEqual(t, [["First Name", "Notes"], ["Ann", 'likes "red", blue']]);
});

test("maps Acuity export columns and normalizes", () => {
  const csv = "First Name,Last Name,Phone,Email,Notes\nAnn,Lee,(801) 555-0100,ANN@X.COM,hi\n";
  const { rows, error } = rowsFromCsv(csv);
  assert.equal(error, undefined);
  assert.deepEqual(rows[0], { line: 2, firstName: "Ann", lastName: "Lee", email: "ann@x.com", phone: "801-555-0100" });
});

test("rejects a file without a name column", () => {
  assert.ok(rowsFromCsv("Email\na@b.c\n").error);
});

test("matches existing players on email or phone, skips in-file duplicates", () => {
  const { rows } = rowsFromCsv(
    "First Name,Last Name,Phone,Email\n" +
      "Ann,Lee,801-555-0100,new@x.com\n" + // phone match
      "Bea,Ray,,bea@x.com\n" + // email match
      "Cy,Do,801-555-0199,cy@x.com\n" + // new
      "Cy,Do,1-801-555-0199,\n" + // dup of previous row by phone
      ",NoFirst,,\n",
  );
  const plan = planImport(rows, [
    { id: "m1", email: null, phone: "8015550100" },
    { id: "m2", email: "BEA@x.com", phone: null },
  ]);
  assert.deepEqual(plan.map((p) => p.action), ["update", "update", "add", "skip", "skip"]);
  assert.equal(plan[0].action === "update" && plan[0].memberId, "m1");
});

test("phone normalization drops US country code", () => {
  assert.equal(normalizePhone("+1 (801) 555-0100"), "8015550100");
});
