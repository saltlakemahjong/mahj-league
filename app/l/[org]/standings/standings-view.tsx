import type { ReactNode } from "react";
import Link from "next/link";
import { MoveArrow } from "@/app/components/standings-board";
import { L } from "@/lib/labels";
import { rankLabel, type Standing } from "@/lib/standings";

const S = L.standings;

/** Phone standings view, no database (also used by /demo/standings). */
export function StandingsView({ liveSync, back, season, heading, me, isSub, rows, moves, names, tables, live, waitingGames, href, choices, current }: {
  liveSync?: ReactNode; back: ReactNode; season: boolean; heading: string;
  me: { id: string; name: string }; isSub: boolean;
  rows: Standing[]; moves: Map<string, number | null>; names: Map<string, string>; tables: Map<string, number>;
  live: boolean; waitingGames: number;
  href: (view: "session" | "season", s?: string) => string;
  choices: { id: string; name: string }[]; current: string;
}) {
  const since = season ? S.since.leagueSession : S.since.round;
  const mine = rows.find((r) => r.member === me.id);
  const move = mine ? moves.get(mine.member) ?? null : null;
  return (
    <main>
      {liveSync}
      {back}
      <div>
        <div className="org-sub" style={{ color: "var(--c-muted)" }}>{heading}</div>
        <h1 style={{ margin: 0 }}>{S.title}</h1>
      </div>

      {choices.length > 1 && (
        <nav className="row" style={{ gap: 6 }} aria-label="Leagues">
          {choices.map((c) => (
            <Link key={c.id} href={href(season ? "season" : "session", c.id)} className={`btn small ${c.id === current ? "" : "secondary"}`}>{c.name}</Link>
          ))}
        </nav>
      )}

      <div className="seg" role="tablist">
        <Link role="tab" aria-selected={!season} href={href("session")} className={season ? "" : "on"}>{S.thisLeagueSession}</Link>
        <Link role="tab" aria-selected={season} href={href("season")} className={season ? "on" : ""}>{S.season}</Link>
      </div>

      {mine && mine.games > 0 ? (
        <div className="card rank-card">
          <div className="row" style={{ alignItems: "center", gap: 14 }}>
            <div className="rank-big">#{rankLabel(mine)}</div>
            <div style={{ flex: 1 }}>
              <div className="org-sub" style={{ color: "var(--c-muted)" }}>{S.yourRank(rows.length)}</div>
              <div style={{ fontWeight: 800, fontSize: 20 }}>{me.name}</div>
              {move !== null && (
                <div className={`sub move-line ${move > 0 ? "up" : move < 0 ? "down" : ""}`}>
                  {move > 0 ? `▲ ${S.upSince(move, since)}` : move < 0 ? `▼ ${S.downSince(-move, since)}` : S.sameSince(since)}
                </div>
              )}
            </div>
          </div>
          <div className="rank-stats">
            <div><b>{mine.points}</b><span>{S.points}</span></div>
            <div><b>{mine.mahjongs}</b><span>{S.mahjongs}</span></div>
            <div><b>{mine.throwIns}</b><span>{S.throwIns}</span></div>
          </div>
        </div>
      ) : <div className="notice">{isSub && true ? S.subNote : S.notListed}</div>}

      <div className="row" style={{ alignItems: "center" }}>
        <h2 style={{ flex: 1, margin: 0 }}>{S.leaderboard}</h2>
        {live && <span className="pill">● {S.liveTag}</span>}
      </div>
      {waitingGames > 0 && !season && <div className="sub">{S.waitingNote(waitingGames)}</div>}
      {rows.every((r) => r.games === 0) ? <p className="muted" style={{ margin: 0 }}>{S.none}</p> : (
        <ol className="leaderboard">
          {rows.map((r) => (
            <li key={r.member} className={r.member === me.id ? "me" : ""} aria-current={r.member === me.id ? "true" : undefined}>
              <span className="lb-rank">{rankLabel(r)}</span>
              <span className="lb-name">
                <span>{names.get(r.member) ?? r.name}{r.member === me.id && <span className="you-tag">{S.youTag}</span>}</span>
                <span className="sub">{S.meta(tables.get(r.member) ?? null, r.mahjongs)}</span>
              </span>
              <MoveArrow move={moves.get(r.member) ?? null} />
              <span className="lb-pts">{r.points}</span>
            </li>
          ))}
        </ol>
      )}
      <p className="sub" style={{ margin: 0 }}>{S.phoneHelp}</p>
    </main>
  );
}
