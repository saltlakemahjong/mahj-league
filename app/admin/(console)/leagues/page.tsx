import Link from "next/link";
import { listLeagues, listRegistrations, openSessions } from "@/lib/db-league";
import { fmtDate } from "@/lib/format";
import { L } from "@/lib/labels";
import { getAdmin } from "@/lib/session";
import { createLeagueAction } from "../../league-actions";
import { SeatingFields } from "./seating-fields";

export default async function LeaguesPage({ searchParams }: { searchParams: Promise<{ error?: string; removed?: string }> }) {
  const { org } = (await getAdmin())!;
  const sp = await searchParams;
  const leagues = await listLeagues(org.id);
  const counts = await Promise.all(leagues.map((l) => listRegistrations(org.id, l.id).then((r) => r.length)));
  const open = await openSessions(org.id);

  return (
    <>
      <h1>{L.league.title}</h1>
      {sp.error === "name" && <div className="error" role="alert">Give the league a name.</div>}
      {sp.removed && <div className="notice" role="status">{L.league.remove.done(sp.removed)}</div>}

      {open.length > 0 && (
        <div className="stack">
          {open.map((s) => (
            <div key={s.id} className="card row" style={{ alignItems: "center" }}>
              <div style={{ flex: 1 }}>
                <div className="name">{s.league.name} · {L.league.sessionName(s.number)}</div>
                <div className="sub">{fmtDate(s.date)} · {L.league.status[s.status]}</div>
              </div>
              <Link className="btn secondary" href={`/admin/sessions/${s.id}/check-in`}>{L.league.checkIn}</Link>
              <Link className="btn" href={`/admin/sessions/${s.id}/seating`}>{L.league.seating}</Link>
            </div>
          ))}
        </div>
      )}

      {leagues.length === 0 ? <div className="notice">{L.league.none}</div> : (
        <table className="list">
          <tbody>
            {leagues.map((l, i) => (
              <tr key={l.id}>
                <td><Link className="name" href={`/admin/leagues/${l.id}`}>{l.name}</Link></td>
                <td className="sub">{counts[i]} {L.league.players}</td>
                <td className="sub">{L.league.seatingMethod}: {l.seating_method === "ranked" ? L.league.ranked : L.league.rotation}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}

      <form action={createLeagueAction} className="card stack" style={{ maxWidth: 560 }}>
        <h2>{L.league.create}</h2>
        <label>{L.league.name}<input name="name" required placeholder="Tuesday Night League" /></label>
        <SeatingFields method="rotation" avoidRepeats />
        <p className="muted" style={{ margin: 0, fontSize: 14 }}>{L.league.createHelp}</p>
        <div><button className="btn">{L.league.create}</button></div>
      </form>
    </>
  );
}
