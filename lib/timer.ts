// Round timer. Pure functions, no database (tested in lib/timer.test.ts).
// The server stores timestamps; every screen works out the time left from them,
// so phones, the Admin laptop and the TV always agree with the server clock.
//
// Rules (from CLAUDE.md):
// - Each round runs for the league's round length (default 60 minutes).
// - Admin can pause, resume and add 5 minutes.
// - "Call time" locks score entry for the round (the game in progress scores 0 because
//   it can't be entered). Calling time on the last round closes the session and opens
//   the next one. Both can be undone.

export type TimerState = {
  started_at: string | null;
  paused_at: string | null;
  paused_seconds: number;
  extra_minutes: number;
  time_called_at: string | null;
};

export const NO_TIMER: TimerState = { started_at: null, paused_at: null, paused_seconds: 0, extra_minutes: 0, time_called_at: null };
export const EXTRA_STEP_MINUTES = 5;

export type Phase = "not_started" | "running" | "paused" | "time_up" | "called";
/** remainingMs counts down; on a round with no time limit (minutes = null) it counts UP (time played)
 *  and the round never reaches "time up". */
export type Clock = { phase: Phase; remainingMs: number; totalMs: number; untimed: boolean };

const ms = (iso: string) => new Date(iso).getTime();

/** Where the clock is at `now` (ms since epoch). minutes = null: "Number of games" rounds, no time limit. */
export function clockAt(t: TimerState, minutes: number | null, now: number): Clock {
  const untimed = minutes === null;
  const totalMs = ((minutes ?? 0) + t.extra_minutes) * 60_000;
  if (!t.started_at) return { phase: "not_started", remainingMs: untimed ? 0 : totalMs, totalMs, untimed };
  // The clock stops at the earliest of: paused, time called, now.
  const stop = Math.min(now, t.paused_at ? ms(t.paused_at) : Infinity, t.time_called_at ? ms(t.time_called_at) : Infinity);
  const elapsed = Math.max(0, stop - ms(t.started_at) - t.paused_seconds * 1000);
  const remainingMs = untimed ? elapsed : Math.max(0, totalMs - elapsed);
  const phase: Phase = t.time_called_at ? "called" : t.paused_at ? "paused" : !untimed && remainingMs === 0 ? "time_up" : "running";
  return { phase, remainingMs, totalMs, untimed };
}

/** 61:05 style. Rounds up so the clock shows 0:00 only when time is really up. */
export function fmtClock(remainingMs: number): string {
  const s = Math.ceil(remainingMs / 1000);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

export type TimerAction = "start" | "pause" | "resume" | "add" | "call" | "undo_call";
export type TimerResult = { ok: true; state: TimerState } | { ok: false; error: string };

export function applyTimer(t: TimerState, action: TimerAction, now: number): TimerResult {
  const iso = new Date(now).toISOString();
  const called = !!t.time_called_at;
  switch (action) {
    case "start":
      if (t.started_at) return { ok: false, error: "This round's timer has already started." };
      return { ok: true, state: { ...t, started_at: iso } };
    case "pause":
      if (!t.started_at || t.paused_at || called) return { ok: false, error: "The timer isn't running." };
      return { ok: true, state: { ...t, paused_at: iso } };
    case "resume": {
      if (!t.paused_at || called) return { ok: false, error: "The timer isn't paused." };
      const pausedFor = Math.round((now - ms(t.paused_at)) / 1000);
      return { ok: true, state: { ...t, paused_at: null, paused_seconds: t.paused_seconds + Math.max(0, pausedFor) } };
    }
    case "add":
      if (called) return { ok: false, error: "Time has been called. Undo it first." };
      return { ok: true, state: { ...t, extra_minutes: t.extra_minutes + EXTRA_STEP_MINUTES } };
    case "call":
      if (called) return { ok: false, error: "Time has already been called." };
      // Freeze the clock too, so "Undo" comes back paused where it stopped.
      return { ok: true, state: { ...t, time_called_at: iso, paused_at: t.started_at ? (t.paused_at ?? iso) : null } };
    case "undo_call":
      if (!called) return { ok: false, error: "Time hasn't been called." };
      return { ok: true, state: { ...t, time_called_at: null } };
  }
}

/** Score entry is locked once time is called. */
export const entryLocked = (t: TimerState) => !!t.time_called_at;
