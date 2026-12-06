// Run with: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { computeStandings, movement, rankLabel, rankingFrom, seasonStandings, type StandingGame } from "./standings.ts";
import type { GameAnswers } from "./games.ts";
import type { Wind } from "./seating.ts";

const names = new Map([["a", "Ann"], ["b", "Bea"], ["c", "Cal"], ["d", "Dot"], ["sub", "Sam Sub"]]);
const registered = new Set(["a", "b", "c", "d"]);
const SEATS: [Wind, string][] = [["E", "a"], ["S", "b"], ["W", "c"], ["N", "d"]];

/** A game where `pts` gives each wind's points. */
function game(round: string, pts: Partial<Record<Wind, number>>, o: {
  winner?: Wind; thrower?: Wind | null; status?: StandingGame["status"]; who?: [Wind, string][]; credited?: Partial<Record<Wind, string>>;
} = {}): StandingGame {
  const answers: GameAnswers = o.winner
    ? { outcome: "mahjong", winner: o.winner, hand_value: 25, self_pick: !o.thrower, jokerless: "no", thrower: o.thrower ?? null, high_exposures: false }
    : { outcome: "wall" };
  return {
    round_id: round, status: o.status ?? "confirmed", answers,
    seats: (o.who ?? SEATS).map(([wind, id]) => ({ wind, played_by: id, credited: o.credited?.[wind] ?? id, points: pts[wind] ?? 0 })),
  };
}
const opts = { counted: 3, names, registered };
const by = (rows: ReturnType<typeof computeStandings>) => Object.fromEntries(rows.map((r) => [r.member, r]));

test("best 3 of 4 games count per round", () => {
  const rows = by(computeStandings([
    game("r1", { E: 30, S: -10 }, { winner: "E", thrower: "S" }),
    game("r1", { E: 25 }, { winner: "E" }),
    game("r1", { E: -20, S: 40 }, { winner: "S", thrower: "E" }),
    game("r1", { E: 10, S: 10, W: 10, N: 10 }),
  ], opts));
  assert.equal(rows.a.points, 65); // 30 + 25 + 10, the -20 is dropped
  assert.equal(rows.a.games, 3);
  assert.equal(rows.a.throwIns, 0); // the dropped game had the throw-in
  assert.equal(rows.b.points, 50); // 40 + 10 + 0 (the -10 is dropped)
});

test("session = sum of rounds; each round counts its own best 3", () => {
  const rows = by(computeStandings([
    game("r1", { E: 30 }, { winner: "E" }), game("r2", { E: 20 }, { winner: "E" }),
  ], opts));
  assert.equal(rows.a.points, 50);
  assert.equal(rows.a.mahjongs, 2);
});

test("only confirmed games count; unconfirmed still list the player", () => {
  const rows = by(computeStandings([
    game("r1", { E: 30 }, { winner: "E", status: "submitted" }),
    game("r1", { S: 30 }, { winner: "S", status: "voided" }),
  ], opts));
  assert.equal(rows.a.points, 0);
  assert.equal(rows.b.points, 0);
  assert.equal(Object.keys(rows).length, 4);
});

test("a sub's points go to the player they sat in for; the sub isn't listed", () => {
  const rows = computeStandings([
    game("r1", { N: 30 }, { winner: "N", who: [["E", "a"], ["S", "b"], ["W", "c"], ["N", "sub"]], credited: { N: "d" } }),
  ], opts);
  assert.equal(by(rows).d.points, 30);
  assert.ok(!rows.some((r) => r.member === "sub"));
});

