import { L } from "@/lib/labels";
import { WINDS, type Layout } from "@/lib/seating";

const T = L.tvTables;

/**
 * TV: every table in the posted round, so players can find their seat.
 * A sub's seat says who they're playing for.
 */
export function TvTables({ round, layout, credited, names: fullNames, shortNames }: {
  round: number; layout: Layout; credited: Record<string, string>;
  names: Record<string, string>; /** "Alicia M.", used when the room is big */ shortNames: Record<string, string>;
}) {
  if (!layout.length) return null;
  // More tables = more columns, so the whole room fits on one screen.
  // At 4 columns, full names get cut off, so switch to first name + last initial.
  const cols = layout.length <= 4 ? 2 : layout.length <= 9 ? 3 : 4;
  const names = cols === 4 ? shortNames : fullNames;
  return (
    <section className="tv-tables" aria-label={T.title(round)}>
      <h2>{T.title(round)} <span>{T.findYourName}</span></h2>
      <div className="tv-tables-grid" style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }}>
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
                    {forWhom && forWhom !== who && <span className="tv-sub-for">{T.subFor(names[forWhom] ?? "?")}</span>}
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
