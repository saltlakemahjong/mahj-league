import { L } from "@/lib/labels";
import type { BoardRow } from "@/lib/live";
import { rankLabel } from "@/lib/standings";
import { MoveArrow } from "./standings-board";

const S = L.standings;

/** Admin: full standings with the tie-breaker columns. */
export function StandingsTable({ title, rows, waitingGames = 0 }: { title: string; rows: BoardRow[]; waitingGames?: number }) {
  const showWaiting = waitingGames > 0;
  return (
    <div className="stack" style={{ gap: 10 }}>
      <h2>{title}</h2>
      {showWaiting && <div className="notice" role="status">{S.waitingNote(waitingGames)}</div>}
      {rows.length === 0 ? <p className="muted" style={{ margin: 0 }}>{S.none}</p> : (
        <table className="list">
          <thead>
            <tr>
              <th>{S.rank}</th><th>{S.player}</th><th style={{ textAlign: "right" }}>{S.points}</th>
              <th style={{ textAlign: "right" }}>{S.mahjongs}</th><th style={{ textAlign: "right" }}>{S.throwIns}</th>
              {showWaiting && <th style={{ textAlign: "right" }}>{S.waiting}</th>}<th></th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.member}>
                <td className="name" style={{ width: 56 }}>{rankLabel(r)}</td>
                <td className="name">{r.name}</td>
                <td style={{ textAlign: "right", fontWeight: 800, fontVariantNumeric: "tabular-nums" }}>{r.points}</td>
                <td style={{ textAlign: "right" }}>{r.mahjongs}</td>
                <td style={{ textAlign: "right" }}>{r.throwIns}</td>
                {showWaiting && <td className="sub" style={{ textAlign: "right" }}>{r.waiting ? `${r.waiting > 0 ? "+" : ""}${r.waiting}` : ""}</td>}
                <td style={{ width: 48, textAlign: "center" }}><MoveArrow move={r.move} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}
