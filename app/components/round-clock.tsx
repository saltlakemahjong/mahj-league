"use client";

import { useEffect, useMemo, useState } from "react";
import { L } from "@/lib/labels";
import { clockAt, fmtClock, type TimerState } from "@/lib/timer";

/**
 * Counts down from the server's timestamps. `serverNow` is the server clock when the
 * page was made, so a phone whose own clock is wrong still shows the right time.
 */
export function RoundClock({ timer, minutes, serverNow, label, size = "admin" }: {
  timer: TimerState; minutes: number | null; serverNow: number; label?: string; size?: "phone" | "admin" | "tv";
}) {
  const offset = useMemo(() => serverNow - Date.now(), [serverNow]);
  const [now, setNow] = useState(serverNow);
  useEffect(() => {
    const tick = () => setNow(Date.now() + offset);
    tick();
    const id = setInterval(tick, 250);
    return () => clearInterval(id);
  }, [offset]);

  const c = clockAt(timer, minutes, now);
  const low = c.phase === "running" && c.remainingMs <= 5 * 60_000;
  const stopped = c.phase === "paused" || c.phase === "called" || c.phase === "time_up";
  return (
    <div className={`clock clock-${size}${low || c.phase === "time_up" || c.phase === "called" ? " low" : ""}`} role="timer" aria-live="off">
      {label && <div className="clock-label">{label}</div>}
      <div className="clock-time" style={{ opacity: c.phase === "paused" ? 0.55 : 1 }}>{fmtClock(c.remainingMs)}</div>
      <div className={`clock-phase${stopped ? " stopped" : ""}`}>{L.timer.phase[c.phase]}{c.untimed && c.phase !== "not_started" ? ` · ${L.timer.timePlayed}` : ""}</div>
    </div>
  );
}
