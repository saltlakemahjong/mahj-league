"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import type { OpenLeagueSession } from "@/lib/admin-shell";
import { fmtDate, leagueSessionLine } from "@/lib/format";
import { L } from "@/lib/labels";
import { clockAt, fmtClock } from "@/lib/timer";
import { ICONS, usePickedLeagueSession } from "./nav";

const T = L.admin.thisSession;

/**
 * The slate band under the header while a session is open: season, Session X of Y, date,
 * round status and the live timer. `serverNow` keeps the timer right even if this
 * laptop's clock is off (same approach as RoundClock).
 */
export function SessionBand({ leagueSessions: leagueSessions, serverNow }: { leagueSessions: OpenLeagueSession[]; serverNow: number }) {
  const leagueSession = usePickedLeagueSession(leagueSessions);
  const offset = useMemo(() => serverNow - Date.now(), [serverNow]);
  const [now, setNow] = useState(serverNow);
  useEffect(() => {
    const tick = () => setNow(Date.now() + offset);
    tick();
    const id = setInterval(tick, 500);
    return () => clearInterval(id);
  }, [offset]);
  if (!leagueSession) return null;

  const r = leagueSession.round;
  const clock = r ? clockAt(r.timer, leagueSession.minutes, now) : null;
  const ticking = clock && (clock.phase === "running" || clock.phase === "paused" || clock.phase === "time_up");
  const s = `/admin/sessions/${leagueSession.id}`;
  const others = leagueSessions.filter((n) => n.id !== leagueSession.id);

  return (
    <div className="session-band no-print" role="region" aria-label={T.menu}>
      <span className="nb-title">
        <span className="nb-season">{leagueSession.season}</span>
        <span className="nb-league">{leagueSession.league}</span>
      </span>
      <span className="nb-when">
        {leagueSessionLine(T.leagueSessionOf(leagueSession.number, leagueSession.leagueSessionsTotal), fmtDate(leagueSession.date), leagueSession.startTime, leagueSession.location)}
      </span>
      <span className="nb-round">
        <span className={`nb-dot${clock?.phase === "running" ? " live" : ""}`} aria-hidden />
        {r ? `${T.roundOf(r.number, leagueSession.roundsTotal)} ${T.phase[clock!.phase]}` : T.noRound}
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
        {leagueSession.disputes > 0 && <Link className="band-alert r" href={`${s}/scores`}>{T.disputes(leagueSession.disputes)}</Link>}
        {leagueSession.subRequests > 0 && <Link className="band-alert" href={`/admin/subs?session=${leagueSession.id}`}>{T.subRequestsCount(leagueSession.subRequests)}</Link>}
      </span>
    </div>
  );
}

/** "Open TV display" in the top bar, for the session being looked at. */
export function TvButton({ leagueSessions: leagueSessions }: { leagueSessions: OpenLeagueSession[] }) {
  const leagueSession = usePickedLeagueSession(leagueSessions);
  if (!leagueSession) return null;
  return (
    <Link className="btn dark" href={`/admin/tv/${leagueSession.id}`} target="_blank">
      {ICONS.tv}{T.openTv}
    </Link>
  );
}
