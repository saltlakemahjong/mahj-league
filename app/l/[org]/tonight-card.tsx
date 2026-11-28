import type { Organization } from "@/lib/db";
import { leaguesForMember, listAttendance, listRounds, openSessions } from "@/lib/db-league";
import { fmtDate } from "@/lib/format";
import { L } from "@/lib/labels";
import { WINDS } from "@/lib/seating";
import { RoundClock } from "@/app/components/round-clock";
import { roundMinutes } from "@/lib/db-league";
import { loadLive } from "@/lib/live";
import { rankLabel } from "@/lib/standings";
import { entryLocked } from "@/lib/timer";
import { listMembers } from "@/lib/db";
import { playerCheckIn } from "./actions";
import { TableGames } from "./table-games";

/** Phone: "I'm here" / "Running late", then the player's table once posted. */
export async function TonightCard({ org, memberId, isSub }: { org: Organization; memberId: string; isSub: boolean }) {
  const leagues = await leaguesForMember(org.id, memberId);
  const sessions = await openSessions(org.id, isSub ? undefined : leagues);
  if (!sessions.length) return <div className="notice">{L.playerCheckin.noSession}</div>;
  const names = new Map((await listMembers(org.id)).map((m) => [m.id, `${m.first_name} ${m.last_name}`.trim()]));

  return (
    <>
      {await Promise.all(sessions.map(async (s) => {
        const [att, rounds] = await Promise.all([listAttendance(org.id, s.id), listRounds(org.id, s.id)]);
        const mine = att.find((a) => a.member_id === memberId);
        const posted = rounds.filter((r) => r.status === "published").at(-1);
        const table = posted?.layout.find((t) => WINDS.some((w) => t.seats[w] === memberId));
        const myWind = table && WINDS.find((w) => table.seats[w] === memberId);
        const live = posted ? await loadLive(org.id, s.id) : null;
        // My standing tonight (a sub sees the player they're sitting in for).
        const creditedTo = table && myWind ? (posted!.credited[`${table.table}${myWind}`] ?? memberId) : memberId;
        const myRow = live?.tonight.find((r) => r.member === creditedTo);
        return (
          <div key={s.id} className="card stack">
            <div>
              <div className="org-sub">{L.playerCheckin.tonight} · {fmtDate(s.date)}</div>
              <h2>{s.league.name} · {L.league.sessionName(s.number)}</h2>
            </div>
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
            {mine?.status === "here" && (table && myWind ? (
              <div className="stack" style={{ gap: 6 }}>
                <div className="org-sub" style={{ color: "var(--c-muted)" }}>{L.seating.round(posted!.number)} · {L.playerCheckin.yourTable}</div>
                <div style={{ fontFamily: "var(--f-heading)", fontSize: 34, fontWeight: 700 }}>
                  {L.seating.table(table.table)} · {L.seating.winds[myWind]}
                </div>
                <div className="sub">{L.playerCheckin.seatedWith}: {WINDS.filter((w) => w !== myWind && table.seats[w]).map((w) => `${names.get(table.seats[w]!)} (${L.seating.winds[w]})`).join(", ")}</div>
                <RoundClock size="phone" timer={posted!.timer} minutes={roundMinutes(s.league)} serverNow={live?.serverNow ?? Date.now()} />
                {myRow && myRow.games > 0 && <div className="pill" style={{ alignSelf: "flex-start", fontSize: 15 }}>{L.standings.you(rankLabel(myRow), myRow.points)}</div>}
                {entryLocked(posted!.timer) && <div className="notice">{L.timer.locked}</div>}
                <TableGames orgSlug={org.slug} orgId={org.id} memberId={memberId} round={posted!} table={table.table} league={s.league} names={names} locked={entryLocked(posted!.timer)} />
              </div>
            ) : <p className="muted" style={{ margin: 0 }}>{L.playerCheckin.waitTables}</p>)}
          </div>
        );
      }))}
    </>
  );
}
