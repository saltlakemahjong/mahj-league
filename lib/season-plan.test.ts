import { test } from "node:test";
import assert from "node:assert/strict";
import {
  copySettings, dateChangeProblem, nextStartAfter, leagueSessionDates, planLeagueSessions, settingsFromForm, skipProblem, type SeasonSettings,
} from "./season-plan.ts";

const base: SeasonSettings = {
  start_date: "2027-01-06", frequency: "weekly", nights_count: 3,
  rounds_per_session: 2, round_minutes: 60, games_counted: 3,
  scoring: { self_pick_bonus: 10, jokerless_bonus: 10, throw_penalty_low: 10, throw_penalty_high: 20, wall_game_points: 10, max_games: 4 },
  auto_confirm_minutes: 5, round1_method: "random", seating_method: "rotation", avoid_repeats: true,
  round_end_mode: "either", allow_three_player: false, standings_mode: "total",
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

// ---------- Batch D1: skipping and changing session dates ----------
const planned = (n: number, date: string, extra: Partial<{ status: string; used: boolean; date_locked: boolean }> = {}) =>
  ({ id: `s${n}`, number: n, date, status: "scheduled", used: false, ...extra });

test("skipping a date keeps the count: the rhythm carries on past the skipped date", () => {
  assert.deepEqual(leagueSessionDates("2027-01-06", "weekly", 3, ["2027-01-13"]), ["2027-01-06", "2027-01-20", "2027-01-27"]);
  assert.deepEqual(leagueSessionDates("2027-01-06", "weekly", 3, ["2027-01-06", "2027-01-20"]), ["2027-01-13", "2027-01-27", "2027-02-03"]);
});

test("after a skip, later sessions move to the next dates and one is added at the end", () => {
  // Session 2 (Jan 13) was skipped: it was removed and Session 3 became Session 2.
  const plan = planLeagueSessions({ ...base, skipped_dates: ["2027-01-13"] }, [planned(1, "2027-01-06"), planned(2, "2027-01-20")]);
  assert.deepEqual(plan.move, []); // Jan 20 is still the 2nd date
  assert.deepEqual(plan.add, [{ number: 3, date: "2027-01-27" }]);
});

test("lowering the count after a skip removes from the end", () => {
  const plan = planLeagueSessions({ ...base, nights_count: 2, skipped_dates: ["2027-01-13"] },
    [planned(1, "2027-01-06"), planned(2, "2027-01-20"), planned(3, "2027-01-27")]);
  assert.deepEqual(plan.remove, ["s3"]);
});

test("a date changed by hand stays put when the season's first date changes", () => {
  const plan = planLeagueSessions({ ...base, start_date: "2027-01-07" },
    [planned(1, "2027-01-06"), planned(2, "2027-01-14", { date_locked: true }), planned(3, "2027-01-20")]);
  assert.deepEqual(plan.move, [{ id: "s1", date: "2027-01-07" }, { id: "s3", date: "2027-01-21" }]);
});

test("changing a date: only sessions that haven't happened, and the dates stay in order", () => {
  const all = [planned(1, "2027-01-06", { status: "closed", used: true }), planned(2, "2027-01-13"), planned(3, "2027-01-20")];
  assert.equal(dateChangeProblem(all, "s2", "2027-01-15"), null);
  assert.equal(dateChangeProblem(all, "s1", "2027-01-07"), "happened");
  assert.equal(dateChangeProblem(all, "s2", "2027-01-20"), "order");
  assert.equal(dateChangeProblem(all, "s2", "2027-01-05"), "order");
  assert.equal(dateChangeProblem(all, "s2", ""), "bad_date");
});

test("skipping a date is only possible before the season starts", () => {
  const notStarted = [planned(1, "2027-01-06"), planned(2, "2027-01-13")];
  assert.equal(skipProblem(notStarted, "s2"), null);
  const started = [planned(1, "2027-01-06", { status: "check_in", used: true }), planned(2, "2027-01-13")];
  assert.equal(skipProblem(started, "s2"), "started");
});

test("new settings: defaults and reading from the form", () => {
  const r = settingsFromForm((k) => ({ start_date: "2027-01-06", round_end_mode: "time", allow_three_player: "on", standings_mode: "drop_lowest" } as Record<string, string>)[k] ?? "", base);
  assert.ok(!("error" in r));
  if (!("error" in r)) {
    assert.equal(r.round_end_mode, "time");
    assert.equal(r.allow_three_player, true);
    assert.equal(r.standings_mode, "drop_lowest");
  }
  const d = settingsFromForm((k) => (k === "start_date" ? "2027-01-06" : ""), base);
  if (!("error" in d)) {
    assert.equal(d.round_end_mode, "either");
    assert.equal(d.allow_three_player, false);
    assert.equal(d.standings_mode, "total");
  }
});
