import { SessionContext } from "@/app/admin/(console)/session-context";
import Link from "next/link";
import { notFound } from "next/navigation";
import { AutoRefresh } from "@/app/components/auto-refresh";
import { Points } from "@/app/components/score-entry";
import { listAudit, listGames, rulesFor, type AuditRow, type GameRow } from "@/lib/db-games";
import { L } from "@/lib/labels";
import { WINDS } from "@/lib/seating";
import { requirePage } from "@/lib/auth";
import { fullName, loadCurrentLeagueSession } from "@/lib/current-session";
import { adminConfirmAction, correctGameAction } from "../../../../score-actions";
import { CorrectionEditor } from "./correction-editor";

const C = L.corrections;
const time = (iso: string) => new Date(iso).toLocaleString(undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });

export default async function ScoresPage({ params, searchParams }: {
  params: Promise<{ id: string }>; searchParams: Promise<{ game?: string; error?: string; saved?: string; confirmed?: string; entered?: string }>;
}) {
  const { org } = await requirePage("scoreCorrections");
  const t = await loadCurrentLeagueSession(org.id, (await params).id);
  if (!t) notFound();
  const sp = await searchParams;
  const name = (id: string | null) => (id ? fullName(t.byId.get(id)) : C.system);

  let games: GameRow[] = [];
  let setupNeeded = false;
  try {
    games = await listGames(org.id, t.rounds.map((r) => r.id));
  } catch {
    setupNeeded = true;
  }
  const audit = setupNeeded ? [] : await listAudit(org.id, games.map((g) => g.id));
  const pick = games.find((g) => g.id === sp.game) ?? games.find((g) => g.status === "disputed");
  const round = pick && t.rounds.find((r) => r.id === pick.round_id);
  const label = (g: GameRow) => C.roundGame(g.round_number, g.table, g.game_number);
  const summary = (g: GameRow) => {
    if (g.answers.outcome === "wall") return L.games.wall;
    const w = g.seats.find((s) => s.wind === (g.answers as { winner: string }).winner);
    return w ? L.games.won(name(w.played_by), w.points) : "";
  };
  const groups: [string, GameRow[]][] = [
    [C.needsAdmin, games.filter((g) => g.status === "disputed")],
    [C.flagged, games.filter((g) => g.status === "review")],
    [C.waiting, games.filter((g) => g.status === "submitted")],
    [C.all, [...games].sort((a, b) => b.round_number - a.round_number || a.table - b.table || a.game_number - b.game_number)],
  ];

  return (
    <>
      <AutoRefresh seconds={20} />
      <div className="row" style={{ alignItems: "center" }}>
        <div style={{ flex: 1 }}>
          <h1>{C.title}</h1>
          <SessionContext leagueSession={t.leagueSession} />
          <p className="muted" style={{ margin: "4px 0 0" }}>{C.help}</p>
        </div>
        {t.rounds.some((r) => r.status === "published") && (
          <Link className="btn" href={`/admin/sessions/${t.leagueSession.id}/scores/enter`}>{C.enterButton}</Link>
        )}
      </div>
      {t.leagueSession.status === "closed" && <div className="notice">{C.closed}</div>}
      {setupNeeded && <div className="error">Scores aren&apos;t set up in the database yet. Run supabase/migrations/0003_scores_confirmations_audit.sql in Supabase.</div>}
      {sp.error && <div className="error" role="alert">{sp.error}</div>}
      {sp.saved && <div className="notice" role="status">{C.saved}</div>}
      {sp.confirmed && <div className="notice" role="status">{C.confirmed}</div>}
      {sp.entered && pick && <div className="notice" role="status">{C.enterSaved(pick.round_number, pick.table, pick.game_number)}</div>}

      <div className="split left">
        <div className="stack" style={{ gap: 14 }}>
          {games.length === 0 && !setupNeeded && <p className="muted">{C.none}</p>}
          {groups.map(([title, list]) => list.length > 0 && (
            <section key={title} className="stack" style={{ gap: 6 }}>
              <div className="org-sub" style={{ color: "var(--c-muted)" }}>{title} · {list.length}</div>
              {list.map((g) => (
                <Link key={g.id} href={`?game=${g.id}`} className="card" style={{
                  padding: "10px 14px", textDecoration: "none", color: "inherit",
                  borderColor: g.id === pick?.id ? "var(--c-primary)" : undefined, borderWidth: g.id === pick?.id ? 2 : 1,
                }}>
                  <div className="name" style={{ fontSize: 15 }}>{label(g)}</div>
                  <div className="row" style={{ gap: 6, alignItems: "center" }}>
                    <span className="sub" style={{ flex: 1 }}>{summary(g)}</span>
                    <span className={`pill ${g.status === "confirmed" ? "" : g.status === "submitted" ? "grey" : "warn"}`} style={{ fontSize: 11 }}>{L.games.status[g.status]}</span>
                  </div>
                </Link>
              ))}
            </section>
          ))}
        </div>

        {pick && round && (
          <div className="stack">
            <div className="card stack">
              <div>
                <div className="sub">{L.league.sessionName(t.leagueSession.number)} · entered by {name(pick.submitted_by)} ({pick.seats.find((s) => s.played_by === pick.submitted_by)?.wind ?? "Admin"}) · {time(pick.submitted_at)}</div>
                <h2>{label(pick)} <span className={`pill ${pick.status === "confirmed" ? "" : "warn"}`} style={{ verticalAlign: "middle" }}>{L.games.status[pick.status]}</span></h2>
              </div>
              {pick.flag_note && <div className="notice"><b>{L.games.flaggedBy(name(pick.flagged_by))}:</b> “{pick.flag_note}”</div>}
              {pick.status === "submitted" && (
                <form action={adminConfirmAction} className="card stack" style={{ gap: 8, borderColor: "var(--c-primary)", borderWidth: 2 }}>
                  <input type="hidden" name="game" value={pick.id} />
                  <h3 style={{ margin: 0 }}>{C.confirmTitle}</h3>
                  <span className="sub">
                    {C.confirmHelp} Still waiting on: {pick.seats.filter((s) => s.played_by !== pick.submitted_by && !pick.confirmations.some((c) => c.member === s.played_by)).map((s) => `${name(s.played_by)} (${s.wind})`).join(", ")}
                  </span>
                  <div className="reason-chips">
                    {C.confirmReasons.map((r) => <label key={r}><input type="radio" name="reason_kind" value={r} /> {r}</label>)}
                  </div>
                  <label>{C.note}<input name="note" maxLength={500} /></label>
                  <div><button className="btn">{C.confirmButton}</button></div>
                </form>
              )}
              <CorrectionEditor
                key={pick.id + (sp.saved ?? "")}
                gameId={pick.id} currentTable={pick.table} answers={pick.answers} status={pick.status}
                was={pick.seats.map((s) => ({ wind: s.wind, played_by: s.played_by, points: s.points }))}
                tables={round.layout.map((tb) => ({ table: tb.table, seats: WINDS.filter((w) => tb.seats[w]).map((w) => ({ wind: w, played_by: tb.seats[w]! })) }))}
                people={t.members.filter((m) => m.is_active && (m.roles.includes("player") || m.roles.includes("sub"))).map((m) => ({ id: m.id, name: fullName(m) }))}
                rules={rulesFor(t.leagueSession.season)}
                action={correctGameAction}
              />
            </div>
            <AuditList title={`${C.log} · ${label(pick)}`} rows={audit.filter((a) => a.entity_id === pick.id)} name={name} />
          </div>
        )}
      </div>
      {!setupNeeded && <AuditList title={`${C.log} · ${L.league.sessionName(t.leagueSession.number)}`} rows={audit} name={name} games={games} />}
    </>
  );
}

