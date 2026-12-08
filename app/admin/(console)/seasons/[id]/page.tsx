import Link from "next/link";
import { notFound } from "next/navigation";
import { listMembers } from "@/lib/db";
import { getSeason, listRegistrations, sessionsWithUse } from "@/lib/db-league";
import { fmtDate, fmtTime, todayIn } from "@/lib/format";
import { L } from "@/lib/labels";
import { LOCATION_MAX, leagueSessionPlace, notHappened, seasonStarted, settingsOf, timeInput } from "@/lib/season-plan";
import { requirePage } from "@/lib/auth";
import { can } from "@/lib/permissions";
import {
  changeSessionDateAction, openCheckInAction, openSessionAction, saveLeagueSessionPlaceAction, saveSeasonAction, skipSessionDateAction,
} from "../../../league-actions";
import { SeasonFields } from "../../leagues/season-fields";

const S = L.season;

export default async function SeasonPage({ params, searchParams }: {
  params: Promise<{ id: string }>; searchParams: Promise<{
    saved?: string; kept?: string; error?: string; session?: string; session_saved?: string;
    /** Older links used ?night= and ?night_saved=; still read. */ night?: string; night_saved?: string;
    date_saved?: string; old?: string; subs?: string; skipped?: string; date_error?: string;
  }>;
}) {
  const { org, role } = await requirePage("viewLeagues");
  const canEdit = can(role, "editLeagues"); // Team members see dates read-only and can open check-in
  const season = await getSeason(org.id, (await params).id);
  if (!season) notFound();
  const sp = await searchParams;
  const [leagueSessions, regs, members] = await Promise.all([
    sessionsWithUse(org.id, season.id), listRegistrations(org.id, season.id), listMembers(org.id),
  ]);
  const started = seasonStarted(leagueSessions);
  const memberName = new Map(members.map((m) => [m.id, `${m.first_name} ${m.last_name}`.trim()]));
  const subNames = (sp.subs ?? "").split(",").filter(Boolean).map((id) => memberName.get(id)).filter(Boolean).join(", ");
  const dateMoved = leagueSessions.find((n) => n.id === sp.date_saved);
  const kept = (sp.kept ?? "").split(",").filter(Boolean).map(Number);
  const savedLeagueSession = leagueSessions.find((n) => n.id === (sp.session_saved ?? sp.night_saved));
  const seasonPlace = [fmtTime(season.start_time), season.location].filter(Boolean).join(" · ");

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
      {sp.error === "start_time" && <div className="error" role="alert">{S.startTimeError}</div>}
      {sp.error === "migration" && <div className="error" role="alert">{S.needMigration}</div>}
      {savedLeagueSession && <div className="notice" role="status">{S.leagueSessionSaved(savedLeagueSession.number)}</div>}
      {dateMoved && <div className="notice" role="status">{S.dateSaved(dateMoved.number, fmtDate(dateMoved.date))}</div>}
      {sp.skipped && <div className="notice" role="status">{S.dateSkipped(fmtDate(sp.skipped))}</div>}
      {subNames && (sp.old || sp.skipped) && <div className="error" role="alert">{S.subsOnOldDate(fmtDate(sp.old ?? sp.skipped!), subNames)}</div>}
      {sp.date_error && <div className="error" role="alert">{S.dateErrors[sp.date_error] ?? S.dateErrors.not_found}</div>}

      <div className="card stack">
        <h2>{L.league.sessions}</h2>
        {leagueSessions.length === 0 && <p className="muted" style={{ margin: 0 }}>{L.league.noSessions}</p>}
        {leagueSessions.map((s) => (
          <div key={s.id} className="row" style={{ alignItems: "center", opacity: s.status === "closed" ? 0.75 : 1 }}>
            <div style={{ flex: 1 }}>
              <div className="name">{L.league.sessionName(s.number)}</div>
              <div className="sub">
                {[fmtDate(s.date), s.date_locked ? S.dateLocked : null, fmtTime(leagueSessionPlace(s, season).start_time), leagueSessionPlace(s, season).location, L.league.status[s.status]].filter(Boolean).join(" · ")}
              </div>
            </div>
            {canEdit && <details open={(sp.session ?? sp.night) === s.id} style={{ flexBasis: "100%", order: 2 }}>
              <summary className="sub" style={{ cursor: "pointer", fontWeight: 700 }}>{notHappened(s) ? S.leagueSessionDatePlace : S.leagueSessionPlace}</summary>
              {notHappened(s) && (
                <form action={changeSessionDateAction} className="row" style={{ marginTop: 8, alignItems: "end" }}>
                  <input type="hidden" name="session" value={s.id} />
                  <label style={{ flex: "0 1 190px" }}>{S.dateEdit}<input type="date" name="date" defaultValue={s.date} required /></label>
                  <button className="btn secondary">{S.dateSave}</button>
                  {!started && <button className="btn secondary" formAction={skipSessionDateAction} formNoValidate>{S.dateSkip}</button>}
                  <span className="sub" style={{ flexBasis: "100%" }}>{S.dateHelp}{started ? ` ${S.dateSkipHelp}` : ` ${S.dateSkipConfirm}`}</span>
                </form>
              )}
              <form action={saveLeagueSessionPlaceAction} className="row" style={{ marginTop: 8 }}>
                <input type="hidden" name="session" value={s.id} />
                <label style={{ flex: "0 1 170px" }}>{S.startTime}<input type="time" name="start_time" defaultValue={timeInput(s.start_time)} /></label>
                <label style={{ flex: "1 1 220px" }}>{S.location}<input name="location" defaultValue={s.location ?? ""} maxLength={LOCATION_MAX} placeholder={season.location ?? S.locationPlaceholder} /></label>
                <button className="btn secondary">{S.saveLeagueSession}</button>
                <span className="sub" style={{ flexBasis: "100%" }}>{S.leagueSessionPlaceHelp(seasonPlace)}</span>
              </form>
            </details>}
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
        {canEdit && <form action={openSessionAction} className="row" style={{ borderTop: "1px solid var(--c-line)", paddingTop: 16, alignItems: "end" }}>
          <input type="hidden" name="season" value={season.id} />
          <label>{L.league.date}<input type="date" name="date" defaultValue={todayIn(org.timezone)} /></label>
          <button className="btn secondary">{L.league.openSession}</button>
          <span className="sub">{L.league.openSessionHelp}</span>
        </form>}
      </div>

      {canEdit && <form action={saveSeasonAction} className="card stack" style={{ maxWidth: 720 }}>
        <input type="hidden" name="id" value={season.id} />
        <h2>{S.settings}</h2>
        <label>{S.name}<input name="name" defaultValue={season.name} required /></label>
        <SeasonFields s={settingsOf(season)} place={season} skipped={season.skipped_dates ?? []} />
        <p className="muted" style={{ margin: 0, fontSize: 14 }}>{S.datesHelp}</p>
        <div><button className="btn">{S.save}</button></div>
      </form>}
    </>
  );
}
