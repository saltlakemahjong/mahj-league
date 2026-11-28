import Link from "next/link";
import { notFound } from "next/navigation";
import { getSeason, listRegistrations, listSessions } from "@/lib/db-league";
import { fmtDate, todayIn } from "@/lib/format";
import { L } from "@/lib/labels";
import { settingsOf } from "@/lib/season-plan";
import { getAdmin } from "@/lib/session";
import { openCheckInAction, openSessionAction, saveSeasonAction } from "../../../league-actions";
import { SeasonFields } from "../../leagues/season-fields";

const S = L.season;

export default async function SeasonPage({ params, searchParams }: {
  params: Promise<{ id: string }>; searchParams: Promise<{ saved?: string; kept?: string; error?: string }>;
}) {
  const { org } = (await getAdmin())!;
  const season = await getSeason(org.id, (await params).id);
  if (!season) notFound();
  const [nights, regs] = await Promise.all([listSessions(org.id, season.id), listRegistrations(org.id, season.id)]);
  const sp = await searchParams;
  const kept = (sp.kept ?? "").split(",").filter(Boolean).map(Number);

  return (
    <>
      <div>
        <Link href={`/admin/leagues/${season.league.id}`} className="sub">← {season.league.name}</Link>
        <h1>{season.name}</h1>
        <p className="muted" style={{ margin: "4px 0 0" }}>
          {S.summary(season.nights_count, S.frequencies[season.frequency], season.rounds_per_session)} · {regs.length} {L.league.players}
        </p>
      </div>
      {sp.saved && <div className="notice" role="status">{S.saved}</div>}
      {kept.length > 0 && <div className="notice" role="status">{S.kept(kept)}</div>}
      {sp.error === "start_date" && <div className="error" role="alert">{S.startDateError}</div>}

      <div className="card stack">
        <h2>{L.league.sessions}</h2>
        {nights.length === 0 && <p className="muted" style={{ margin: 0 }}>{L.league.noSessions}</p>}
        {nights.map((s) => (
          <div key={s.id} className="row" style={{ alignItems: "center", opacity: s.status === "closed" ? 0.75 : 1 }}>
            <div style={{ flex: 1 }}>
              <div className="name">{L.league.sessionName(s.number)}</div>
              <div className="sub">{fmtDate(s.date)} · {L.league.status[s.status]}</div>
            </div>
            {s.status === "scheduled" ? (
              <form action={openCheckInAction}>
                <input type="hidden" name="session" value={s.id} />
                <button className="btn secondary small">{L.league.openCheckIn}</button>
              </form>
            ) : (
              <>
                <Link className="btn secondary small" href={`/admin/sessions/${s.id}/check-in`}>{L.league.checkIn}</Link>
                <Link className="btn small" href={`/admin/sessions/${s.id}/seating`}>{L.league.seating}</Link>
                <Link className="btn small" href={`/admin/sessions/${s.id}/live`}>{L.live.nav}</Link>
                <Link className="btn secondary small" href={`/admin/sessions/${s.id}/scores`}>{L.corrections.nav}</Link>
              </>
            )}
          </div>
        ))}
        <form action={openSessionAction} className="row" style={{ borderTop: "1px solid var(--c-line)", paddingTop: 16, alignItems: "end" }}>
          <input type="hidden" name="season" value={season.id} />
          <label>{L.league.date}<input type="date" name="date" defaultValue={todayIn(org.timezone)} /></label>
          <button className="btn secondary">{L.league.openSession}</button>
          <span className="sub">{L.league.openSessionHelp}</span>
        </form>
      </div>

      <form action={saveSeasonAction} className="card stack" style={{ maxWidth: 720 }}>
        <input type="hidden" name="id" value={season.id} />
        <h2>{S.settings}</h2>
        <label>{S.name}<input name="name" defaultValue={season.name} required /></label>
        <SeasonFields s={settingsOf(season)} />
        <p className="muted" style={{ margin: 0, fontSize: 14 }}>{S.datesHelp}</p>
        <div><button className="btn">{S.save}</button></div>
      </form>
    </>
  );
}
