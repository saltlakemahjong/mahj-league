import type { SessionFull } from "@/lib/db-league";
import { fmtDate } from "@/lib/format";
import { L } from "@/lib/labels";

/** Under a session page's short title. While the session is open the session band already says
 *  which session this is, so this shows nothing. For a planned or closed session it names it. */
export function SessionContext({ leagueSession: leagueSession }: { leagueSession: SessionFull }) {
  if (leagueSession.status === "check_in" || leagueSession.status === "live") return null;
  return (
    <p className="muted" style={{ margin: "4px 0 0" }}>
      {leagueSession.league.name} · {leagueSession.season.name} · {L.league.sessionName(leagueSession.number)} · {fmtDate(leagueSession.date)} · {L.league.status[leagueSession.status]}
    </p>
  );
}
