"use client";

// Guided score entry for East: tap answers, see a live preview, then "Look right?" before submitting.
// The server recomputes the points from the answers; this screen only previews them.
import { useState } from "react";
import { scoreGame, type GameAnswers, type Jokerless, type ScoringRules } from "@/lib/games";
import { L } from "@/lib/labels";
import type { Wind } from "@/lib/seating";

export type EntrySeat = { wind: Wind; name: string; isMe?: boolean };
const VALUES = [25, 30, 35, 40, 45, 50, 55];
const S = L.score;

export function ScoreEntry({ seats, rules, table, gameNumber, initial, hidden, action, resubmit, confirmNote }: {
  seats: EntrySeat[]; rules: ScoringRules; table: number; gameNumber: number; initial?: GameAnswers;
  hidden: Record<string, string>; action?: (fd: FormData) => void | Promise<void>; resubmit?: boolean;
  /** Replaces "X will confirm on their phones" (the Admin's entry needs no confirm). */
  confirmNote?: string;
}) {
  const mj = initial?.outcome === "mahjong" ? initial : null;
  const [winner, setWinner] = useState<Wind | "wall" | null>(initial ? (mj ? mj.winner : "wall") : null);
  const [value, setValue] = useState<number | null>(mj?.hand_value ?? null);
  const [other, setOther] = useState(!!mj && !VALUES.includes(mj.hand_value));
  const [selfPick, setSelfPick] = useState<boolean | null>(mj ? mj.self_pick : null);
  const [jokerless, setJokerless] = useState<Jokerless | null>(mj?.jokerless ?? null);
  const [thrower, setThrower] = useState<Wind | null>(mj?.thrower ?? null);
  const [highExp, setHighExp] = useState<boolean | null>(mj && !mj.self_pick ? mj.high_exposures : null);
  const [step, setStep] = useState<"ask" | "review" | "done">("ask");

  const name = (w: Wind) => seats.find((s) => s.wind === w)?.name ?? w;
  const label = (s: EntrySeat) => `${s.name}${s.isMe ? ` (${S.you})` : ""}`;
  const winds = seats.map((s) => s.wind);
  const isMj = winner !== null && winner !== "wall";

  const answers: GameAnswers | null =
    winner === "wall" ? { outcome: "wall" }
      : isMj && value && value > 0 && selfPick !== null && jokerless && (selfPick || (thrower && highExp !== null))
        ? { outcome: "mahjong", winner, hand_value: value, self_pick: selfPick, jokerless, thrower: selfPick ? null : thrower, high_exposures: selfPick ? false : !!highExp }
        : null;
  // Live preview while answering: unknowns count as "no".
  const preview = winner === "wall" ? scoreGame({ outcome: "wall" }, winds, rules)
    : isMj && value ? scoreGame({
      outcome: "mahjong", winner, hand_value: value, self_pick: !!selfPick, jokerless: jokerless ?? "no",
      thrower: selfPick ? null : thrower, high_exposures: !!highExp,
    }, winds, rules) : null;

  const pickWinner = (w: Wind | "wall") => { setWinner(w); if (thrower === w) setThrower(null); };

  if (step === "done") return <div className="notice" role="status">✓ {S.submitted}</div>;

  if (step === "review" && answers) {
    const pts = scoreGame(answers, winds, rules);
    const order = [...seats].sort((a, b) => pts[b.wind] - pts[a.wind]);
    const others = seats.filter((s) => !s.isMe).map((s) => s.name);
    return (
      <form className="stack" action={action ?? (() => setStep("done"))}>
        {Object.entries(hidden).map(([k, v]) => <input key={k} type="hidden" name={k} value={v} />)}
        <input type="hidden" name="answers" value={JSON.stringify(answers)} />
        <div className="org-sub" style={{ color: "var(--c-muted)" }}>{S.step2(table)}</div>
        <h1>{S.lookRight}</h1>
        <div className="row" style={{ gap: 6 }}>
          {answers.outcome === "wall" ? <span className="pill">{S.wallGame}</span> : <>
            <span className="pill">{S.hand(answers.hand_value)}</span>
            <span className="pill grey">{answers.self_pick ? S.selfPicked : S.notSelfPicked}</span>
            <span className="pill grey">{answers.jokerless === "yes" ? S.jokerless : answers.jokerless === "singles_pairs" ? S.sp : S.notJokerless}</span>
            {!answers.self_pick && <span className="pill grey">{answers.high_exposures ? S.highExpShort : S.lowExpShort}</span>}
          </>}
        </div>
        <div className="card" style={{ padding: 0 }}>
          {order.map((s) => (
            <div key={s.wind} className="score-line">
              <span className="wind">{s.wind}</span>
              <span style={{ flex: 1 }}>
                <span className="name">{label(s)}</span>
                <span className="sub" style={{ display: "block" }}>
                  {answers.outcome === "mahjong" && answers.winner === s.wind ? S.mahjong
                    : answers.outcome === "mahjong" && answers.thrower === s.wind ? S.threw : ""}
                </span>
              </span>
              <Points n={pts[s.wind]} big />
            </div>
          ))}
        </div>
        <p className="muted" style={{ margin: 0 }}>{confirmNote ?? S.willConfirm(others.join(", "))}</p>
        <button className="btn big">{resubmit ? S.resubmit : S.submit(gameNumber)}</button>
        <button type="button" className="btn secondary big" onClick={() => setStep("ask")}>{S.goBack}</button>
      </form>
    );
  }

  return (
    <div className="stack">
      <div>
        <h1>{S.title(gameNumber)}</h1>
        <p className="muted" style={{ margin: "4px 0 0" }}>{S.help(table)}</p>
      </div>

      <Q n={1} title={S.q1}>
        <div className="choices">
          {seats.map((s) => <Choice key={s.wind} on={winner === s.wind} onClick={() => pickWinner(s.wind)}><b>{s.wind}</b> {label(s)}</Choice>)}
          <Choice wide on={winner === "wall"} onClick={() => pickWinner("wall")}>{S.wall}</Choice>
        </div>
      </Q>

      {isMj && <>
        <Q n={2} title={S.q2}>
          <div className="choices four">
            {VALUES.map((v) => <Choice key={v} on={!other && value === v} onClick={() => { setOther(false); setValue(v); }}>{v}</Choice>)}
            <Choice on={other} onClick={() => { setOther(true); setValue(null); }}>{S.other}</Choice>
          </div>
          {other && (
            <label>{S.otherValue}
              <input inputMode="numeric" pattern="[0-9]*" autoFocus value={value ?? ""}
                onChange={(e) => setValue(Number(e.target.value.replace(/\D/g, "")) || null)} />
            </label>
          )}
        </Q>

        <Q n={3} title={S.q3} help={S.q3help(name(winner))}>
          <YesNo value={selfPick} onChange={(v) => { setSelfPick(v); if (v) { setThrower(null); setHighExp(null); } }} />
        </Q>

        <Q n={4} title={S.q4} help={S.q4help}>
          <div className="choices three">
            <Choice on={jokerless === "yes"} onClick={() => setJokerless("yes")}>{S.yes}</Choice>
            <Choice on={jokerless === "no"} onClick={() => setJokerless("no")}>{S.no}</Choice>
            <Choice on={jokerless === "singles_pairs"} onClick={() => setJokerless("singles_pairs")}>{S.singlesPairs}</Choice>
          </div>
        </Q>

        {selfPick === false && <>
          <Q n={5} title={S.q5}>
            <div className="choices">
              {seats.filter((s) => s.wind !== winner).map((s) => <Choice key={s.wind} on={thrower === s.wind} onClick={() => setThrower(s.wind)}>{label(s)}</Choice>)}
            </div>
          </Q>
          <Q n={6} title={S.q6(name(winner))}>
            <div className="choices">
              <Choice on={highExp === false} onClick={() => setHighExp(false)}>{S.lowExp}</Choice>
              <Choice on={highExp === true} onClick={() => setHighExp(true)}>{S.highExp}</Choice>
            </div>
          </Q>
        </>}
      </>}

      {preview && (
        <div className="card" style={{ padding: "12px 16px" }}>
          <div className="org-sub" style={{ color: "var(--c-muted)", marginBottom: 4 }}>{S.preview}</div>
          {[...seats].sort((a, b) => preview[b.wind] - preview[a.wind]).map((s) => (
            <div key={s.wind} className="score-line" style={{ padding: "4px 0", border: 0 }}>
              <span className="wind">{s.wind}</span><span style={{ flex: 1, fontWeight: 700 }}>{label(s)}</span><Points n={preview[s.wind]} />
            </div>
          ))}
        </div>
      )}

      <button className="btn big" disabled={!answers} onClick={() => setStep("review")}>{S.review}</button>
      {!answers && winner !== null && <p className="muted" style={{ margin: 0, textAlign: "center" }}>{S.finishFirst}</p>}
    </div>
  );
}

