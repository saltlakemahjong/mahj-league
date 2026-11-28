import { L } from "@/lib/labels";
import type { Wind } from "@/lib/seating";

export type TableView = { table: number; size: 3 | 4; seats: { wind: Wind; name: string; sub?: boolean; note?: string }[] };

/** Room view: one card per table. Used by the seating page and the seating demo. */
export function TablesGrid({ tables }: { tables: TableView[] }) {
  return (
    <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(210px, 1fr))", gap: 12 }}>
      {tables.map((t) => (
        <div key={t.table} className="card" style={{ padding: 14, borderColor: t.size === 3 ? "var(--c-secondary)" : undefined }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", marginBottom: 8 }}>
            <strong style={{ fontFamily: "var(--f-heading)", fontSize: 18 }}>{L.seating.table(t.table)}</strong>
            {t.size === 3 && <span className="pill grey">3 players</span>}
          </div>
          {t.seats.map((s) => (
            <div key={s.wind} style={{ display: "flex", gap: 8, alignItems: "center", padding: "3px 0", fontSize: 15 }}>
              <span style={{ width: 22, fontWeight: 800, color: "var(--c-primary)" }} title={L.seating.winds[s.wind]}>{s.wind}</span>
              <span style={{ fontWeight: 700, flex: 1 }}>{s.name}</span>
              {s.sub && <span className="pill" style={{ fontSize: 11 }}>{L.seating.sub}</span>}
              {s.note && <span className="sub" style={{ fontSize: 12 }}>{s.note}</span>}
            </div>
          ))}
        </div>
      ))}
    </div>
  );
}
