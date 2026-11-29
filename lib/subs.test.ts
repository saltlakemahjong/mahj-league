// Run with: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { applyStandIns, rankSubs, roundsLeft, standInsFor, type Booking } from "./subs.ts";
import { buildSeating } from "./seating.ts";
import { csvCell, standingsCsv } from "./export-csv.ts";

const here = (ids: string[]) => (id: string) => ids.includes(id);

test("a booking applies from its round, and only when the sub is here", () => {
  const b: Booking[] = [{ player: "p1", sub: "s1", from_round: 2 }, { player: "p2", sub: "s2", from_round: 1 }];
  assert.deepEqual([...standInsFor(b, 1, here(["s1", "s2"]))], [["p2", "s2"]]);
  assert.deepEqual([...standInsFor(b, 2, here(["s1", "s2"]))], [["p1", "s1"], ["p2", "s2"]]);
  assert.deepEqual([...standInsFor(b, 2, here(["s2"]))], [["p2", "s2"]]);
});

test("whole-night sub takes the absent player's place; not used as a spare", () => {
  const r = applyStandIns({ players: ["a", "b", "c"], subs: ["s1", "s9"], ranking: [] }, new Map([["d", "s1"]]));
  assert.deepEqual(r.players, ["a", "b", "c", "s1"]);
  assert.deepEqual(r.subs, ["s9"]);
});

test("rest-of-night sub replaces the player in rotation and ranking", () => {
  const previous = [{ table: 1, size: 4 as const, seats: { E: "a", S: "b", W: "c", N: "d" } }];
  const r = applyStandIns({ players: ["a", "b", "c", "d"], subs: ["s1"], previous, ranking: ["d", "a"] }, new Map([["d", "s1"]]));
  assert.deepEqual(r.players, ["a", "b", "c", "s1"]);
  assert.equal(r.previous![0].seats.N, "s1");
  assert.deepEqual(r.ranking, ["s1", "a"]);
  const seated = buildSeating({ method: "rotation", players: r.players, subs: r.subs, previous: r.previous });
  assert.ok(seated.ok);
  if (seated.ok) assert.ok(Object.values(seated.layout[0].seats).includes("s1"));
});

test("no bookings changes nothing", () => {
  const input = { players: ["a"], subs: ["s"], ranking: [] };
  assert.equal(applyStandIns(input, new Map()), input);
});

test("subs list: can play first, then no answer, then can't; booked last", () => {
  const subs = [{ id: "x", name: "Xia" }, { id: "y", name: "Yan" }, { id: "z", name: "Zed" }, { id: "w", name: "Wu" }];
  const r = rankSubs(subs, new Map([["x", false], ["z", true], ["w", true]]), new Set(["w"]));
  assert.deepEqual(r.map((s) => `${s.id}:${s.availability}`), ["z:yes", "y:none", "x:no", "w:yes"]);
  assert.equal(r[3].booked, true);
});

test("rounds left to ask a sub for", () => {
  assert.deepEqual(roundsLeft(2, 0), [1, 2]);
  assert.deepEqual(roundsLeft(2, 1), [2]);
  assert.deepEqual(roundsLeft(2, 2), []);
});

test("CSV cells are quoted and formula-safe", () => {
  assert.equal(csvCell('Ann "Al" Lee'), '"Ann ""Al"" Lee"');
  assert.equal(csvCell("=HYPERLINK()"), "'=HYPERLINK()");
  assert.equal(csvCell(-20), "-20");
  assert.equal(csvCell("Lee, Ann"), '"Lee, Ann"');
});

test("standings CSV has season, nights and this night's rounds", () => {
  const s = (member: string, name: string, points: number, rank: number, tied = false) =>
    ({ member, name, points, mahjongs: 1, throwIns: 0, games: 3, rank, tied });
  const csv = standingsCsv({
    season: [s("a", "Ann", 90, 1), s("b", "Bea", 40, 2, true), s("c", "Cy", 40, 2, true)],
    nights: [{ number: 2, points: new Map([["a", 50]]) }, { number: 1, points: new Map([["a", 40], ["b", 40]]) }],
    thisNight: 2,
    rounds: [{ number: 1, points: new Map([["a", 30]]) }, { number: 2, points: new Map([["a", 20], ["c", -10]]) }],
  });
  const lines = csv.trim().split("\r\n");
  assert.equal(lines[0], "Season rank,Player,Season total (through Night 2),Mahjongs,Throw-ins,Night 1,Night 2,Night 2 Round 1,Night 2 Round 2,Night 2 total");
  assert.equal(lines[1], "1,Ann,90,1,0,40,50,30,20,50");
  assert.equal(lines[2], "T-2,Bea,40,1,0,40,0,0,0,0");
  assert.equal(lines[3], "T-2,Cy,40,1,0,0,0,0,-10,-10");
});
