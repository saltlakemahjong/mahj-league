// Run with: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  NMJL_DEFAULT as R, afterConfirmation, checkAnswers, correctGame, gameCounter, scoreGame, seatedAt, seatsFromTable, tableState, tileState, totalsByPlayer, withPoints,
  type CorrectionContext, type Game, type GameAnswers,
} from "./games.ts";
import type { Layout } from "./seating.ts";

const ALL = ["E", "S", "W", "N"] as const;
const mj = (o: Partial<Extract<GameAnswers, { outcome: "mahjong" }>> = {}): GameAnswers => ({
  outcome: "mahjong", winner: "S", hand_value: 30, self_pick: false, jokerless: "no", thrower: "W", high_exposures: true, ...o,
});

// ---------- Scoring ----------
test("thrown win, 2+ exposures: winner +card value, thrower -20, others 0", () => {
  assert.deepEqual(scoreGame(mj(), [...ALL], R), { E: 0, S: 30, W: -20, N: 0 });
});

test("thrown win, 0-1 exposures: thrower -10", () => {
  assert.deepEqual(scoreGame(mj({ high_exposures: false }), [...ALL], R), { E: 0, S: 30, W: -10, N: 0 });
});

test("self-pick + jokerless: +10 +10, nobody loses points", () => {
  assert.deepEqual(scoreGame(mj({ self_pick: true, thrower: null, jokerless: "yes" }), [...ALL], R), { E: 0, S: 50, W: 0, N: 0 });
});

test("Singles & Pairs never gets the jokerless bonus", () => {
  assert.equal(scoreGame(mj({ jokerless: "singles_pairs" }), [...ALL], R).S, 30);
});

test("wall game: +10 each, also at a 3-player table", () => {
  assert.deepEqual(scoreGame({ outcome: "wall" }, ["E", "S", "W"], R), { E: 10, S: 10, W: 10 });
});

test("rules are editable per league", () => {
  const custom = { ...R, jokerless_bonus: 20, throw_penalty_high: 25 };
  assert.deepEqual(scoreGame(mj({ jokerless: "yes" }), [...ALL], custom), { E: 0, S: 50, W: -25, N: 0 });
});

test("bad answers are caught", () => {
  assert.equal(checkAnswers(mj({ thrower: "S" }), [...ALL]).ok, false, "winner threw to self");
  assert.equal(checkAnswers(mj({ thrower: null }), [...ALL]).ok, false, "no thrower on a thrown win");
  assert.equal(checkAnswers(mj({ winner: "N" }), ["E", "S", "W"]).ok, false, "no North at a 3-player table");
  assert.equal(checkAnswers(mj({ hand_value: 0 }), [...ALL]).ok, false);
});

// ---------- Tablemate confirmation ----------
const seats4 = [
  { wind: "E" as const, credited: "ann", played_by: "ann", points: 0 },
  { wind: "S" as const, credited: "bea", played_by: "bea", points: 30 },
  { wind: "W" as const, credited: "cara", played_by: "cara", points: -20 },
  { wind: "N" as const, credited: "dot", played_by: "dot", points: 0 },
];

test("confirmed only when all three tablemates confirm", () => {
  const g = { seats: seats4, status: "submitted" as const };
  assert.equal(afterConfirmation(g, "ann", [{ member: "bea", action: "confirm" }, { member: "cara", action: "confirm" }]), "submitted");
  assert.equal(afterConfirmation(g, "ann", [
    { member: "bea", action: "confirm" }, { member: "cara", action: "confirm" }, { member: "dot", action: "confirm" },
  ]), "confirmed");
});

test("a flag sends the game to East for review", () => {
  const g = { seats: seats4, status: "submitted" as const };
  assert.equal(afterConfirmation(g, "ann", [{ member: "bea", action: "confirm" }, { member: "cara", action: "flag", note: "I self-picked" }]), "review");
});

// ---------- Admin corrections ----------
// Round 1: Table 3 = Ann, Bea, Cara, Dot. Table 4 = Eve, Fran, Gail, Hope. Sub Sal is playing for Hope.
const layout: Layout = [
  { table: 3, size: 4, seats: { E: "ann", S: "bea", W: "cara", N: "dot" } },
  { table: 4, size: 4, seats: { E: "eve", S: "fran", W: "gail", N: "sal" } },
  { table: 5, size: 3, seats: { E: "iris", S: "june", W: "kit" } },
];
const credited = { "4N": "hope" };
const ctx = (games: Game[] = []): CorrectionContext => ({
  rules: R, layout, credited, registered: new Set(["ann", "bea", "cara", "dot", "eve", "fran", "gail", "hope", "iris", "june", "kit"]),
  roundGames: games.map(({ id, table, game_number, status }) => ({ id, table, game_number, status })),
});
const game = (id: string, table: number, n: number, a: GameAnswers = mj()): Game => ({
  id, round_number: 1, table, game_number: n, status: "confirmed", answers: a,
  seats: withPoints(seatsFromTable(layout, credited, table), a, R),
});

