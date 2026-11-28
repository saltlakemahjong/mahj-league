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

test("37 players, round 2 rotation follows the SLMC rule", () => {
  const p = people(37);
  const r1 = ok(buildSeating({ method: "random", players: p, subs: [], rng: seededRng(3) }));
  if (!r1.ok) return;
  const r2 = ok(buildSeating({ method: "rotation", players: p, subs: [], previous: r1.layout }));
  if (!r2.ok) return;
  const a = r1.layout, b = r2.layout, T = a.length;
  everyoneOnce(b, p);
  assert.deepEqual(sizesOf(b), sizesOf(a), "3-player tables stay put");
  for (let i = 0; i < T; i++) {
    const below = a[(i + 1) % T], above = a[(i - 1 + T) % T];
    assert.equal(b[i].seats.S, a[i].seats.S, `T${i + 1}: South stays`);
    assert.equal(b[i].seats.W, above.seats.W, `T${i + 1}: West came down from the table above`);
    if (a[i].size === 4) {
      assert.equal(b[i].seats.E, a[i].seats.N, `T${i + 1}: North slid to East`);
      assert.equal(b[i].seats.N, below.seats.E, `T${i + 1}: incoming East took North`);
    } else {
      assert.equal(b[i].seats.E, below.seats.E, `T${i + 1}: incoming East sits East (no North seat)`);
    }
  }
  // Wraps: Table 1's East goes to the last table, last table's West goes to Table 1.
  assert.equal(b[T - 1].seats.E, a[0].seats.E);
  assert.equal(b[0].seats.W, a[T - 1].seats.W);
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
