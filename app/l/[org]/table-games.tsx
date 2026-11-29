import Link from "next/link";
import { Points } from "@/app/components/score-entry";
import type { Round, Season } from "@/lib/db-league";
import { listGames, rulesFor, type GameRow } from "@/lib/db-games";
import { gameCounter, seatedAt } from "@/lib/games";
import { L } from "@/lib/labels";
import { confirmGameAction, sendToAdminAction } from "./score-actions";

const G = L.games;

/** Phone: the games at my table this round, with Confirm / Flag, and East's buttons. */
export async function TableGames({ orgSlug, orgId, memberId, round, table, season, names, locked = false }: {
  orgSlug: string; orgId: string; memberId: string; round: Round; table: number; season: Season; names: Map<string, string>;
  /** Time has been called: no new games (East can still fix a flagged one). */
  locked?: boolean;
}) {
  let games: GameRow[];
  try {
    games = (await listGames(orgId, [round.id])).filter((g) => g.table === table);
  } catch {
    return null; // scores aren't set up in the database yet
  }
  const tb = round.layout.find((t) => t.table === table);
  const iAmEast = tb?.seats.E === memberId;
  // Any seated player can enter a game if East can't (East keeps the big button).
  const iAmSeated = seatedAt(round.layout, table, memberId);
  const { current: next, total } = gameCounter(games, table, rulesFor(season));
  const name = (id: string) => names.get(id) ?? "?";
  const hidden = (g: GameRow) => <><input type="hidden" name="org" value={orgSlug} /><input type="hidden" name="game" value={g.id} /></>;

  return (
    <div className="stack" style={{ gap: 10, borderTop: "1px solid var(--c-line)", paddingTop: 14 }}>
      <span className={`pill ${next ? "" : "grey"}`} style={{ alignSelf: "flex-start", fontSize: 15 }}>
        {next ? G.counter(next, total) : G.allPlayed(total)}
      </span>
      {iAmEast && next && !locked && (
        <Link className="btn big" href={`/l/${orgSlug}/score/${round.id}/${table}`}>{L.score.enter(next)}</Link>
      )}
      {!iAmEast && iAmSeated && next && !locked && (
        <details>
          <summary className="btn link" style={{ listStyle: "none", padding: 0 }}>{L.score.backup}</summary>
          <div className="stack" style={{ gap: 6, marginTop: 8 }}>
            <span className="sub">{L.score.backupHelp}</span>
            <Link className="btn secondary" href={`/l/${orgSlug}/score/${round.id}/${table}`}>{L.score.enter(next)}</Link>
          </div>
        </details>
      )}
      <div className="org-sub" style={{ color: "var(--c-muted)" }}>{G.title}</div>
      {games.length === 0 && <p className="muted" style={{ margin: 0 }}>{G.none}</p>}
      {games.map((g) => {
        const winner = g.answers.outcome === "mahjong" ? g.seats.find((s) => s.wind === (g.answers as { winner: string }).winner) : null;
        const mine = g.seats.find((s) => s.played_by === memberId);
        const myAnswer = g.confirmations.find((c) => c.member === memberId);
        const canConfirm = g.status === "submitted" && g.submitted_by !== memberId && !!mine && !myAnswer;
        const minsLeft = g.auto_confirm_at ? Math.max(1, Math.ceil((new Date(g.auto_confirm_at).getTime() - Date.now()) / 60_000)) : null;
        return (
          <div key={g.id} className="card stack" style={{ padding: 14, gap: 10 }}>
            <div className="row" style={{ alignItems: "center", gap: 8 }}>
              <strong style={{ flex: 1 }}>
                {G.game(g.game_number)} · {winner ? G.won(name(winner.played_by), winner.points) : G.wall}
              </strong>
              {mine && <Points n={mine.points} />}
            </div>
            <div className="row" style={{ gap: 6 }}>
              <span className={`pill ${g.status === "confirmed" ? "" : g.status === "submitted" ? "grey" : "warn"}`}>{G.status[g.status]}</span>
              {myAnswer?.action === "confirm" && g.status === "submitted" && <span className="pill grey">✓ {G.youConfirmed}</span>}
              {g.status === "submitted" && minsLeft && <span className="sub">{G.autoIn(minsLeft)}</span>}
            </div>
            <div className="sub">{g.seats.map((s) => `${s.wind} ${name(s.played_by)} ${s.points > 0 ? "+" : ""}${s.points}`).join(" · ")}</div>

            {canConfirm && (
              <div className="stack" style={{ gap: 8 }}>
                {/* Two separate forms: the flag note is required, and must not block "Looks right". */}
                <form action={confirmGameAction}>
                  {hidden(g)}
                  <input type="hidden" name="action" value="confirm" />
                  <button className="btn big">{G.confirm}</button>
                </form>
                <details>
                  <summary className="btn secondary" style={{ width: "100%", listStyle: "none" }}>{G.flag}</summary>
                  <form action={confirmGameAction} className="stack" style={{ gap: 8, marginTop: 10 }}>
                    {hidden(g)}
                    <input type="hidden" name="action" value="flag" />
                    <label>{G.flagNote}<textarea name="note" required maxLength={500} /></label>
                    <span className="sub">{G.flagHelp}</span>
                    <button className="btn danger">{G.sendFlag}</button>
                  </form>
                </details>
              </div>
            )}

            {g.status === "review" && (
              <div className="stack" style={{ gap: 8 }}>
                <div className="notice"><b>{G.flaggedBy(name(g.flagged_by ?? ""))}:</b> “{g.flag_note}”</div>
                {iAmEast && <>
                  <span className="sub">{G.eastHelp}</span>
                  <Link className="btn" href={`/l/${orgSlug}/score/${round.id}/${table}?game=${g.id}`}>{G.eastFix}</Link>
                  <form action={sendToAdminAction}>{hidden(g)}<button className="btn secondary" style={{ width: "100%" }}>{G.eastSend}</button></form>
                </>}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