test("WRONG TABLE: game entered at Table 3 is moved to Table 4; points go to Table 4's players", () => {
  const wrong = game("g1", 3, 2); // Bea +30, Cara -20 (but it was really played at Table 4)
  const t4 = game("g0", 4, 1, { outcome: "wall" }); // Table 4 already has game 1 and game 2 is free
  const t4b = game("g9", 4, 2, { outcome: "wall" });
  const r = correctGame(wrong, { table: 4, reason: "Wrong table" }, ctx([wrong, t4, t4b]));
  assert.ok(r.ok);
  if (!r.ok) return;
  assert.equal(r.game.table, 4);
  assert.equal(r.game.game_number, 3, "takes the next free game number at Table 4");
  const by = Object.fromEntries(r.game.seats.map((s) => [s.wind, s]));
  assert.equal(by.S.credited, "fran"); assert.equal(by.S.points, 30);
  assert.equal(by.W.credited, "gail"); assert.equal(by.W.points, -20);
  assert.equal(by.N.played_by, "sal"); assert.equal(by.N.credited, "hope", "sub's seat still scores for Hope");
  // Table 3 players lose the points; Table 4 players get them.
  const totals = totalsByPlayer([r.game]);
  assert.equal(totals.get("bea"), undefined);
  assert.equal(totals.get("fran"), 30);
  assert.equal(r.audit.action, "moved_table");
  assert.equal(r.audit.before.table, 3);
  assert.equal(r.audit.reason, "Wrong table");
});

test("WRONG TABLE: can't move a North win to a 3-player table", () => {
  const g = game("g1", 3, 1, mj({ winner: "N" }));
  const r = correctGame(g, { table: 5, reason: "Wrong table" }, ctx([g]));
  assert.equal(r.ok, false);
});

test("PAST CORRECTION: fixes a confirmed game from an earlier session and season totals update", () => {
  // Session 1 (closed) game 2 at Table 3: entered as thrown, really self-picked.
  const s1g2 = game("old", 3, 2, mj({ hand_value: 35, thrower: "W", high_exposures: false })); // Bea +35, Cara -10
  const s2g1 = game("new", 3, 1, mj({ winner: "W", thrower: "S", hand_value: 25 })); // Cara +25, Bea -20 (this session)
  const before = totalsByPlayer([s1g2, s2g1]);
  assert.equal(before.get("bea"), 15); assert.equal(before.get("cara"), 15);

  const r = correctGame(s1g2, {
    answers: mj({ hand_value: 35, self_pick: true, thrower: null, high_exposures: false }),
    reason: "Self-pick missed: Bea drew it from the wall",
  }, ctx([s1g2]));
  assert.ok(r.ok);
  if (!r.ok) return;
  const after = totalsByPlayer([r.game, s2g1]);
  assert.equal(after.get("bea"), 25, "35 + 10 self-pick - 20 this session");
  assert.equal(after.get("cara"), 25, "no longer loses 10");
  assert.equal(r.audit.action, "changed_score");
  assert.equal(r.audit.before.seats.find((s) => s.wind === "W")!.points, -10);
  assert.equal(r.audit.after.seats.find((s) => s.wind === "W")!.points, 0);
});

test("PAST CORRECTION: no reason, no change", () => {
  const g = game("old", 3, 2);
  const r = correctGame(g, { answers: { outcome: "wall" }, reason: "   " }, ctx([g]));
  assert.equal(r.ok, false);
});

