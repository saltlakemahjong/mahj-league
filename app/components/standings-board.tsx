"use client";

import { useEffect, useState } from "react";
import { L } from "@/lib/labels";
import type { BoardRow } from "@/lib/live";
import { rankLabel } from "@/lib/standings";

const S = L.standings;

/** ▲/▼ rank movement. `hideSame`: no marker at all when the rank didn't change (TV). */
export function MoveArrow({ move, hideSame }: { move: number | null; hideSame?: boolean }) {
  if (move === null) return <span className="move" />; // nothing to compare with yet
  if (move === 0) return hideSame ? <span className="move" /> : <span className="move" aria-label={S.moved.same}>–</span>;
  return move > 0
    ? <span className="move up" aria-label={S.moved.up(move)}>▲{move}</span>
    : <span className="move down" aria-label={S.moved.down(-move)}>▼{-move}</span>;
}

/** TV, left half: alternates this session's top 10 with the season top 10. One big row per player. */
export function StandingsBoard({ leagueSessionStandings: leagueSessionStandings, season, waitingGames = 0, seconds = 12 }: {
  leagueSessionStandings: BoardRow[]; season: BoardRow[]; waitingGames?: number; seconds?: number;
}) {
  const [showSeason, setShowSeason] = useState(false);
  useEffect(() => {
    const id = setInterval(() => setShowSeason((s) => !s), seconds * 1000);
    return () => clearInterval(id);
  }, [seconds]);
  const played = (rows: BoardRow[]) => rows.some((r) => r.games > 0);
  // Nothing confirmed this session yet: keep showing the season (if it has scores).
  const seasonShown = showSeason || (!played(leagueSessionStandings) && played(season));
  const rows = (seasonShown ? season : leagueSessionStandings).slice(0, 10);
  return (
    <section className="board" aria-live="polite">
      <h2 className="board-title">{seasonShown ? S.seasonTop : S.sessionTop}</h2>
      {waitingGames > 0 && <div className="board-waiting">{S.waitingNote(waitingGames)}</div>}
      {!played(rows) ? (
        <div className="board-empty">{S.none}</div>
      ) : (
        <ol className="board-list">
          {rows.map((r) => (
            <li key={r.member} className={r.rank <= 3 ? "top" : ""}>
              <span className="board-rank">{rankLabel(r)}</span>
              <span className="board-name">{r.name}</span>
              <MoveArrow move={r.move} hideSame />
              <span className="board-pts">{r.points}</span>
            </li>
          ))}
        </ol>
      )}
      {/* Only when someone on screen right now is tied. Sits in the TV's footer strip. */}
      {played(rows) && rows.some((r) => r.tied) && <div className="tv-tie-note">{L.tv.tieNote}</div>}
    </section>
  );
}
