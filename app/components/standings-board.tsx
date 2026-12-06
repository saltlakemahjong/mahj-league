"use client";

import { useEffect, useState } from "react";
import { L } from "@/lib/labels";
import type { BoardRow } from "@/lib/live";
import { rankLabel } from "@/lib/standings";

const S = L.standings;

export function MoveArrow({ move }: { move: number | null }) {
  if (move === null) return <span className="move" />; // nothing to compare with yet
  if (move === 0) return <span className="move" aria-label={S.moved.same}>–</span>;
  return move > 0
    ? <span className="move up" aria-label={S.moved.up(move)}>▲{move}</span>
    : <span className="move down" aria-label={S.moved.down(-move)}>▼{-move}</span>;
}

/** TV: alternates this session's top 10 with the season top 10. */
export function StandingsBoard({ leagueSessionStandings: leagueSessionStandings, season, waitingGames = 0, seconds = 12 }: {
  leagueSessionStandings: BoardRow[]; season: BoardRow[]; waitingGames?: number; seconds?: number;
}) {
  const [showSeason, setShowSeason] = useState(false);
  useEffect(() => {
    const id = setInterval(() => setShowSeason((s) => !s), seconds * 1000);
    return () => clearInterval(id);
  }, [seconds]);
  const rows = (showSeason ? season : leagueSessionStandings).slice(0, 10);
  return (
    <section className="board" aria-live="polite">
      <div className="board-tabs">
        <span className={showSeason ? "" : "on"}>{S.sessionTop}</span>
        <span className={showSeason ? "on" : ""}>{S.seasonTop}</span>
      </div>
      {waitingGames > 0 && <div className="board-waiting">{S.waitingNote(waitingGames)}</div>}
      {rows.length === 0 || rows.every((r) => r.games === 0) ? (waitingGames > 0 ? null : <div className="board-empty">{S.none}</div>) : (
        <ol className="board-list">
          {rows.map((r) => (
            <li key={r.member}>
              <span className="board-rank">{rankLabel(r)}</span>
              <span className="board-name">{r.name}</span>
              <MoveArrow move={r.move} />
              <span className="board-pts">{r.points}</span>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
