// Run with: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { allStandIns, applyStandIns, carriedOver, rankSubs, roundsLeft, standInsFor, type Booking } from "./subs.ts";
import { buildSeating, seatedIds } from "./seating.ts";
import { csvCell, standingsCsv } from "./export-csv.ts";

const here = (ids: string[]) => (id: string) => ids.includes(id);

test("a booking applies from its round, and only when the sub is here", () => {
  const b: Booking[] = [{ player: "p1", sub: "s1", from_round: 2 }, { player: "p2", sub: "s2", from_round: 1 }];
  assert.deepEqual([...standInsFor(b, 1, here(["s1", "s2"]))], [["p2", "s2"]]);
  assert.deepEqual([...standInsFor(b, 2, here(["s1", "s2"]))], [["p1", "s1"], ["p2", "s2"]]);
  assert.deepEqual([...standInsFor(b, 2, here(["s2"]))], [["p2", "s2"]]);
});

test("whole-session sub takes the absent player's place; not used as a spare", () => {
  const r = applyStandIns({ players: ["a", "b", "c"], subs: ["s1", "s9"], ranking: [] }, new Map([["d", "s1"]]));
  assert.deepEqual(r.players, ["a", "b", "c", "s1"]);
  assert.deepEqual(r.subs, ["s9"]);
});

test("rest-of-session sub replaces the player in rotation and ranking", () => {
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

test("standings CSV has season, sessions and this session's rounds", () => {
  const s = (member: string, name: string, points: number, rank: number, tied = false) =>
    ({ member, name, points, mahjongs: 1, throwIns: 0, games: 3, rank, tied });
  const csv = standingsCsv({
    season: [s("a", "Ann", 90, 1), s("b", "Bea", 40, 2, true), s("c", "Cy", 40, 2, true)],
    leagueSessions: [{ number: 2, points: new Map([["a", 50]]) }, { number: 1, points: new Map([["a", 40], ["b", 40]]) }],
    thisLeagueSession: 2,
    rounds: [{ number: 1, points: new Map([["a", 30]]) }, { number: 2, points: new Map([["a", 20], ["c", -10]]) }],
  });
  const lines = csv.trim().split("\r\n");
  assert.equal(lines[0], "Season rank,Player,Season total (through Session 2),Mahjongs,Throw-ins,Session 1,Session 2,Session 2 Round 1,Session 2 Round 2,Session 2 total");
  assert.equal(lines[1], "1,Ann,90,1,0,40,50,30,20,50");
  assert.equal(lines[2], "T-2,Bea,40,1,0,40,0,0,0,0");
  assert.equal(lines[3], "T-2,Cy,40,1,0,0,0,0,-10,-10");
});

test("a sub put in mid-round keeps playing for that player next round, even if it makes 3-player tables", () => {
  // Round 1: 8 players. p1 leaves after a few games; Admin puts s1 in her seat.
  const r1 = {
    number: 1, credited: { "1S": "p1" },
    layout: [
      { table: 1, size: 4 as const, seats: { E: "p0", S: "s1", W: "p2", N: "p3" } },
      { table: 2, size: 4 as const, seats: { E: "p4", S: "p5", W: "p6", N: "p7" } },
    ],
  };
  // Round 2: a late player (p8) arrived, so the 8 players alone would split evenly.
  const isHere = here(["p0", "p2", "p3", "p4", "p5", "p6", "p7", "p8", "s1"]);
  const standIns = allStandIns([], [r1], 2, isHere);
  assert.deepEqual([...standIns], [["p1", "s1"]]);
  const a = applyStandIns({ players: ["p0", "p2", "p3", "p4", "p5", "p6", "p7", "p8"], subs: ["s1"], previous: r1.layout, ranking: [] }, standIns);
  const r2 = buildSeating({ method: "rotation", ...a });
  assert.ok(r2.ok);
  assert.ok(seatedIds(r2.layout).includes("s1"));
  assert.deepEqual(r2.layout.map((t) => t.size), [3, 3, 3]);
});

test("carry-over stops when the player comes back, or the sub is booked for someone else", () => {
  const r1 = { number: 1, credited: { "1S": "p1" }, layout: [{ table: 1, size: 4 as const, seats: { E: "p0", S: "s1", W: "p2", N: "p3" } }] };
  assert.equal(carriedOver([r1], 2, here(["s1", "p1"])).size, 0); // p1 is back
  assert.equal(carriedOver([r1], 2, here(["p0"])).size, 0);       // s1 went home
  assert.equal(carriedOver([r1], 1, here(["s1"])).size, 0);       // only earlier rounds count
  const booked = allStandIns([{ player: "p9", sub: "s1", from_round: 2 }], [r1], 2, here(["s1"]));
  assert.deepEqual([...booked], [["p9", "s1"]]);
});
