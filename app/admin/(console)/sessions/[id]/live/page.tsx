import Link from "next/link";
import { notFound } from "next/navigation";
import { Live } from "@/app/components/live";
import { RoundClock } from "@/app/components/round-clock";
import { StandingsTable } from "@/app/components/standings-table";
import { L } from "@/lib/labels";
import { boardRows, loadLive } from "@/lib/live";
import { getAdmin } from "@/lib/session";
import { clockAt } from "@/lib/timer";
import { fullName, loadTonight, roundWarnings } from "@/lib/tonight";
import { timerAction } from "../../../../timer-actions";
import { RoundStatus } from "./round-status";

const T = L.timer;

/** Admin laptop: round timer controls plus tonight's and the season's standings. */
export default async function LivePage({ params, searchParams }: {
  params: Promise<{ id: string }>; searchParams: Promise<{ round?: string; error?: string; done?: string }>;
}) {
  const { org } = (await getAdmin())!;
  const live = await loadLive(org.id, (await params).id);
  if (!live) notFound();
  const sp = await searchParams;
  const { session, rounds } = live;
  const round = rounds.find((r) => r.number === Number(sp.round)) ?? live.current;
  const phase = round ? clockAt(round.timer, live.minutes, live.serverNow).phase : null;
  const isLast = round ? round.number >= session.season.rounds_per_session : false;
  // Before the start: anyone seated who hasn't checked in blocks the Start button.
  const t = round && phase === "not_started" ? await loadTonight(org.id, session.id) : null;
  const absent = t && round ? roundWarnings(t, round).absent.map((id) => fullName(t.byId.get(id))) : [];
  const btn = (action: string, label: string, cls = "") => (
    <button className={`btn ${cls}`} name="action" value={action}>{label}</button>
  );

  return (
    <>
      <Live orgId={org.id} seconds={20} />
      <div className="row" style={{ alignItems: "center" }}>
        <div style={{ flex: 1 }}>
          <Link href={`/admin/sessions/${session.id}/seating`} className="sub">← {L.seating.title}</Link>
          <h1>{L.live.nav} · {session.league.name} · {L.league.sessionName(session.number)}</h1>
          <p className="muted" style={{ margin: "4px 0 0" }}>{L.league.status[session.status]}</p>
        </div>
        <a className="btn secondary" href={`/admin/export/${session.id}`} download title={L.export.help}>{L.export.button}</a>
        <Link className="btn" href={`/admin/tv/${session.id}`} target="_blank">{L.live.tv} ↗</Link>
      </div>

      {sp.error && !absent.length && <div className="error" role="alert">{sp.error}</div>}
      {sp.done && <div className="notice" role="status">{sp.done}</div>}

      {rounds.length > 1 && (
        <nav className="row" aria-label="Rounds">
          {rounds.map((r) => (
            <Link key={r.id} href={`?round=${r.number}`} className={`btn small ${r.id === round?.id ? "" : "secondary"}`}>{L.seating.round(r.number)}</Link>
          ))}
        </nav>
      )}

      {absent.length > 0 && (
        <div className="error" role="alert">
          <div>{T.absentBlock} {absent.join(", ")}</div>
          <div style={{ fontWeight: 600 }}>{T.absentFix}</div>
          <div className="row" style={{ gap: 8, marginTop: 8 }}>
            <Link className="btn small" href={`/admin/sessions/${session.id}/check-in`}>{L.checkin.title}</Link>
            <Link className="btn small secondary" href={`/admin/sessions/${session.id}/seating?round=${round!.number}`}>{L.seating.title}</Link>
          </div>
        </div>
      )}

      {!round ? <div className="notice">{T.noRound}</div> : (
        <form action={timerAction} className="card row" style={{ alignItems: "center", gap: 24 }}>
          <input type="hidden" name="session" value={session.id} />
          <input type="hidden" name="round_id" value={round.id} />
          <RoundClock timer={round.timer} minutes={live.minutes} serverNow={live.serverNow}
            label={`${L.seating.round(round.number)} · ${T.minutes(live.minutes)}`} />
          <div className="stack" style={{ flex: 1, minWidth: 260, gap: 12 }}>
            <div className="row" style={{ alignItems: "center" }}>
              {phase === "not_started" && <button className="btn" name="action" value="start" disabled={absent.length > 0}>{T.start}</button>}
              {(phase === "running" || phase === "time_up") && btn("pause", T.pause, "secondary")}
              {phase === "paused" && btn("resume", T.resume)}
              {phase !== "called" && btn("add", T.add, "secondary")}
              {phase === "called" && btn("undo_call", T.undo, "secondary")}
            </div>
            {phase !== "called" && (
              <details>
                <summary className="btn danger" style={{ listStyle: "none", display: "inline-flex" }}>{T.call}</summary>
                <div className="stack" style={{ gap: 8, marginTop: 10 }}>
                  <span className="sub">{T.callHelp}{isLast ? ` ${T.callLastHelp}` : ""}</span>
                  <div>{btn("call", T.callConfirm, "danger")}</div>
                </div>
              </details>
            )}
            {phase === "called" && <span className="sub">{T.locked}</span>}
          </div>
        </form>
      )}

      {round && round.status === "published" && (
        <RoundStatus orgId={org.id} session={session} round={round} rounds={rounds} names={live.names} called={phase === "called"} />
      )}

      <p className="sub" style={{ margin: 0 }}>{L.standings.tieHelp(live.counted)}</p>
      <div className="grid2">
        <StandingsTable title={L.standings.tonight} rows={boardRows(live.tonight, live.tonightMoves, live.names, live.tonightWaiting)} waitingGames={live.waitingGames} />
        <StandingsTable title={L.standings.season} rows={boardRows(live.season, live.seasonMoves, live.names)} />
      </div>
    </>
  );
}