test("tie-break: most mahjongs, then fewest throw-ins", () => {
  const rows = computeStandings([
    // Ann: one 20-point mahjong. Bea: two 10-point wall games. Both 20.
    game("r1", { E: 20 }, { winner: "E" }),
    game("r1", { S: 10 }),
    game("r1", { S: 10 }),
  ], opts);
  const a = rows.find((r) => r.member === "a")!, b = rows.find((r) => r.member === "b")!;
  assert.equal(a.points, 20); assert.equal(b.points, 20);
  assert.ok(a.rank < b.rank, "more mahjongs ranks higher");

  const r2 = computeStandings([
    game("r1", { E: 10, S: 10 }),                        // wall-ish: a and b +10
    game("r1", { E: 0, W: 25 }, { winner: "W", thrower: "E" }), // a threw in (0 here so points stay level)
    game("r1", { S: 0, N: 25 }, { winner: "N", thrower: null }),
  ], opts);
  const a2 = r2.find((r) => r.member === "a")!, b2 = r2.find((r) => r.member === "b")!;
  assert.equal(a2.points, b2.points);
  assert.equal(a2.mahjongs, b2.mahjongs);
  assert.ok(b2.rank < a2.rank, "fewer throw-ins ranks higher");
});

test("still tied: shared rank T-n, listed alphabetically", () => {
  const rows = computeStandings([game("r1", { E: 40, S: 10, W: 10, N: 0 }, { winner: "E" })], {
    ...opts, names: new Map([["a", "Ann"], ["b", "Zoe"], ["c", "Bea"], ["d", "Dot"]]),
  });
  assert.deepEqual(rows.map((r) => [r.name, rankLabel(r)]), [["Ann", "1"], ["Bea", "T-2"], ["Zoe", "T-2"], ["Dot", "4"]]);
});

test("include lists seated players with no games yet", () => {
  const rows = computeStandings([], { ...opts, include: ["a", "b", "sub"] });
  assert.deepEqual(rows.map((r) => r.member), ["a", "b"]);
  assert.ok(rows.every((r) => r.tied && r.rank === 1));
});

test("movement arrows: up, down, new", () => {
  const before = computeStandings([game("r1", { E: 30, S: 20 }, { winner: "E" })], { ...opts, registered: new Set(["a", "b"]) });
  const now = computeStandings([
    game("r1", { E: 30, S: 20 }, { winner: "E" }), game("r2", { S: 40, W: 5 }, { winner: "S" }),
  ], { ...opts, registered: new Set(["a", "b", "c"]) });
  const m = movement(now, before);
  assert.equal(m.get("b"), 1);
  assert.equal(m.get("a"), -1);
  assert.equal(m.get("c"), null);
  assert.equal(movement(now, null).get("a"), null);
});

test("ranking for seating: best first, players without games left out", () => {
  const rows = computeStandings([game("r1", { E: 5, S: 30 }, { winner: "S", who: [["E", "a"], ["S", "b"]] })], { ...opts, include: ["c"] });
  assert.deepEqual(rankingFrom(rows), ["b", "a"]);
});

// ---------- Season standings: total, or total minus lowest session ----------
// Round ids here are "s<session>r<round>", so the session is the part before "r".
const sessionOf = (g: StandingGame) => g.round_id.split("r")[0];
const season = (games: StandingGame[], mode: "total" | "drop_lowest", played: string[]) =>
  by(seasonStandings(games, { ...opts, include: registered, mode, sessionOf, played }));

test("total points: every session adds up (same as before)", () => {
  const games = [game("s1r1", { E: 30 }, { winner: "E" }), game("s2r1", { E: 10, S: 10, W: 10, N: 10 })];
  const rows = season(games, "total", ["s1", "s2"]);
  assert.deepEqual(seasonStandings(games, { ...opts, include: registered, mode: "total", sessionOf, played: ["s1", "s2"] }),
    computeStandings(games, { ...opts, include: registered }));
  assert.equal(rows.a.points, 40);
});