function Q({ n, title, help, children }: { n: number; title: string; help?: string; children: React.ReactNode }) {
  return (
    <section className="stack" style={{ gap: 8 }}>
      <h2 style={{ fontSize: 18, display: "flex", gap: 10, alignItems: "center" }}><span className="step-num">{n}</span>{title}</h2>
      {help && <p className="muted" style={{ margin: 0, fontSize: 14 }}>{help}</p>}
      {children}
    </section>
  );
}

function Choice({ on, onClick, wide, children }: { on: boolean; onClick: () => void; wide?: boolean; children: React.ReactNode }) {
  return <button type="button" className={`choice ${on ? "on" : ""}`} aria-pressed={on} onClick={onClick} style={wide ? { gridColumn: "1 / -1" } : undefined}>{children}</button>;
}

function YesNo({ value, onChange }: { value: boolean | null; onChange: (v: boolean) => void }) {
  return (
    <div className="choices">
      <Choice on={value === true} onClick={() => onChange(true)}>{S.yes}</Choice>
      <Choice on={value === false} onClick={() => onChange(false)}>{S.no}</Choice>
    </div>
  );
}

export function Points({ n, big }: { n: number; big?: boolean }) {
  return (
    <span className={`points ${n > 0 ? "plus" : n < 0 ? "minus" : ""}`} style={big ? { fontSize: 22 } : undefined}>
      {n > 0 ? `+${n}` : n < 0 ? `−${-n}` : "0"}
    </span>
  );
}
