// Standings CSV. Pure functions, no database (tested in lib/export-csv.test.ts).
// Columns (CLAUDE.md): season rank, season totals, each night's points, this night's round scores.
import { L } from "./labels.ts";
import { rankLabel, type Standing } from "./standings.ts";

type Cell = string | number;

/** One CSV cell. Text that a spreadsheet would run as a formula (=, +, -, @) is made safe. */
export function csvCell(v: Cell): string {
  if (typeof v === "number") return String(v);
  let s = v;
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export const toCsv = (rows: Cell[][]) => rows.map((r) => r.map(csvCell).join(",")).join("\r\n") + "\r\n";

export function standingsCsv(o: {
  /** Season standings through this night (best first). */
  season: Standing[];
  /** Night number -> member -> points that night. */
  nights: { number: number; points: Map<string, number> }[];
  /** This night's rounds: round number -> member -> points. */
  thisNight: number;
  rounds: { number: number; points: Map<string, number> }[];
}): string {
  const E = L.export;
  const nights = [...o.nights].sort((a, b) => a.number - b.number);
  const rounds = [...o.rounds].sort((a, b) => a.number - b.number);
  const header: Cell[] = [
    E.rank, E.player, E.seasonTotal(o.thisNight), E.mahjongs, E.throwIns,
    ...nights.map((n) => E.night(n.number)),
    ...rounds.map((r) => E.round(o.thisNight, r.number)),
    E.nightTotal(o.thisNight),
  ];
  const rows = o.season.map((s) => {
    const roundPts = rounds.map((r) => r.points.get(s.member) ?? 0);
    return [
      rankLabel(s), s.name, s.points, s.mahjongs, s.throwIns,
      ...nights.map((n) => n.points.get(s.member) ?? 0),
      ...roundPts,
      roundPts.reduce((a, b) => a + b, 0),
    ];
  });
  return toCsv([header, ...rows]);
}
