// Run with: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { guessColumns, parseCsv, planImport, rowsFromCsv, rowsFromTable, normalizePhone, parseRole } from "./roster-import.ts";

test("parses quoted fields, commas and BOM", () => {
  const t = parseCsv('﻿"First Name","Notes"\r\n"Ann","likes ""red"", blue"\r\n');
  assert.deepEqual(t, [["First Name", "Notes"], ["Ann", 'likes "red", blue']]);
});

test("guesses common column names and normalizes", () => {
  const csv = "First Name,Last Name,Phone,Email,Notes\nAnn,Lee,(801) 555-0100,ANN@X.COM,hi\n";
  const { rows, error } = rowsFromCsv(csv);
  assert.equal(error, undefined);
  assert.deepEqual(rows[0], { line: 2, firstName: "Ann", lastName: "Lee", email: "ann@x.com", phone: "801-555-0100", level: "", role: "" });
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

test("best guess finds level, role, and a single Name column", () => {
  assert.deepEqual(guessColumns(["Name", "E-mail", "Cell", "Skill Level", "Type", "Notes"]),
    { first: 0, email: 1, phone: 2, level: 3, role: 4 });
  assert.deepEqual(guessColumns(["Notes", "Days"]), {});
});

test("reads rows with the columns the Admin picked", () => {
  const rows = [["x", "Mary Ann Smith", "sub", "Beginner", "801.555.0100"]];
  const { rows: out, error } = rowsFromTable(rows, { first: 1, role: 2, level: 3, phone: 4 });
  assert.equal(error, undefined);
  assert.deepEqual(out[0], { line: 2, firstName: "Mary", lastName: "Ann Smith", email: "", phone: "801-555-0100", level: "Beginner", role: "sub" });
  // With a last-name column, a first name with a space stays whole.
  assert.equal(rowsFromTable([["Mary Ann", "Smith"]], { first: 0, last: 1 }).rows[0].firstName, "Mary Ann");
  assert.ok(rowsFromTable(rows, { email: 0 }).error);
});

test("role column: sub, player, or blank", () => {
  assert.equal(parseRole("Sub pool"), "sub");
  assert.equal(parseRole("Substitute"), "sub");
  assert.equal(parseRole("Player"), "player");
  assert.equal(parseRole(" "), "");
});
