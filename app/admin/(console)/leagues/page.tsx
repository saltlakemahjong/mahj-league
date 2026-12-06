import Link from "next/link";
import { countLeaguesAndSeasons, listAllSeasons, listLeagues, openSessions } from "@/lib/db-league";
import { canAdd } from "@/lib/plan";
import { fmtDate } from "@/lib/format";
import { L } from "@/lib/labels";
import { requirePage } from "@/lib/auth";
import { can } from "@/lib/permissions";
import { createLeagueAction } from "../../league-actions";

export default async function LeaguesPage({ searchParams }: { searchParams: Promise<{ error?: string; removed?: string }> }) {
  const { org, access, role } = await requirePage("viewLeagues");
  const canEdit = can(role, "editLeagues"); // Team members see leagues read-only
  const canAddLeague = canAdd(access.plan, "leagues", (await countLeaguesAndSeasons(org.id)).leagues);
  const sp = await searchParams;
  const leagues = await listLeagues(org.id);
  // Latest season of each league (newest start date first).
  const seasons = await listAllSeasons(org.id);
  const latest = (id: string) => seasons.find((x) => x.event_id === id);
  const open = await openSessions(org.id);

  return (
    <>
      <h1>{L.league.title}</h1>
      {sp.error === "name" && <div className="error" role="alert">Give the league a name.</div>}
      {sp.error === "limit" && <div className="error" role="alert">{L.plan.limitLeague}</div>}
      {sp.removed && <div className="notice" role="status">{L.league.remove.done(sp.removed)}</div>}

      {open.length > 0 && (
        <div className="stack">
          {open.map((s) => (
            <div key={s.id} className="card row" style={{ alignItems: "center" }}>
              <div style={{ flex: 1 }}>
                <div className="name">{s.league.name} · {s.season.name} · {L.league.sessionName(s.number)}</div>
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
            {leagues.map((l) => (
              <tr key={l.id}>
                <td><Link className="name" href={`/admin/leagues/${l.id}`}>{l.name}</Link></td>
                <td className="sub">{latest(l.id) ? <Link href={`/admin/seasons/${latest(l.id)!.id}`}>{latest(l.id)!.name}</Link> : L.league.noSeasons}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}

      {!canEdit ? null : !canAddLeague ? <div className="notice" style={{ maxWidth: 560 }}>{L.plan.limitLeague}</div> : (
      <form action={createLeagueAction} className="card stack" style={{ maxWidth: 560 }}>
        <h2>{L.league.create}</h2>
        <label>{L.league.name}<input name="name" required placeholder={L.league.namePlaceholder} /></label>
        <p className="muted" style={{ margin: 0, fontSize: 14 }}>{L.league.createHelp}</p>
        <div><button className="btn">{L.league.create}</button></div>
      </form>
      )}
    </>
  );
}
