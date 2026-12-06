// Standings CSV. Pure functions, no database (tested in lib/export-csv.test.ts).
// Columns (CLAUDE.md): season rank, season totals, each session's points, this session's round scores.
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
  /** Season standings through this session (best first). */
  season: Standing[];
  /** Session number -> member -> points that session. */
  leagueSessions: { number: number; points: Map<string, number>; id?: string }[];
  /** This session's rounds: round number -> member -> points. */
  thisLeagueSession: number;
  rounds: { number: number; points: Map<string, number> }[];
}): string {
  const E = L.export;
  const leagueSessions = [...o.leagueSessions].sort((a, b) => a.number - b.number);
  const rounds = [...o.rounds].sort((a, b) => a.number - b.number);
  const header: Cell[] = [
    E.rank, E.player, E.seasonTotal(o.thisLeagueSession), E.mahjongs, E.throwIns,
    ...leagueSessions.map((n) => E.leagueSession(n.number)),
    ...rounds.map((r) => E.round(o.thisLeagueSession, r.number)),
    E.leagueSessionTotal(o.thisLeagueSession),
  ];
  // "Total points minus lowest session": which session was left out of each player's total.
  const dropping = o.season.some((s) => s.droppedSession);
  if (dropping) header.push(E.dropped);
  const rows = o.season.map((s) => {
    const roundPts = rounds.map((r) => r.points.get(s.member) ?? 0);
    return [
      rankLabel(s), s.name, s.points, s.mahjongs, s.throwIns,
      ...leagueSessions.map((n) => n.points.get(s.member) ?? 0),
      ...roundPts,
      roundPts.reduce((a, b) => a + b, 0),
      ...(dropping ? [(() => {
        const n = leagueSessions.find((x) => x.id === s.droppedSession);
        return n ? E.leagueSession(n.number) : "";
      })()] : []),
    ];
  });
  return toCsv([header, ...rows]);
}