test("Admin changes who played a seat: a sub keeps scoring for the seat's player, a registered player scores for themself", () => {
  const g = game("g1", 3, 1); // Bea won at South
  const sub = correctGame(g, { playedBy: { S: "sal" }, reason: "Sub Sal played South" }, ctx([g]));
  assert.ok(sub.ok);
  if (sub.ok) {
    const s = sub.game.seats.find((x) => x.wind === "S")!;
    assert.equal(s.played_by, "sal"); assert.equal(s.credited, "bea");
  }
  const swap = correctGame(g, { playedBy: { S: "iris" }, reason: "Iris sat there" }, ctx([g]));
  assert.ok(swap.ok);
  if (swap.ok) assert.equal(swap.game.seats.find((x) => x.wind === "S")!.credited, "iris");
  assert.equal(correctGame(g, { playedBy: { S: "cara" }, reason: "x" }, ctx([g])).ok, false, "Cara is already at West");
});

test("Admin void: game counts for nobody, audit keeps the old score", () => {
  const g = game("g1", 3, 1);
  const r = correctGame(g, { status: "voided", reason: "Time was called" }, ctx([g]));
  assert.ok(r.ok);
  if (!r.ok) return;
  assert.equal(totalsByPlayer([r.game]).size, 0);
  assert.equal(r.audit.action, "voided");
  assert.equal(r.audit.before.status, "confirmed");
});

// ---------- Game counter and who can enter ----------
test("game counter: Game 1 of 4, then 3 of 4, then done", () => {
  assert.deepEqual(gameCounter([], 1, R), { current: 1, total: 4, untilTime: false });
  const g = (n: number, status: Game["status"] = "confirmed") => ({ table: 1, game_number: n, status });
  assert.deepEqual(gameCounter([g(1), g(2, "voided"), { ...g(1), table: 2 }], 1, R), { current: 3, total: 4, untilTime: false });
  assert.deepEqual(gameCounter([g(1), g(2), g(3), g(4)], 1, R), { current: null, total: 4, untilTime: false });
});

test("time limit rounds: tables keep playing past the games setting, up to 10", () => {
  const timed = { ...R, max_games: 10, until_time: true };
  const g = (n: number) => ({ table: 1, game_number: n, status: "confirmed" as const });
  assert.deepEqual(gameCounter([1, 2, 3, 4].map(g), 1, timed), { current: 5, total: 10, untilTime: true });
  assert.equal(gameCounter([1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map(g), 1, timed).current, null);
});

test("any seated player can enter a game, nobody from another table", () => {
  const layout: Layout = [{ table: 1, size: 4, seats: { E: "a", S: "b", W: "c", N: "d" } }, { table: 2, size: 3, seats: { E: "e", S: "f", W: "g" } }];
  assert.equal(seatedAt(layout, 1, "a"), true);
  assert.equal(seatedAt(layout, 1, "c"), true);
  assert.equal(seatedAt(layout, 1, "e"), false);
  assert.equal(seatedAt(layout, 3, "a"), false);
});

test("a backup scorer's game is confirmed by the other tablemates, including East", () => {
  const g = { status: "submitted" as const, seats: (["E", "S", "W", "N"] as const).map((w, i) => ({ wind: w, credited: "abcd"[i], played_by: "abcd"[i], points: 0 })) };
  assert.equal(afterConfirmation(g, "b", [{ member: "c", action: "confirm" }, { member: "d", action: "confirm" }]), "submitted");
  assert.equal(afterConfirmation(g, "b", [{ member: "a", action: "confirm" }, { member: "c", action: "confirm" }, { member: "d", action: "confirm" }]), "confirmed");
});

test("Round control: table state, worst problem first", () => {
  const g = (status: Game["status"]) => ({ status });
  assert.equal(tableState([], false, false), "playing");
  assert.equal(tableState([g("confirmed")], false, false), "playing");
  assert.equal(tableState([g("confirmed"), g("submitted")], false, false), "waiting");
  assert.equal(tableState([g("submitted"), g("review")], false, false), "review");
  assert.equal(tableState([g("review"), g("disputed")], true, false), "disputed");
  assert.equal(tableState([g("confirmed")], true, false), "done");
  assert.equal(tableState([g("confirmed")], false, true), "done"); // time called
  assert.equal(tableState([g("submitted")], true, true), "waiting"); // still needs a confirm
});

test("Round control card state follows the legend", () => {
  const g = (status: string) => ({ status }) as Parameters<typeof tileState>[0][number];
  assert.equal(tileState([], false, false, false), "not_started");
  assert.equal(tileState([], false, false, true), "playing");
  assert.equal(tileState([g("submitted")], false, false, true), "waiting");
  assert.equal(tileState([g("review")], false, false, true), "waiting");
  assert.equal(tileState([g("disputed")], false, false, true), "with_you");
  assert.equal(tileState([g("confirmed")], true, false, true), "done");
});
