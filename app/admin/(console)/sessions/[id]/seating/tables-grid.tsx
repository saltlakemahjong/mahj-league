import { L } from "@/lib/labels";
import type { Wind } from "@/lib/seating";

export type TableView = { table: number; size: 3 | 4; seats: { wind: Wind; name: string; sub?: boolean; note?: string }[] };

/** Room view: one card per table. Used by the seating page and the seating demo. */
export function TablesGrid({ tables }: { tables: TableView[] }) {
  return (
    <div className="tables">
      {tables.map((t) => (
        <div key={t.table} className={`tcard${t.size === 3 ? " three" : ""}`}>
          <h3>
            {L.seating.table(t.table)}
            {t.size === 3 && <span className="pill grey">3 players</span>}
          </h3>
          {t.seats.map((s) => (
            <div key={s.wind} className="sbtn">
              <span className="wd" title={L.seating.winds[s.wind]}>{s.wind}</span>
              <span>
                {s.name}
                {s.note && <span className="sb-note">{s.note}</span>}
              </span>
              {s.sub && <span className="pill info" style={{ marginLeft: "auto" }}>{L.seating.sub}</span>}
            </div>
          ))}
        </div>
      ))}
    </div>
  );
}
