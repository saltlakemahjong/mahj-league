// Run with: npm test
// Includes the 37-player test: a full room with an odd count.
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  WINDS, buildSeating, pairsFrom, rotate, seatedIds, seededRng, tableSizes, type Layout,
} from "./seating.ts";

const people = (n: number, prefix = "P") => Array.from({ length: n }, (_, i) => `${prefix}${String(i + 1).padStart(2, "0")}`);
const sizesOf = (l: Layout) => l.map((t) => seatedIds([t]).length);
const everyoneOnce = (l: Layout, ids: string[]) => assert.deepEqual([...seatedIds(l)].sort(), [...ids].sort());
const ok = (r: ReturnType<typeof buildSeating>) => { assert.ok(r.ok, r.ok ? "" : r.error); return r; };

test("table sizes: fewest 3-player tables, at the bottom", () => {
  assert.deepEqual(tableSizes(37), [4, 4, 4, 4, 4, 4, 4, 3, 3, 3]);
  assert.deepEqual(tableSizes(38), [4, 4, 4, 4, 4, 4, 4, 4, 3, 3]);
  assert.deepEqual(tableSizes(39), [4, 4, 4, 4, 4, 4, 4, 4, 4, 3]);
  assert.deepEqual(tableSizes(40), Array(10).fill(4));
  assert.deepEqual(tableSizes(6), [3, 3]);
  assert.deepEqual(tableSizes(3), [3]);
  assert.equal(tableSizes(5), null);
  assert.equal(tableSizes(2), null);
});

test("37 players, no subs: 10 tables, three 3-player tables at the bottom", () => {
  const p = people(37);
  const r = ok(buildSeating({ method: "random", players: p, subs: [], rng: seededRng(1) }));
  if (!r.ok) return;
  assert.equal(r.layout.length, 10);
  assert.deepEqual(sizesOf(r.layout), [4, 4, 4, 4, 4, 4, 4, 3, 3, 3]);
  everyoneOnce(r.layout, p);
  for (const t of r.layout.slice(7)) assert.equal(t.seats.N, undefined, "3-player tables have no North");
});

test("37 players: subs first, before any 3-player table", () => {
  const p = people(37);
  for (const [subCount, used, threes] of [[1, 1, 2], [2, 2, 1], [3, 3, 0], [5, 3, 0]]) {
    const subs = people(subCount, "S");
    const r = ok(buildSeating({ method: "random", players: p, subs, rng: seededRng(2) }));
    if (!r.ok) return;
    assert.equal(r.subsSeated.length, used, `${subCount} subs here`);
    assert.equal(r.subsNotNeeded.length, subCount - used);
    assert.equal(sizesOf(r.layout).filter((s) => s === 3).length, threes);
    everyoneOnce(r.layout, [...p, ...r.subsSeated]);
  }
});

// ---------- Rotation (Round 2 and later) ----------
// Builds a layout from rows like ["E Amy", "S Beth", ...]. A row with 3 names is a 3-player table.
const room = (...rows: string[][]): Layout => rows.map((row, i) => ({
  table: i + 1, size: row.length as 3 | 4,
  seats: Object.fromEntries(row.map((x) => [x.split(" ")[0], x.split(" ")[1]])),
}));
const ROUND1_A = room(
  ["E Amy", "S Beth", "W Cara", "N Dana"],
  ["E Erin", "S Fay", "W Gia", "N Hope"],
  ["E Ivy", "S Jo", "W Kim", "N Lu"],
);
const ROUND1_B = room(
  ["E Amy", "S Beth", "W Cara", "N Dana"],
  ["E Erin", "S Fay", "W Gia", "N Hope"],
  ["E Ivy", "S Jo", "W Kim"],
);
const namesB = seatedIds(ROUND1_B);

