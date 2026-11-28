"use client";

// Admin: correct one game with a live Was / Now preview. The server re-checks and recomputes everything.
import { useState } from "react";
import { Points } from "@/app/components/score-entry";
import { scoreGame, type GameAnswers, type Jokerless, type ScoringRules } from "@/lib/games";
import { L } from "@/lib/labels";
import type { Wind } from "@/lib/seating";

const C = L.corrections, S = L.score;
export type EditorSeat = { wind: Wind; played_by: string; points?: number };
export type EditorTable = { table: number; seats: EditorSeat[] };
type Props = {
  gameId: string; currentTable: number; answers: GameAnswers; was: EditorSeat[]; tables: EditorTable[];
  people: { id: string; name: string }[]; rules: ScoringRules; status: string;
  action?: (fd: FormData) => void | Promise<void>;
};

export function CorrectionEditor({ gameId, currentTable, answers: start, was, tables, people, rules, status, action }: Props) {
  const mj = start.outcome === "mahjong" ? start : null;
  const [winner, setWinner] = useState<Wind | "wall">(mj ? mj.winner : "wall");
  const [value, setValue] = useState(mj?.hand_value ?? 25);
  const [selfPick, setSelfPick] = useState(mj?.self_pick ?? false);
  const [jokerless, setJokerless] = useState<Jokerless>(mj?.jokerless ?? "no");
  const [thrower, setThrower] = useState<Wind | "">(mj?.thrower ?? "");
  const [highExp, setHighExp] = useState(mj?.high_exposures ?? false);
  const [table, setTable] = useState(currentTable);
  const [playedBy, setPlayedBy] = useState<Partial<Record<Wind, string>>>({});
  const [voided, setVoided] = useState(status === "voided");
  const [done, setDone] = useState(false);

  const name = (id: string) => people.find((p) => p.id === id)?.name ?? "?";
  const baseSeats = table === currentTable ? was : tables.find((t) => t.table === table)?.seats ?? [];
  const seats = baseSeats.map((s) => ({ ...s, played_by: playedBy[s.wind] || s.played_by }));
  const winds = seats.map((s) => s.wind);
  const answers: GameAnswers = winner === "wall" ? { outcome: "wall" } : {
    outcome: "mahjong", winner, hand_value: value, self_pick: selfPick, jokerless,
    thrower: selfPick ? null : (thrower || null), high_exposures: selfPick ? false : highExp,
  };
  const valid = winner === "wall" || (winds.includes(winner) && value > 0 && (selfPick || (thrower && thrower !== winner && winds.includes(thrower))));
  const now = valid && !voided ? scoreGame(answers, winds, rules) : null;
  const wasPts = new Map(was.map((s) => [s.wind, s.points ?? 0]));
  const sel = { minHeight: 44, width: "100%" } as const;

  if (done) return <div className="notice">{C.saved}</div>;

  return (
    <form action={action ?? (() => setDone(true))} className="stack">
      <input type="hidden" name="game" value={gameId} />
      <input type="hidden" name="answers" value={JSON.stringify(answers)} />
      {Object.entries(playedBy).map(([w, id]) => <input key={w} type="hidden" name={`played_${w}`} value={id} />)}

      <div className="grid2" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))", gap: 12 }}>
        <label>{C.table}
          <select name="table" value={table} style={sel} onChange={(e) => { setTable(Number(e.target.value)); setPlayedBy({}); }}>
            {tables.map((t) => <option key={t.table} value={t.table}>{L.seating.table(t.table)}{t.table === currentTable ? " (entered)" : ""}</option>)}
          </select>
          {table !== currentTable && <span className="sub" style={{ fontWeight: 600 }}>{C.moveHelp}</span>}
        </label>
        <label>{S.q1}
          <select value={winner} style={sel} onChange={(e) => setWinner(e.target.value as Wind | "wall")}>
            {seats.map((s) => <option key={s.wind} value={s.wind}>{s.wind} · {name(s.played_by)}</option>)}
            <option value="wall">{S.wall}</option>
          </select>
        </label>
        {winner !== "wall" && <>
          <label>{S.otherValue}
            <input inputMode="numeric" value={value || ""} onChange={(e) => setValue(Number(e.target.value.replace(/\D/g, "")) || 0)} />
          </label>
          <label>{S.q3}
            <select value={selfPick ? "yes" : "no"} style={sel} onChange={(e) => setSelfPick(e.target.value === "yes")}>
              <option value="yes">{S.yes}</option><option value="no">{S.no}</option>
            </select>
          </label>
          <label>{S.q4}
            <select value={jokerless} style={sel} onChange={(e) => setJokerless(e.target.value as Jokerless)}>
              <option value="yes">{S.yes}</option><option value="no">{S.no}</option><option value="singles_pairs">{S.singlesPairs}</option>
            </select>
          </label>
          {!selfPick && <>
            <label>{S.q5}
              <select value={thrower} style={sel} onChange={(e) => setThrower(e.target.value as Wind)}>
                <option value="" disabled>…</option>
                {seats.filter((s) => s.wind !== winner).map((s) => <option key={s.wind} value={s.wind}>{s.wind} · {name(s.played_by)}</option>)}
              </select>
            </label>
            <label>{S.q6("Winner")}
              <select value={highExp ? "high" : "low"} style={sel} onChange={(e) => setHighExp(e.target.value === "high")}>
                <option value="low">{S.lowExp}</option><option value="high">{S.highExp}</option>
              </select>
            </label>
          </>}
        </>}
      </div>

      <table className="list">
        <thead><tr><th>{C.player}</th><th>{C.seats}</th><th style={{ textAlign: "right" }}>{C.was}</th><th style={{ textAlign: "right" }}>{C.now}</th></tr></thead>
        <tbody>
          {seats.map((s) => (
            <tr key={s.wind}>
              <td><b style={{ color: "var(--c-primary)", marginRight: 8 }}>{s.wind}</b><span className="name">{name(s.played_by)}</span></td>
              <td>
                <select aria-label={`${C.seats}: ${s.wind}`} value={playedBy[s.wind] ?? ""} style={{ minHeight: 36 }}
                  onChange={(e) => setPlayedBy({ ...playedBy, [s.wind]: e.target.value })}>
                  <option value="">{table === currentTable ? "No change" : "As seated"}</option>
                  {people.filter((p) => p.id !== baseSeats.find((b) => b.wind === s.wind)?.played_by).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                </select>
              </td>
              <td style={{ textAlign: "right" }}>{table === currentTable ? <Points n={wasPts.get(s.wind) ?? 0} /> : <span className="sub">—</span>}</td>
              <td style={{ textAlign: "right" }}>{now ? <Points n={now[s.wind]} /> : <span className="sub">{voided ? "0" : "…"}</span>}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="sub" style={{ margin: 0 }}>{C.seatsHelp}</p>

      <label style={{ flexDirection: "row", alignItems: "center", fontWeight: 700 }}>
        <input type="checkbox" checked={voided} onChange={(e) => setVoided(e.target.checked)} /> {C.voidIt}
      </label>
      <input type="hidden" name="status" value={voided ? "voided" : "confirmed"} />

      <fieldset className="stack" style={{ border: 0, padding: 0, margin: 0, gap: 8 }}>
        <legend style={{ fontWeight: 800, marginBottom: 8 }}>{C.reason}</legend>
        <div className="reason-chips">
          {C.reasons.map((r) => <label key={r}><input type="radio" name="reason_kind" value={r} /> {r}</label>)}
        </div>
        <label>{C.note}<textarea name="note" maxLength={500} /></label>
      </fieldset>

      <div className="row">
        <button className="btn" disabled={!valid && !voided}>{C.save}</button>
        <button className="btn secondary" name="kind" value="keep">{C.keepOriginal}</button>
      </div>
    </form>
  );
}
