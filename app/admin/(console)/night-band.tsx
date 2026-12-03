"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import type { OpenNight } from "@/lib/admin-shell";
import { fmtDate, nightLine } from "@/lib/format";
import { L } from "@/lib/labels";
import { clockAt, fmtClock } from "@/lib/timer";
import { ICONS, usePickedNight } from "./nav";

const T = L.admin.tonight;

/**
 * The slate band under the header while a night is open: season, Night X of Y, date,
 * round status and the live timer. `serverNow` keeps the timer right even if this
 * laptop's clock is off (same approach as RoundClock).
 */
export function NightBand({ nights, serverNow }: { nights: OpenNight[]; serverNow: number }) {
  const night = usePickedNight(nights);
  const offset = useMemo(() => serverNow - Date.now(), [serverNow]);
  const [now, setNow] = useState(serverNow);
  useEffect(() => {
    const tick = () => setNow(Date.now() + offset);
    tick();
    const id = setInterval(tick, 500);
    return () => clearInterval(id);
  }, [offset]);
  if (!night) return null;

  const r = night.round;
  const clock = r ? clockAt(r.timer, night.minutes, now) : null;
  const ticking = clock && (clock.phase === "running" || clock.phase === "paused" || clock.phase === "time_up");
  const s = `/admin/sessions/${night.id}`;
  const others = nights.filter((n) => n.id !== night.id);

  return (
    <div className="night-band no-print" role="region" aria-label={T.menu}>
      <span className="nb-title">
        <span className="nb-season">{night.season}</span>
        <span className="nb-league">{night.league}</span>
      </span>
      <span className="nb-when">
        {nightLine(T.nightOf(night.number, night.nightsTotal), fmtDate(night.date), night.startTime, night.location)}
      </span>
      <span className="nb-round">
        <span className={`nb-dot${clock?.phase === "running" ? " live" : ""}`} aria-hidden />
        {r ? `${T.roundOf(r.number, night.roundsTotal)} ${T.phase[clock!.phase]}` : T.noRound}
        {ticking && <> · <span className="num" role="timer">{fmtClock(clock!.remainingMs)}</span></>}
      </span>
      {others.length > 0 && (
        <span className="nb-other">
          {T.alsoOpen}{" "}
          {others.map((n, i) => (
            <span key={n.id}>{i > 0 && ", "}<Link href={`/admin/sessions/${n.id}/live`} style={{ color: "inherit" }}>{n.league} · {L.league.sessionName(n.number)}</Link></span>
          ))}
        </span>
      )}
      <span className="nb-alerts">
        {night.disputes > 0 && <Link className="band-alert r" href={`${s}/scores`}>{T.disputes(night.disputes)}</Link>}
        {night.subRequests > 0 && <Link className="band-alert" href={`/admin/subs?night=${night.id}`}>{T.subRequestsCount(night.subRequests)}</Link>}
      </span>
    </div>
  );
}

/** "Open TV display" in the top bar, for the night being looked at. */
export function TvButton({ nights }: { nights: OpenNight[] }) {
  const night = usePickedNight(nights);
  if (!night) return null;
  return (
    <Link className="btn dark" href={`/admin/tv/${night.id}`} target="_blank">
      {ICONS.tv}{T.openTv}
    </Link>
  );
}