test("Test A: three tables of 4, Round 2 rotation", () => {
  const expected = room(
    ["E Dana", "S Beth", "W Gia", "N Ivy"],
    ["E Hope", "S Fay", "W Kim", "N Amy"],
    ["E Lu", "S Jo", "W Cara", "N Erin"],
  );
  assert.deepEqual(rotate(ROUND1_A), expected);
  const r = ok(buildSeating({ method: "rotation", players: seatedIds(ROUND1_A), subs: [], previous: ROUND1_A }));
  if (r.ok) assert.deepEqual(r.layout, expected);
});

test("Test B: two tables of 4 and one of 3, Round 2 rotation", () => {
  const expected = room(
    ["E Dana", "S Beth", "W Gia", "N Ivy"],
    ["E Hope", "S Fay", "W Kim", "N Amy"],
    ["E Jo", "W Cara", "N Erin"], // South empty
  );
  assert.deepEqual(rotate(ROUND1_B), expected);
  const r = ok(buildSeating({ method: "rotation", players: namesB, subs: [], previous: ROUND1_B }));
  if (r.ok) assert.deepEqual(r.layout, expected);
  assert.equal(expected[2].seats.S, undefined);
});

test("Test C: Test B for 4 rounds, everyone seated once, table sizes never change", () => {
  let layout = ROUND1_B;
  for (let round = 2; round <= 5; round++) {
    const r = ok(buildSeating({ method: "rotation", players: namesB, subs: [], previous: layout }));
    if (!r.ok) return;
    layout = r.layout;
    everyoneOnce(layout, namesB);
    assert.deepEqual(sizesOf(layout), [4, 4, 3], `Round ${round} table sizes`);
    assert.deepEqual(layout.map((t) => t.size), [4, 4, 3]);
  }
});

test("rotation with someone leaving and a late arrival keeps everyone else put", () => {
  const p = people(37);
  const r1 = ok(buildSeating({ method: "random", players: p, subs: [], rng: seededRng(4) }));
  if (!r1.ok) return;
  const pure = rotate(r1.layout);
  const left = pure[0].seats.E!;
  const now = [...p.filter((x) => x !== left), "LATE"];
  const r2 = ok(buildSeating({ method: "rotation", players: now, subs: [], previous: r1.layout }));
  if (!r2.ok) return;
  everyoneOnce(r2.layout, now);
  assert.equal(r2.layout[0].seats.E, "LATE", "late arrival takes the open seat");
  assert.equal(r2.layout[3].seats.S, pure[3].seats.S, "others unchanged");
});

test("ranked: ranks 1-4 at Table 1, 37th at the last table", () => {
  const p = people(37);
  const r = ok(buildSeating({ method: "ranked", players: [...p].reverse(), subs: [], ranking: p }));
  if (!r.ok) return;
  assert.deepEqual(WINDS.map((w) => r.layout[0].seats[w]), ["P01", "P02", "P03", "P04"]);
  assert.deepEqual(seatedIds([r.layout[9]]), ["P35", "P36", "P37"]);
});

test("ranked with avoid repeats lowers repeat opponents", () => {
  const p = people(37);
  const first = ok(buildSeating({ method: "ranked", players: p, subs: [], ranking: p }));
  if (!first.ok) return;
  const met = pairsFrom([first.layout]);
  const plain = ok(buildSeating({ method: "ranked", players: p, subs: [], ranking: p }));
  const swapped = ok(buildSeating({ method: "ranked", players: p, subs: [], ranking: p, metBefore: met, avoidRepeats: true }));
  if (!plain.ok || !swapped.ok) return;
  const repeats = (l: Layout) => [...pairsFrom([l])].filter((k) => met.has(k)).length;
  assert.ok(repeats(swapped.layout) < repeats(plain.layout), `${repeats(swapped.layout)} < ${repeats(plain.layout)}`);
  everyoneOnce(swapped.layout, p);
});

test("5 players can't be seated; 5 + 1 sub can", () => {
  const r = buildSeating({ method: "random", players: people(5), subs: [] });
  assert.equal(r.ok, false);
  const r2 = ok(buildSeating({ method: "random", players: people(5), subs: ["S1"] }));
  if (r2.ok) assert.deepEqual(sizesOf(r2.layout), [3, 3]);
});
