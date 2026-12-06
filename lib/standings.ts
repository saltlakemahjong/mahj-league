// Standings. Pure functions, no database (tested in lib/standings.test.ts).
// Standings are always worked out from the games, never stored, so a correction
// or a rule change recalculates everything.
//
// Rules (from CLAUDE.md):
// - Each round, a player's best N games count (default best 3 of 4).
// - Session = sum of its rounds. Season = sum of sessions.
// - Only confirmed games count. Scores go to the credited (registered) player.
// - Tie-breakers: most mahjongs in counted games, then fewest throw-ins in counted
//   games, then a shared rank shown as "T-2", listed alphabetically.
import type { Game } from "./games.ts";

export type StandingGame = Pick<Game, "status" | "answers" | "seats"> & { round_id: string };

export type Standing = {
  member: string; name: string;
  points: number; mahjongs: number; throwIns: number; games: number;
  rank: number; tied: boolean;
  /** Season standings with "drop lowest": the session left out of this player's total. */
  droppedSession?: string;
};

type Entry = { points: number; mahjong: boolean; throwIn: boolean };

/** Best games first; on equal points, a mahjong beats a non-mahjong, and a throw-in counts last. */
const better = (a: Entry, b: Entry) =>
  b.points - a.points || Number(b.mahjong) - Number(a.mahjong) || Number(a.throwIn) - Number(b.throwIn);

export function computeStandings(games: StandingGame[], opts: {
  counted: number;
  names: Map<string, string>;
  /** Only these people are listed (registered players; subs credit the player they sit in for). */
  registered: Set<string>;
  /** Also list these people with 0 (e.g. everyone seated this session). */
  include?: Iterable<string>;
}): Standing[] {
  const perRound = new Map<string, Entry[]>(); // `${member}|${round}` -> entries
  const people = new Set<string>(opts.include ?? []);
  for (const g of games) {
    for (const s of g.seats) people.add(s.credited);
    if (g.status !== "confirmed") continue;
    const winner = g.answers.outcome === "mahjong" ? g.answers.winner : null;
    const thrower = g.answers.outcome === "mahjong" ? g.answers.thrower : null;
    for (const s of g.seats) {
      const key = `${s.credited}|${g.round_id}`;
      const list = perRound.get(key) ?? [];
      list.push({ points: s.points, mahjong: s.wind === winner, throwIn: s.wind === thrower });
      perRound.set(key, list);
    }
  }

  const totals = new Map<string, Omit<Standing, "rank" | "tied">>();
  for (const id of people) {
    if (!opts.registered.has(id)) continue;
    totals.set(id, { member: id, name: opts.names.get(id) ?? "?", points: 0, mahjongs: 0, throwIns: 0, games: 0 });
  }
  for (const [key, entries] of perRound) {
    const t = totals.get(key.split("|")[0]);
    if (!t) continue;
    for (const e of [...entries].sort(better).slice(0, opts.counted)) {
      t.points += e.points; t.mahjongs += Number(e.mahjong); t.throwIns += Number(e.throwIn); t.games += 1;
    }
  }
  return rank([...totals.values()]);
}

export type StandingsMode = "total" | "drop_lowest";

/**
 * Season standings (CLAUDE.md "Season standings" league setting).
 * - total: every session adds up.
 * - drop_lowest: each player's lowest session is left out, exactly one session.
 *   Only sessions already played count; a played session the player missed (no sub) counts as 0.
 *   Only the counted sessions feed the total and the tie-breakers (mahjongs, throw-ins).
 *   Nothing is dropped until at least 2 sessions have been played.
 *   If two sessions tie for lowest, the one with fewer mahjongs (then more throw-ins, then earlier) is dropped.
 */
export function seasonStandings(games: StandingGame[], opts: Parameters<typeof computeStandings>[1] & {
  mode: StandingsMode;
  /** Which session a game belongs to. */
  sessionOf: (g: StandingGame) => string;
  /** Sessions already played, in order. Games in other sessions are ignored for drop lowest. */
  played: string[];
}): Standing[] {
  const all = computeStandings(games, opts);
  if (opts.mode !== "drop_lowest" || opts.played.length < 2) return all;
  const per = opts.played.map((id) => new Map(
    computeStandings(games.filter((g) => opts.sessionOf(g) === id), { ...opts, include: undefined }).map((s) => [s.member, s])));
  const zero = { points: 0, mahjongs: 0, throwIns: 0, games: 0 };
  const rows = all.map((r) => {
    const sessions = opts.played.map((id, i) => ({ id, i, ...(per[i].get(r.member) ?? zero) }));
    const drop = [...sessions].sort((a, b) =>
      a.points - b.points || a.mahjongs - b.mahjongs || b.throwIns - a.throwIns || a.i - b.i)[0];
    const kept = sessions.filter((s) => s !== drop);
    const sum = (k: "points" | "mahjongs" | "throwIns" | "games") => kept.reduce((n, s) => n + s[k], 0);
    return { member: r.member, name: r.name, points: sum("points"), mahjongs: sum("mahjongs"), throwIns: sum("throwIns"),
      games: sum("games"), droppedSession: drop.id };
  });
  return rank(rows);
}

const sameScore = (a: Pick<Standing, "points" | "mahjongs" | "throwIns">, b: typeof a) =>
  a.points === b.points && a.mahjongs === b.mahjongs && a.throwIns === b.throwIns;

function rank(rows: Omit<Standing, "rank" | "tied">[]): Standing[] {
  const sorted = [...rows].sort((a, b) =>
    b.points - a.points || b.mahjongs - a.mahjongs || a.throwIns - b.throwIns
    || a.name.localeCompare(b.name, undefined, { sensitivity: "base" }));
  return sorted.map((r, i) => {
    let first = i;
    while (first > 0 && sameScore(sorted[first - 1], r)) first--;
    const tied = (i > 0 && sameScore(sorted[i - 1], r)) || (i < sorted.length - 1 && sameScore(sorted[i + 1], r));
    return { ...r, rank: first + 1, tied };
  });
}

/** "1", "2", or "T-2" for a shared rank. */
export const rankLabel = (s: Pick<Standing, "rank" | "tied">) => (s.tied ? `T-${s.rank}` : String(s.rank));

/** Places moved up (+) or down (-) since `before`. null = new to the list, or nothing to compare with. */
export function movement(now: Standing[], before: Standing[] | null): Map<string, number | null> {
  const was = new Map((before ?? []).map((s) => [s.member, s.rank]));
  return new Map(now.map((s) => [s.member, before && was.has(s.member) ? was.get(s.member)! - s.rank : null]));
}

/** Best first, for ranked and seeded seating. */
export const rankingFrom = (rows: Standing[]) => rows.filter((r) => r.games > 0).map((r) => r.member);
