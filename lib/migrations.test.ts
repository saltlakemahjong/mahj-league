import { test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { checkResult, describeCheck, MIGRATION_CHECKS, migrationState } from "./migrations.ts";

const folder = new URL("../supabase/migrations/", import.meta.url);
const files = readdirSync(folder).filter((f) => f.endsWith(".sql")).sort();

test("every migration file has a check entry, in the same order", () => {
  assert.deepEqual(MIGRATION_CHECKS.map((m) => m.file), files,
    "Add an entry to MIGRATION_CHECKS in lib/migrations.ts for each file in supabase/migrations/");
});

test("each check names something its own migration creates", () => {
  for (const m of MIGRATION_CHECKS) {
    const sql = readFileSync(new URL(m.file, folder), "utf8");
    assert.ok(m.checks.length > 0, `${m.file} has no checks`);
    for (const c of m.checks) {
      const word = "fn" in c ? c.fn : "enumValue" in c ? `'${c.enumValue}'` : c.column === "id" ? c.table : c.column;
      assert.ok(sql.includes(word), `${m.file} doesn't mention ${word} (${describeCheck(c)})`);
    }
  }
});

test("docs/database-design.md lists every migration", () => {
  const doc = readFileSync(new URL("../docs/database-design.md", import.meta.url), "utf8");
  for (const f of files) assert.ok(doc.includes(f), `docs/database-design.md doesn't list ${f}`);
});

const col = { table: "t", column: "c" };
test("missing table or column counts as not applied; other errors can't be checked", () => {
  assert.equal(checkResult(col, null).ok, true);
  assert.equal(checkResult(col, { code: "42703", message: "column t.c does not exist" }).missing, true);
  assert.equal(checkResult(col, { code: "PGRST205", message: "no table" }).missing, true);
  const other = checkResult(col, { code: "", message: "fetch failed" });
  assert.equal(other.missing, false);
  assert.equal(other.error, "fetch failed");
});

test("state from checks: applied, not applied, partly, unknown", () => {
  const ok = { check: "a", ok: true, missing: false };
  const gone = { check: "b", ok: false, missing: true };
  const broke = { check: "c", ok: false, missing: false, error: "x" };
  assert.equal(migrationState([ok, ok]), "applied");
  assert.equal(migrationState([gone, gone]), "not_applied");
  assert.equal(migrationState([ok, gone]), "partly");
  assert.equal(migrationState([ok, broke]), "unknown");
  assert.equal(migrationState([]), "unknown");
});
