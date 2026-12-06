import Link from "next/link";
import type { Organization } from "@/lib/db";
import { listAttendance, seasonsForMember, listRounds, openSessions } from "@/lib/db-league";
import { listGames, rulesFor } from "@/lib/db-games";
import { fmtDate, todayIn } from "@/lib/format";
import { gameCounter } from "@/lib/games";
import { L } from "@/lib/labels";
import { WINDS, type Seats, type Wind } from "@/lib/seating";
import { RoundClock } from "@/app/components/round-clock";
import { roundMinutes } from "@/lib/db-league";
import { loadLive } from "@/lib/live";
import { rankLabel } from "@/lib/standings";
import { entryLocked } from "@/lib/timer";
import { listMembers } from "@/lib/db";
import { playerCheckIn } from "./actions";
import { TableGames } from "./table-games";

/**
 * Phone, one card per open session.
 * view "table" (My Table tab): "I'm here" / "Running late", then the player's table, seats and clock.
 * view "score" (Score tab): the games at the player's table, with Confirm / Flag and East's buttons.
 */
export async function CurrentSessionCard({ org, memberId, isSub, view }: {
  org: Organization; memberId: string; isSub: boolean; view: "table" | "score";
}) {
  const seasons = await seasonsForMember(org.id, memberId);
  const leagueSessions = await openSessions(org.id, isSub ? undefined : seasons);
  if (!leagueSessions.length) return <div className="notice">{L.playerCheckin.noSession}</div>;
  const names = new Map((await listMembers(org.id)).map((m) => [m.id, `${m.first_name} ${m.last_name}`.trim()]));
  const base = `/l/${org.slug}`;
  const today = todayIn(org.timezone);

  return (
    <>
      {await Promise.all(leagueSessions.map(async (s) => {
        const [att, rounds] = await Promise.all([listAttendance(org.id, s.id), listRounds(org.id, s.id)]);
        const mine = att.find((a) => a.member_id === memberId);
        const posted = rounds.filter((r) => r.status === "published").at(-1);
        const table = posted?.layout.find((t) => WINDS.some((w) => t.seats[w] === memberId));
        const myWind = table && WINDS.find((w) => table.seats[w] === memberId);
        const seated = mine?.status === "here" && table && myWind;
        const title = (
          <div>
            <div className="org-sub">{s.date === today ? L.playerCheckin.today : L.playerCheckin.nextSession} · {fmtDate(s.date)}</div>
            <h2>{s.league.name} · {L.league.sessionName(s.number)}</h2>
          </div>
        );

        if (view === "score") {
          return (
            <div key={s.id} className="card stack">
              {title}
              {seated ? <>
                <div className="org-sub" style={{ color: "var(--c-muted)" }}>{L.player.scoreHeading(table.table, posted!.number)}</div>
                {entryLocked(posted!.timer) && <div className="notice">{L.timer.locked}</div>}
                <TableGames orgSlug={org.slug} orgId={org.id} memberId={memberId} round={posted!} table={table.table} season={s.season} names={names} locked={entryLocked(posted!.timer)} />
              </> : <>
                <p className="muted" style={{ margin: 0 }}>{L.player.scoreWaiting}</p>
                <Link className="btn secondary" href={base}>{L.player.goToTable}</Link>
              </>}
            </div>
          );
        }

        const live = posted ? await loadLive(org.id, s.id) : null;
        // My standing this session (a sub sees the player they're sitting in for).
        const creditedTo = table && myWind ? (posted!.credited[`${table.table}${myWind}`] ?? memberId) : memberId;
        const myRow = live?.leagueSessionStandings.find((r) => r.member === creditedTo);
        // Game progress for the "Enter Game N score" button.
        let counter: { current: number | null; total: number } | null = null;
        if (seated) {
          try {
            counter = gameCounter((await listGames(org.id, [posted!.id])).filter((g) => g.table === table.table), table.table, rulesFor(s.season));
          } catch { counter = null; /* scores aren't set up yet */ }
        }
        const iAmEast = seated && table.seats.E === memberId;
        const locked = posted ? entryLocked(posted.timer) : false;

        return (
          <div key={s.id} className="card stack">
            {title}
            {mine?.status === "here" ? (
              <div className="notice" role="status" style={{ fontSize: 18 }}>✓ {L.playerCheckin.youreHere}</div>
            ) : (
              <form action={playerCheckIn} className="stack">
                <input type="hidden" name="org" value={org.slug} />
                <input type="hidden" name="session" value={s.id} />
                {mine?.status === "late" && <div className="notice">{L.playerCheckin.youreLate}. {L.playerCheckin.changed}</div>}
                <button className="btn big" name="status" value="here">{L.playerCheckin.imHere}</button>
                {mine?.status !== "late" && <button className="btn secondary big" name="status" value="late">{L.playerCheckin.late}</button>}
              </form>
            )}
            {mine?.status === "here" && (seated ? (
              <div className="stack" style={{ gap: 12 }}>
                <RoundClock size="phone" timer={posted!.timer} minutes={roundMinutes(s.season)} serverNow={live?.serverNow ?? Date.now()} />
                <div className="row" style={{ alignItems: "flex-end", justifyContent: "space-between" }}>
                  <div>
                    <div className="org-sub" style={{ color: "var(--c-muted)" }}>{L.seating.round(posted!.number)} · {L.playerCheckin.yourTable}</div>
                    <div className="table-big">{L.seating.table(table.table)}</div>
                  </div>
                  <div className="seat-badge"><span>{L.player.yourSeat}</span>{L.seating.winds[myWind]}</div>
                </div>
                <SeatMap seats={table.seats} me={memberId} names={names} table={table.table} />
                {myRow && myRow.games > 0 && <div className="pill" style={{ alignSelf: "flex-start", fontSize: 15 }}>{L.standings.you(rankLabel(myRow), myRow.points)}</div>}
                {counter && (
                  <div className="stack" style={{ gap: 6 }}>
                    <strong>{counter.current ? L.games.counter(counter.current, counter.total) : L.games.allPlayed(counter.total)}</strong>
                    <div className="game-bar">
                      {Array.from({ length: counter.total }, (_, i) => (
                        <span key={i} className={counter.current === null || i + 1 < counter.current ? "done" : i + 1 === counter.current ? "now" : ""} />
                      ))}
                    </div>
                  </div>
                )}
                {locked && <div className="notice">{L.timer.locked}</div>}
                {iAmEast && counter?.current && !locked
                  ? <Link className="btn big" href={`${base}/score/${posted!.id}/${table.table}`}>{L.score.enter(counter.current)}</Link>
                  : <Link className="btn secondary big" href={`${base}/score`}>{L.player.seeScores}</Link>}
              </div>
            ) : <p className="muted" style={{ margin: 0 }}>{L.playerCheckin.waitTables}</p>)}
          </div>
        );
      }))}
    </>
  );
}

/** Compass view of the table: North on top, East on the right, me highlighted. */
function SeatMap({ seats, me, names, table }: { seats: Seats; me: string; names: Map<string, string>; table: number }) {
  const seat = (w: Wind) => {
    const id = seats[w];
    if (!id) return <div className={`seat seat-${w}`} />;
    const isMe = id === me;
    const [first, last] = (names.get(id) ?? "?").split(" ");
    return (
      <div className={`seat seat-${w} ${isMe ? "me" : ""}`}>
        <span className="wind">{w}</span>
        <span className="who">{first}{last ? ` ${last[0]}.` : ""}</span>
        {isMe && <span className="you-tag">{L.standings.youTag}</span>}
      </div>
    );
  };
  return (
    <div className="seat-map" aria-label={L.seating.table(table)}>
      {seat("N")}{seat("W")}<div className="seat-mid">{table}</div>{seat("E")}{seat("S")}
    </div>
  );
}
