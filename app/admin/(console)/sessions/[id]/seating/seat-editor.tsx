import { seatAsString } from "./seat-label";
import { L } from "@/lib/labels";
import { WINDS, type Layout } from "@/lib/seating";
import { seatEditAction } from "../../../../league-actions";

type Person = { id: string; name: string; note?: string };

const selectStyle = { minHeight: 44, borderRadius: 10, font: "600 15px var(--f-body)", width: "100%" } as const;

/** Admin seat changes for one built round. Plain forms, one per change. */
export function SeatEditor({ leagueSessionId: leagueSessionId, roundId, layout, name, subs, waiting }: {
  leagueSessionId: string; roundId: string; layout: Layout; name: (id: string) => string;
  subs: Person[]; waiting: Person[];
}) {
  const E = L.seating.edit;
  const seats = layout.flatMap((t) => WINDS.filter((w) => t.seats[w]).map((w) => ({
    value: `${t.table}${w}`, label: seatAsString(t.table, w, name(t.seats[w]!)), full: t.size === 4 || WINDS.filter((x) => t.seats[x]).length === 4,
  })));
  const threes = layout.filter((t) => WINDS.filter((w) => t.seats[w]).length === 3);
  const hidden = (kind: string) => (
    <>
      <input type="hidden" name="session" value={leagueSessionId} />
      <input type="hidden" name="round_id" value={roundId} />
      <input type="hidden" name="kind" value={kind} />
    </>
  );
  const SeatSelect = ({ field, label, only }: { field: string; label: string; only?: (s: typeof seats[number]) => boolean }) => (
    <label>{label}
      <select name={field} required style={selectStyle} defaultValue="">
        <option value="" disabled>{E.seat}…</option>
        {seats.filter(only ?? (() => true)).map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
      </select>
    </label>
  );

  return (
    <details className="card" style={{ padding: 0 }}>
      <summary style={{ padding: "16px 20px", fontWeight: 800, fontSize: 18, cursor: "pointer" }}>{E.title}</summary>
      <div style={{ padding: "0 20px 20px" }} className="stack">
        <p className="muted" style={{ margin: 0, fontSize: 14 }}>{E.help}</p>
        <div className="grid2">
          <form action={seatEditAction} className="stack" style={box}>
            {hidden("swap")}
            <h3>{E.swapTitle}</h3>
            <SeatSelect field="a" label={E.swapA} />
            <SeatSelect field="b" label={E.swapB} />
            <div><button className="btn small">{E.swap}</button></div>
          </form>

          <form action={seatEditAction} className="stack" style={box}>
            {hidden("sub")}
            <h3>{E.subTitle}</h3>
            <p className="muted" style={{ margin: 0, fontSize: 13 }}>{E.subHelp}</p>
            {subs.length === 0 ? <p className="muted" style={{ margin: 0 }}>{E.noSubs}</p> : <>
              <SeatSelect field="a" label={E.seat} />
              <label>{E.whichSub}
                <select name="member" required style={selectStyle} defaultValue="">
                  <option value="" disabled>{E.whichSub}…</option>
                  {subs.map((p) => <option key={p.id} value={p.id}>{p.name}{p.note ? ` (${p.note})` : ""}</option>)}
                </select>
              </label>
              <label style={{ flexDirection: "row", alignItems: "center", fontWeight: 600 }}><input type="checkbox" name="mark_out" defaultChecked /> {E.markOut}</label>
              <div><button className="btn small">{E.putIn}</button></div>
            </>}
          </form>

          <form action={seatEditAction} className="stack" style={box}>
            {hidden("remove")}
            <h3>{E.removeTitle}</h3>
            <p className="muted" style={{ margin: 0, fontSize: 13 }}>{E.removeHelp}</p>
            <SeatSelect field="a" label={E.seat} only={(s) => s.full} />
            <label style={{ flexDirection: "row", alignItems: "center", fontWeight: 600 }}><input type="checkbox" name="mark_out" defaultChecked /> {E.markOut}</label>
            <div><button className="btn small danger">{E.remove}</button></div>
          </form>

          <form action={seatEditAction} className="stack" style={box}>
            {hidden("add")}
            <h3>{E.addTitle}</h3>
            <p className="muted" style={{ margin: 0, fontSize: 13 }}>{E.addHelp}</p>
            {waiting.length === 0 ? <p className="muted" style={{ margin: 0 }}>{E.nobodyWaiting}</p>
              : threes.length === 0 ? <p className="muted" style={{ margin: 0 }}>{E.noThrees}</p> : <>
                <label>{E.who}
                  <select name="member" required style={selectStyle} defaultValue="">
                    <option value="" disabled>{E.who}…</option>
                    {waiting.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                  </select>
                </label>
                <label>{E.table}
                  <select name="table" required style={selectStyle} defaultValue="">
                    <option value="" disabled>{E.table}…</option>
                    {threes.map((t) => <option key={t.table} value={t.table}>{L.seating.table(t.table)}</option>)}
                  </select>
                </label>
                <div><button className="btn small">{E.add}</button></div>
              </>}
          </form>
        </div>
      </div>
    </details>
  );
}

const box = { border: "1px solid var(--c-line)", borderRadius: 14, padding: 16, gap: 10 } as const;
