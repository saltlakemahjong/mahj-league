"use client";

import { useState, useTransition } from "react";
import { L } from "@/lib/labels";
import type { Wind } from "@/lib/seating";
import { seatEditAction } from "../../../../league-actions";

type Person = { id: string; name: string; note?: string };
export type BenchTable = {
  table: number; size: 3 | 4;
  /** "By skill level": more than one level at this table. Admin screen only. */
  mixed?: boolean;
  seats: { wind: Wind; key: string; name: string; sub?: boolean; note?: string; level?: string }[];
};

/** What the Admin tapped first: a sub, a checked-in player who isn't seated, or a seat. */
type Picked = { kind: "sub" | "waiting"; id: string; name: string } | { kind: "seat"; key: string; name: string };

/**
 * The prototype's Bench plus tappable tables. Tap a sub, then a seat, to put them in.
 * Tap two seats to swap. Tap a waiting player, then "Add seat" on a 3-player table.
 * Each change goes through the same save as the "Change seats" forms.
 */
export function Bench({ leagueSessionId: leagueSessionId, roundId, tables, waiting, subs }: {
  leagueSessionId: string; roundId: string; tables: BenchTable[]; waiting: Person[]; subs: Person[];
}) {
  const B = L.seating.bench;
  const [picked, setPicked] = useState<Picked | null>(null);
  const [markOut, setMarkOut] = useState(true);
  const [hint, setHint] = useState<string | null>(null);
  const [pending, start] = useTransition();

  const save = (fields: Record<string, string>) => {
    const fd = new FormData();
    fd.set("session", leagueSessionId);
    fd.set("round_id", roundId);
    for (const [k, v] of Object.entries(fields)) fd.set(k, v);
    if (fields.kind === "sub" && markOut) fd.set("mark_out", "on");
    setPicked(null);
    start(() => seatEditAction(fd));
  };

  const pickPerson = (kind: "sub" | "waiting", p: Person) => {
    setHint(null);
    setPicked(picked && picked.kind === kind && picked.id === p.id ? null : { kind, id: p.id, name: p.name });
  };

  const tapSeat = (key: string, name: string) => {
    setHint(null);
    if (!picked) return setPicked({ kind: "seat", key, name });
    if (picked.kind === "seat") return picked.key === key ? setPicked(null) : save({ kind: "swap", a: picked.key, b: key });
    if (picked.kind === "sub") return save({ kind: "sub", a: key, member: picked.id });
    setHint(B.waitingHint);
  };

  const addSeat = (table: number) => {
    if (picked?.kind !== "waiting") return setHint(B.addSeatHint);
    save({ kind: "add", table: String(table), member: picked.id });
  };

  const isOn = (kind: Picked["kind"], id: string) =>
    !!picked && picked.kind === kind && (picked.kind === "seat" ? picked.key === id : picked.id === id);

  const help = !picked ? B.help
    : picked.kind === "sub" ? B.subPicked(picked.name)
    : picked.kind === "waiting" ? B.waitingPicked(picked.name)
    : B.seatPicked(picked.name);

  return (
    <>
      <section className="card stack bench" aria-label={B.title} aria-busy={pending}>
        <h2 style={{ margin: 0 }}>{B.title}</h2>
        {waiting.length > 0 && (
          <div className="bench-row">
            <span className="sub">{B.waiting}</span>
            {waiting.map((p) => (
              <button key={p.id} type="button" className={`chip${isOn("waiting", p.id) ? " on" : ""}`} aria-pressed={isOn("waiting", p.id)}
                disabled={pending} onClick={() => pickPerson("waiting", p)}>{p.name}</button>
            ))}
          </div>
        )}
        <div className="bench-row">
          <span className="sub">{B.subs}</span>
          {subs.length === 0 ? <span className="sub">{B.noSubs}</span> : subs.map((p) => (
            <button key={p.id} type="button" className={`chip${isOn("sub", p.id) ? " on" : ""}`} aria-pressed={isOn("sub", p.id)}
              disabled={pending} onClick={() => pickPerson("sub", p)}>
              {p.name}{p.note ? <span className="chip-n">({p.note})</span> : null}
            </button>
          ))}
        </div>
        <div className="row" style={{ alignItems: "center", gap: 10 }}>
          <span className="sub" role="status" style={{ flex: 1, color: hint ? "var(--c-alert)" : undefined, fontWeight: 700 }}>
            {pending ? B.saving : hint ?? help}
          </span>
          {picked?.kind === "sub" && (
            <label style={{ flexDirection: "row", alignItems: "center", fontWeight: 600, fontSize: 14 }}>
              <input type="checkbox" checked={markOut} onChange={(e) => setMarkOut(e.target.checked)} /> {L.seating.edit.markOut}
            </label>
          )}
          {picked && <button type="button" className="btn small secondary" onClick={() => { setPicked(null); setHint(null); }}>{B.cancel}</button>}
        </div>
      </section>

      <div className="tables">
        {tables.map((t) => (
          <div key={t.table} className={`tcard${t.size === 3 ? " three" : ""}`}>
            <h3>
              {L.seating.table(t.table)}
              {t.size === 3 && <span className="pill grey">3 players</span>}
              {t.mixed && <span className="pill warn" title={L.seating.mixedHelp}>{L.seating.mixed}</span>}
            </h3>
            {t.seats.map((s) => (
              <button key={s.wind} type="button" className={`sbtn pickable${isOn("seat", s.key) ? " sel" : ""}`}
                aria-pressed={isOn("seat", s.key)} disabled={pending} onClick={() => tapSeat(s.key, s.name)}>
                <span className="wd" title={L.seating.winds[s.wind]}>{s.wind}</span>
                <span>
                  {s.name}
                  {s.note && <span className="sb-note">{s.note}</span>}
                  {s.level && <span className="sb-note">{s.level}</span>}
                </span>
                {s.sub && <span className="pill info" style={{ marginLeft: "auto" }}>{L.seating.sub}</span>}
              </button>
            ))}
            {t.seats.length < 4 && (
              <button type="button" className="btn small secondary" disabled={pending} onClick={() => addSeat(t.table)}>{B.addSeat}</button>
            )}
          </div>
        ))}
      </div>
    </>
  );
}
