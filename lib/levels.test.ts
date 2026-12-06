// Run with: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { levelRanks, matchLevel, mixedTables, sortLevels, unknownLevels } from "./levels.ts";

const LEVELS = [
  { id: "a", name: "Advanced", definition: "", position: 3 },
  { id: "b", name: "Beginner", definition: "", position: 1 },
  { id: "i", name: "Intermediate", definition: "", position: 2 },
];

test("levels sort by their place in the list", () => {
  assert.deepEqual(sortLevels(LEVELS).map((l) => l.id), ["b", "i", "a"]);
});

test("level names match ignoring capitals and spaces", () => {
  assert.equal(matchLevel("beginner", LEVELS)?.id, "b");
  assert.equal(matchLevel("  ADVANCED ", LEVELS)?.id, "a");
  assert.equal(matchLevel("", LEVELS), undefined);
  assert.equal(matchLevel("Expert", LEVELS), undefined);
});

test("unknown level names are listed once each, with their rows", () => {
  const rows = [
    { line: 2, level: "Beginner" }, { line: 3, level: "expert" }, { line: 4, level: "" },
    { line: 5, level: "Expert" }, { line: 6, level: "Novice" }, { line: 7 },
  ];
  assert.deepEqual(unknownLevels(rows, LEVELS), [{ name: "expert", lines: [3, 5] }, { name: "Novice", lines: [6] }]);
});

test("level ranks follow the list order; no level is left out", () => {
  const ranks = levelRanks([{ id: "p1", level_id: "a" }, { id: "p2", level_id: "b" }, { id: "p3", level_id: null }, { id: "p4", level_id: "gone" }], LEVELS);
  assert.deepEqual([...ranks], [["p1", 2], ["p2", 0]]);
});

test("Mixed is worked out from who is seated now", () => {
  const ranks = new Map([["b1", 0], ["b2", 0], ["b3", 0], ["b4", 0], ["i1", 1], ["i2", 1], ["i3", 1], ["i4", 1]]);
  const built = [
    { table: 1, seats: { E: "b1", S: "b2", W: "b3", N: "b4" } },
    { table: 2, seats: { E: "i1", S: "i2", W: "i3", N: "i4" } },
  ];
  assert.deepEqual([...mixedTables(built, ranks)], []);
  // Swap one Beginner with one Intermediate: both tables are now mixed.
  const swapped = [
    { table: 1, seats: { E: "i1", S: "b2", W: "b3", N: "b4" } },
    { table: 2, seats: { E: "b1", S: "i2", W: "i3", N: "i4" } },
  ];
  assert.deepEqual([...mixedTables(swapped, ranks)], [1, 2]);
  // A sub with no level at an all-Beginner table makes it mixed; a 3-player table of one level isn't.
  assert.deepEqual([...mixedTables([{ table: 1, seats: { E: "sub", S: "b2", W: "b3", N: "b4" } }, { table: 2, seats: { E: "i1", W: "i2", N: "i3" } }], ranks)], [1]);
});
