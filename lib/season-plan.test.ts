import { test } from "node:test";
import assert from "node:assert/strict";
import { copySettings, nextStartAfter, leagueSessionDates, planLeagueSessions, settingsFromForm, type SeasonSettings } from "./season-plan.ts";

const base: SeasonSettings = {
  start_date: "2027-01-06", frequency: "weekly", nights_count: 3,
  rounds_per_session: 2, round_minutes: 60, games_counted: 3,
  scoring: { self_pick_bonus: 10, jokerless_bonus: 10, throw_penalty_low: 10, throw_penalty_high: 20, wall_game_points: 10, max_games: 4 },
  auto_confirm_minutes: 5, round1_method: "random", seating_method: "rotation", avoid_repeats: true,
};

test("weekly and every-2-weeks dates", () => {
  assert.deepEqual(leagueSessionDates("2027-01-06", "weekly", 3), ["2027-01-06", "2027-01-13", "2027-01-20"]);
  assert.deepEqual(leagueSessionDates("2026-12-30", "every_2_weeks", 2), ["2026-12-30", "2027-01-13"]);
});

test("monthly keeps the day, or the last day of a short month", () => {
  assert.deepEqual(leagueSessionDates("2027-01-31", "monthly", 3), ["2027-01-31", "2027-02-28", "2027-03-31"]);
});

test("new season: every session is added", () => {
  const p = planLeagueSessions(base, []);
  assert.deepEqual(p.add.map((n) => n.number), [1, 2, 3]);
  assert.equal(p.move.length + p.remove.length, 0);
});

test("changing the start date moves only unused scheduled sessions", () => {
  const existing = [
    { id: "a", number: 1, date: "2027-01-06", status: "closed", used: true },
    { id: "b", number: 2, date: "2027-01-13", status: "scheduled", used: false },
    { id: "c", number: 3, date: "2027-01-20", status: "scheduled", used: false },
  ];
  const p = planLeagueSessions({ ...base, start_date: "2027-01-07" }, existing);
  assert.deepEqual(p.move, [{ id: "b", date: "2027-01-14" }, { id: "c", date: "2027-01-21" }]);
});

test("fewer sessions removes unused ones, keeps used ones", () => {
  const existing = [
    { id: "a", number: 1, date: "2027-01-06", status: "closed", used: true },
    { id: "b", number: 2, date: "2027-01-13", status: "check_in", used: true },
    { id: "c", number: 3, date: "2027-01-20", status: "scheduled", used: false },
  ];
  const p = planLeagueSessions({ ...base, nights_count: 1 }, existing);
  assert.deepEqual(p.remove, ["c"]);
  assert.deepEqual(p.kept, [2]);
});

test("copy settings keeps everything but the start date, and doesn't share scoring", () => {
  const c = copySettings(base, "2027-04-07");
  assert.equal(c.start_date, "2027-04-07");
  assert.equal(c.round_minutes, 60);
  c.scoring.jokerless_bonus = 20;
  assert.equal(base.scoring.jokerless_bonus, 10);
});

test("next season starts one step after the last session", () => {
  assert.equal(nextStartAfter(base), "2027-01-27");
});

test("form values are checked and pulled into range", () => {
  const f: Record<string, string> = {
    start_date: "2027-01-06", frequency: "monthly", nights_count: "99", rounds_per_session: "2", round_minutes: "60",
    games_counted: "9", "scoring.jokerless_bonus": "20", "scoring.max_games": "4", seating_method: "ranked", avoid_repeats: "on",
  };
  const s = settingsFromForm((k) => f[k] ?? "", base);
  assert.ok(!("error" in s));
  assert.equal(s.nights_count, 52);
  assert.equal(s.games_counted, 4); // can't count more games than are played
  assert.equal(s.scoring.jokerless_bonus, 20);
  assert.equal(s.scoring.self_pick_bonus, 10); // blank keeps the default
  assert.equal(s.seating_method, "ranked");
  assert.deepEqual(settingsFromForm(() => "", base), { error: "start_date" });
});
