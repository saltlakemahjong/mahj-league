// Run with: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { addToTable, putInSub, removeFromSeat, swapSeats, type RoundSeats } from "./seat-edits.ts";

const room = (): RoundSeats => ({
  layout: [
    { table: 1, size: 4, seats: { E: "a", S: "b", W: "c", N: "d" } },
    { table: 2, size: 3, seats: { E: "e", S: "f", W: "g" } },
  ],
  credited: {},
});

test("swap moves both people", () => {
  const r = swapSeats(room(), { table: 1, wind: "E" }, { table: 2, wind: "W" });
  assert.ok(r.ok);
  if (!r.ok) return;
  assert.equal(r.seats.layout[0].seats.E, "g");
  assert.equal(r.seats.layout[1].seats.W, "a");
});

test("sub in a seat still scores for the registered player, and that credit follows a swap", () => {
  const r = putInSub(room(), { table: 1, wind: "S" }, "sub1");
  assert.ok(r.ok);
  if (!r.ok) return;
  assert.equal(r.seats.layout[0].seats.S, "sub1");
  assert.equal(r.seats.credited["1S"], "b");
  const r2 = swapSeats(r.seats, { table: 1, wind: "S" }, { table: 2, wind: "E" });
  assert.ok(r2.ok);
  if (r2.ok) assert.deepEqual(r2.seats.credited, { "2E": "b" });
  assert.equal(putInSub(r.seats, { table: 2, wind: "E" }, "sub1").ok, false, "already seated");
});

test("remove: 4 -> 3 moves North into the empty seat; blocked below 3", () => {
  const r = removeFromSeat(room(), { table: 1, wind: "E" });
  assert.ok(r.ok);
  if (!r.ok) return;
  assert.deepEqual(r.seats.layout[0].seats, { E: "d", S: "b", W: "c" });
  assert.equal(r.seats.layout[0].size, 3);
  assert.equal(removeFromSeat(r.seats, { table: 1, wind: "S" }).ok, false);
});

test("late arrival joins a 3-player table only", () => {
  const r = addToTable(room(), 2, "late");
  assert.ok(r.ok);
  if (r.ok) {
    assert.equal(r.seats.layout[1].seats.N, "late");
    assert.equal(r.seats.layout[1].size, 4);
  }
  assert.equal(addToTable(room(), 1, "late").ok, false, "table 1 is full");
  assert.equal(addToTable(room(), 2, "a").ok, false, "already seated");
});
