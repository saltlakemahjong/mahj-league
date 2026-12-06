// Run with: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { levelRanks, matchLevel, sortLevels, unknownLevels } from "./levels.ts";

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
