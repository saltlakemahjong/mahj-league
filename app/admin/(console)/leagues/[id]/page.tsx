import Link from "next/link";
import { notFound } from "next/navigation";
import { getLeague, listRegistrations, listSessions } from "@/lib/db-league";
import { fmtDate, todayIn } from "@/lib/format";
import { L } from "@/lib/labels";
import { getAdmin } from "@/lib/session";
import { leagueHasGames } from "@/lib/db-games";
import { openSessionAction, removeLeagueAction, saveLeagueAction } from "../../../league-actions";
import { SeatingFields } from "../seating-fields";

export default async function LeaguePage({ params, searchParams }: {
  params: Promise<{ id: string }>; searchParams: Promise<{ saved?: string; error?: string }>;
}) {
  const { org } = (await getAdmin())!;
  const league = await getLeague(org.id, (await params).id);
  if (!league) notFound();
  const [sessions, regs] = await Promise.all([listSessions(org.id, league.id), listRegistrations(org.id, league.id)]);
  const sp = await searchParams;
  const hasScores = await leagueHasGames(org.id, league.id);
  const R = L.league.remove;

  return (
    <>
      <div>
        <Link href="/admin/leagues" className="sub">← {L.league.title}</Link>
        <h1>{league.name}</h1>
        <p className="muted" style={{ margin: "4px 0 0" }}>{regs.length} {L.league.players}</p>
      </div>
      {sp.saved && <div className="notice" role="status">Settings saved.</div>}

      <div className="grid2">
        <div className="card stack">
          <h2>{L.league.sessions}</h2>
          {sessions.length === 0 && <p className="muted" style={{ margin: 0 }}>{L.league.noSessions}</p>}
          {[...sessions].reverse().map((s) => (
            <div key={s.id} className="row" style={{ alignItems: "center" }}>
              <div style={{ flex: 1 }}>
                <div className="name">{L.league.sessionName(s.number)}</div>
                <div className="sub">{fmtDate(s.date)} · {L.league.status[s.status]}</div>
              </div>
              <Link className="btn secondary small" href={`/admin/sessions/${s.id}/check-in`}>{L.league.checkIn}</Link>
              <Link className="btn small" href={`/admin/sessions/${s.id}/seating`}>{L.league.seating}</Link>
              <Link className="btn small" href={`/admin/sessions/${s.id}/live`}>{L.live.nav}</Link>
              <Link className="btn secondary small" href={`/admin/sessions/${s.id}/scores`}>{L.corrections.nav}</Link>
            </div>
          ))}
          <form action={openSessionAction} className="row" style={{ borderTop: "1px solid var(--c-line)", paddingTop: 16 }}>
            <input type="hidden" name="league" value={league.id} />
            <label>{L.league.date}<input type="date" name="date" defaultValue={todayIn(org.timezone)} /></label>
            <button className="btn">{L.league.openSession}</button>
          </form>
        </div>

        <form action={saveLeagueAction} className="card stack">
          <input type="hidden" name="id" value={league.id} />
          <h2>{L.league.seating}</h2>
          <SeatingFields method={league.seating_method} avoidRepeats={league.avoid_repeats} />
          <div><button className="btn secondary">{L.league.save}</button></div>
        </form>
      </div>

      <form action={removeLeagueAction} className="card stack" style={{ maxWidth: 560, borderColor: "var(--c-alert)" }}>
        <input type="hidden" name="id" value={league.id} />
        <input type="hidden" name="kind" value={hasScores ? "archive" : "delete"} />
        <h2>{hasScores ? R.archiveTitle : R.deleteTitle}</h2>
        <p className="muted" style={{ margin: 0, fontSize: 14 }}>{hasScores ? R.archiveHelp : R.deleteHelp}</p>
        {sp.error === "confirm" && <div className="error" role="alert">{R.tickFirst}</div>}
        {sp.error === "scores" && <div className="error" role="alert">{R.hasScores}</div>}
        <label style={{ flexDirection: "row", alignItems: "center", fontWeight: 700 }}><input type="checkbox" name="confirm" value="yes" /> {R.confirm}</label>
        <div><button className="btn danger">{hasScores ? R.archive : R.delete}</button></div>
      </form>
    </>
  );
}
