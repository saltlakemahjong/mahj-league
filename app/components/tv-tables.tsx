import { L } from "@/lib/labels";
import { WINDS, type Layout } from "@/lib/seating";

const T = L.tvTables;

/** Columns and size for this many tables, so the whole room always fits (no scrolling, no pages). */
export function tableGrid(count: number): { cols: number; rows: number; size: "lg" | "md" | "sm" } {
  const cols = count <= 9 ? 3 : count <= 16 ? 4 : 5;
  const rows = Math.max(1, Math.ceil(count / cols));
  return { cols, rows, size: rows <= 3 && cols === 3 ? "lg" : rows <= 4 ? "md" : "sm" };
}

/**
 * TV, right half: every table in the posted round as a large white card, so players
 * can find their seat from across the room. A sub's seat says who they're playing for.
 */
export function TvTables({ round, layout, credited, names: fullNames, shortNames }: {
  round: number; layout: Layout; credited: Record<string, string>;
  names: Record<string, string>; /** "Alicia M.", used when the cards get small */ shortNames: Record<string, string>;
}) {
  const g = tableGrid(layout.length);
  const names = g.cols >= 4 ? shortNames : fullNames;
  return (
    <section className={`tv-tables tv-size-${g.size}`} aria-label={T.title(round)}>
      <h2>{T.title(round)} <span>{T.findYourName}</span></h2>
      <div className="tv-tables-grid" style={{ gridTemplateColumns: `repeat(${g.cols}, minmax(0, 1fr))`, gridTemplateRows: `repeat(${g.rows}, minmax(0, 1fr))` }}>
        {layout.map((t) => (
          <div key={t.table} className="tv-table">
            <div className="tv-table-num">{L.seating.table(t.table)}</div>
            {WINDS.filter((w) => t.seats[w]).map((w) => {
              const who = t.seats[w]!;
              const forWhom = credited[`${t.table}${w}`];
              return (
                <div key={w} className="tv-seat">
                  <span className="tv-wind" aria-label={L.seating.winds[w]}>{w}</span>
                  <span className="tv-seat-name">
                    {names[who] ?? "?"}
                    {forWhom && forWhom !== who && <span className="tv-sub-for"> {T.subFor(shortNames[forWhom] ?? "?")}</span>}
                  </span>
                </div>
              );
            })}
          </div>
        ))}
      </div>
    </section>
  );
}