test("drop lowest drops exactly one session, the lowest", () => {
  const rows = season([
    game("s1r1", { E: 30, S: 5 }, { winner: "E" }),
    game("s2r1", { E: -10, S: 20 }, { winner: "S", thrower: "E" }),
    game("s3r1", { E: 25, S: 15 }, { winner: "E" }),
  ], "drop_lowest", ["s1", "s2", "s3"]);
  assert.equal(rows.a.points, 55); // 30 + 25, the -10 session dropped
  assert.equal(rows.a.droppedSession, "s2");
  assert.equal(rows.a.throwIns, 0); // the dropped session's throw-in doesn't count
  assert.equal(rows.b.points, 35); // 20 + 15, the 5 session dropped
});

test("drop lowest: a missed session counts as 0 and is the one dropped", () => {
  const rows = season([
    game("s1r1", { E: 30, S: 40 }, { winner: "S" }),
    game("s2r1", { E: 20 }, { winner: "E" }), // Bea played and scored 0
    game("s3r1", { E: 10, S: 10, W: 10 }, { who: [["E", "a"], ["S", "c"], ["W", "d"]] }), // Bea missed, no sub
  ], "drop_lowest", ["s1", "s2", "s3"]);
  // b: 40, 0, missed (0) -> one 0 dropped, total 40
  assert.equal(rows.b.points, 40);
});

test("drop lowest: a player who missed 2 sessions only has one 0 dropped", () => {
  const games = [
    game("s1r1", { E: 30, S: 20, W: 10, N: 5 }, { winner: "E" }),
    // Sessions 2 and 3: Dot (d) is away, no sub. Ann, Bea, Cal play a 3-player table.
    game("s2r1", { E: 15, S: 15, W: 15 }, { who: [["E", "a"], ["S", "b"], ["W", "c"]] }),
    game("s3r1", { E: 25, S: -10, W: 0 }, { winner: "E", thrower: "S", who: [["E", "a"], ["S", "b"], ["W", "c"]] }),
    game("s4r1", { E: 40, S: 10, W: 10, N: 12 }, { winner: "E" }),
  ];
  const rows = season(games, "drop_lowest", ["s1", "s2", "s3", "s4"]);
  // Dot: 5, 0 (missed), 0 (missed), 12 -> one 0 dropped -> 5 + 0 + 12 = 17
  assert.equal(rows.d.points, 17);
  assert.ok(["s2", "s3"].includes(rows.d.droppedSession!));
  // Bea: 20, 15, -10, 10 -> the -10 dropped -> 45
  assert.equal(rows.b.points, 45);
  assert.equal(rows.b.droppedSession, "s3");
});

test("drop lowest: future sessions are not counted as 0", () => {
  const rows = season([game("s1r1", { E: 30 }, { winner: "E" }), game("s2r1", { E: 20 }, { winner: "E" })],
    "drop_lowest", ["s1", "s2"]); // sessions 3-10 not played yet
  assert.equal(rows.a.points, 30); // 20 dropped; nothing else counts as 0
});

test("drop lowest: nothing is dropped after only one session", () => {
  const rows = season([game("s1r1", { E: 30 }, { winner: "E" })], "drop_lowest", ["s1"]);
  assert.equal(rows.a.points, 30);
  assert.equal(rows.a.droppedSession, undefined);
});

test("drop lowest: tie-breakers use only the counted sessions", () => {
  // Ann's only mahjong is in her dropped session, so it doesn't count. Both total 55;
  // Bea has 1 mahjong in her counted sessions, Ann has 0, so Bea ranks first.
  const rows = season([
    game("s1r1", { E: 5, S: 0 }, { winner: "E" }),   // Ann mahjong (5) -> her lowest, dropped
    game("s2r1", { E: 30, S: 30 }),
    game("s3r1", { E: 25, S: 25 }, { winner: "S" }), // Bea mahjong
  ], "drop_lowest", ["s1", "s2", "s3"]);
  assert.equal(rows.a.points, 55); assert.equal(rows.b.points, 55);
  assert.equal(rows.a.mahjongs, 0); assert.equal(rows.b.mahjongs, 1);
  assert.equal(rows.b.rank, 1); assert.equal(rows.a.rank, 2);
});
