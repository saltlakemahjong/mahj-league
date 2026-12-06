// Run with: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { NO_TIMER, applyTimer, clockAt, entryLocked, fmtClock, type TimerState } from "./timer.ts";

const T0 = Date.parse("2027-01-05T19:00:00Z");
const min = (n: number) => n * 60_000;
const step = (t: TimerState, a: Parameters<typeof applyTimer>[1], at: number) => {
  const r = applyTimer(t, a, at);
  assert.ok(r.ok, `${a} should work`);
  return r.state;
};

test("not started: shows the full round", () => {
  assert.deepEqual(clockAt(NO_TIMER, 60, T0), { phase: "not_started", remainingMs: min(60), totalMs: min(60), untimed: false });
});

test("no time limit (Number of games rounds): the clock counts up and never reaches time's up", () => {
  const t = step(NO_TIMER, "start", T0);
  const c = clockAt(t, null, T0 + min(500));
  assert.equal(c.phase, "running");
  assert.equal(c.untimed, true);
  assert.equal(c.remainingMs, min(500)); // time played
});

test("running: counts down from the start time", () => {
  const t = step(NO_TIMER, "start", T0);
  const c = clockAt(t, 60, T0 + min(15));
  assert.equal(c.phase, "running");
  assert.equal(c.remainingMs, min(45));
});

test("pause stops the clock; resume carries on where it stopped", () => {
  let t = step(NO_TIMER, "start", T0);
  t = step(t, "pause", T0 + min(10));
  assert.equal(clockAt(t, 60, T0 + min(30)).remainingMs, min(50));
  assert.equal(clockAt(t, 60, T0 + min(30)).phase, "paused");
  t = step(t, "resume", T0 + min(30));
  assert.equal(clockAt(t, 60, T0 + min(40)).remainingMs, min(40));
});

test("+5 min adds time, even before the start", () => {
  let t = step(NO_TIMER, "add", T0);
  assert.equal(clockAt(t, 60, T0).remainingMs, min(65));
  t = step(step(t, "start", T0), "add", T0 + min(1));
  assert.equal(clockAt(t, 60, T0 + min(1)).remainingMs, min(69));
});

test("time up at zero, but entry stays open until the Admin calls time", () => {
  const t = step(NO_TIMER, "start", T0);
  const c = clockAt(t, 60, T0 + min(75));
  assert.equal(c.phase, "time_up");
  assert.equal(c.remainingMs, 0);
  assert.equal(entryLocked(t), false);
});

test("call time freezes the clock and locks entry; undo comes back paused", () => {
  let t = step(NO_TIMER, "start", T0);
  t = step(t, "call", T0 + min(50));
  assert.equal(entryLocked(t), true);
  assert.equal(clockAt(t, 60, T0 + min(90)).phase, "called");
  assert.equal(clockAt(t, 60, T0 + min(90)).remainingMs, min(10));
  t = step(t, "undo_call", T0 + min(52));
  assert.equal(entryLocked(t), false);
  assert.equal(clockAt(t, 60, T0 + min(55)).phase, "paused");
  t = step(t, "resume", T0 + min(55));
  assert.equal(clockAt(t, 60, T0 + min(56)).remainingMs, min(9));
});

test("blocked moves give a plain message", () => {
  assert.equal(applyTimer(NO_TIMER, "pause", T0).ok, false);
  assert.equal(applyTimer(NO_TIMER, "resume", T0).ok, false);
  assert.equal(applyTimer(NO_TIMER, "undo_call", T0).ok, false);
  const started = step(NO_TIMER, "start", T0);
  assert.equal(applyTimer(started, "start", T0).ok, false);
  const called = step(started, "call", T0);
  assert.equal(applyTimer(called, "add", T0).ok, false);
  assert.equal(applyTimer(called, "call", T0).ok, false);
});

test("clock format", () => {
  assert.equal(fmtClock(min(60)), "60:00");
  assert.equal(fmtClock(65_000), "1:05");
  assert.equal(fmtClock(400), "0:01");
  assert.equal(fmtClock(0), "0:00");
});