function AuditList({ title, rows, name, games }: { title: string; rows: AuditRow[]; name: (id: string | null) => string; games?: GameRow[] }) {
  return (
    <div className="card stack" style={{ gap: 8 }}>
      <h2>{title}</h2>
      {rows.length === 0 && <p className="muted" style={{ margin: 0 }}>{C.noLog}</p>}
      {rows.map((a) => {
        const g = games?.find((x) => x.id === a.entity_id);
        const diff = a.before && a.after ? a.after.seats.filter((s) => (a.before!.seats.find((b) => b.wind === s.wind)?.points ?? 0) !== s.points || a.before!.table !== a.after!.table) : [];
        return (
          <div key={a.id} style={{ borderTop: "1px solid var(--c-line)", paddingTop: 8 }}>
            <div>
              <span className="sub">{time(a.created_at)} · </span>
              {g && <span className="sub">{C.roundGame(g.round_number, g.table, g.game_number)} · </span>}
              <b>{a.actor_role === "system" ? "" : name(a.actor_member_id)}</b>{(a.actor_role === "admin" || a.actor_role === "team") && <span className="pill" style={{ fontSize: 11, marginLeft: 6 }}>{L.roles[a.actor_role]}</span>}{" "}
              {a.action.split(",").map((x) => C.actions[x] ?? x).join(", ")}
              {a.before && a.after && a.before.table !== a.after.table && <> (Table {a.before.table} → Table {a.after.table})</>}
            </div>
            {a.reason && <div className="sub">“{a.reason}”</div>}
            {diff.length > 0 && (
              <div className="row" style={{ gap: 10, marginTop: 4 }}>
                {diff.map((s) => (
                  <span key={s.wind} className="sub">
                    {s.wind} {name(s.credited)}: <Points n={a.before!.seats.find((b) => b.wind === s.wind && a.before!.table === a.after!.table)?.points ?? 0} /> → <Points n={s.points} />
                  </span>
                ))}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
