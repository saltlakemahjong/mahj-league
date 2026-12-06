import { test } from "node:test";
import assert from "node:assert/strict";
import { leagueSessionPlace, placeFromForm, timeInput } from "./season-plan.ts";
import { fmtTime, leagueSessionLine } from "./format.ts";

const form = (v: Record<string, string>) => (k: string) => v[k] ?? "";

test("start time and location from a form", () => {
  assert.deepEqual(placeFromForm(form({ start_time: "18:30", location: "  Zupas   Community Room " })),
    { start_time: "18:30", location: "Zupas Community Room" });
  assert.deepEqual(placeFromForm(form({ start_time: "9:05:00" })), { start_time: "09:05", location: null });
  assert.deepEqual(placeFromForm(form({})), { start_time: null, location: null });
  assert.deepEqual(placeFromForm(form({ start_time: "25:00" })), { error: "start_time" });
  assert.deepEqual(placeFromForm(form({ start_time: "six thirty" })), { error: "start_time" });
  assert.equal((placeFromForm(form({ location: "x".repeat(200) })) as { location: string }).location.length, 120);
});

test("a session uses its own time and place, else the season's", () => {
  const season = { start_time: "18:30:00", location: "Zupas Community Room" };
  assert.deepEqual(leagueSessionPlace({ start_time: null, location: null }, season), season);
  assert.deepEqual(leagueSessionPlace({ start_time: "19:00:00", location: null }, season), { start_time: "19:00:00", location: "Zupas Community Room" });
  assert.deepEqual(leagueSessionPlace({}, {}), { start_time: null, location: null });
  assert.equal(timeInput("18:30:00"), "18:30");
  assert.equal(timeInput(null), "");
});

test("time format and session band line", () => {
  assert.equal(fmtTime("18:30:00"), "6:30 PM");
  assert.equal(fmtTime("00:05"), "12:05 AM");
  assert.equal(fmtTime("12:00"), "12:00 PM");
  assert.equal(fmtTime(null), "");
  assert.equal(leagueSessionLine("Session 1 of 5", "Tue, Dec 1", "18:30:00", "Zupas Community Room"),
    "Session 1 of 5 · Tue, Dec 1, 6:30 PM · Zupas Community Room");
  assert.equal(leagueSessionLine("Session 1 of 5", "Tue, Dec 1", null, null), "Session 1 of 5 · Tue, Dec 1");
});
