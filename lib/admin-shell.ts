// What the Admin console's session band and "This session" menu need: every open session
// (check-in or playing) with its current round, timer and the counts that need the Admin.
// Read-only: no new tables, no writes beyond what listGames already does (auto-confirm).

import "server-only";
import { listGames } from "./db-games";
import { listRounds, openSessions, roundMinutes, roundsFor } from "./db-league";
import { listRequests } from "./db-subs";
import { leagueSessionPlace } from "./season-plan";
import type { TimerState } from "./timer";

export type OpenLeagueSession = {
  id: string; number: number; date: string; status: "check_in" | "live";
  league: string; season: string; leagueSessionsTotal: number; roundsTotal: number; minutes: number | null;
  /** This session's start time ("18:30:00") and location, falling back to the season's. */
  startTime: string | null; location: string | null;
  /** Latest round that has tables (published first), or null before Round 1 is built. */
  round: { number: number; timer: TimerState } | null;
  subRequests: number; disputes: number;
};

export async function loadOpenLeagueSessions(orgId: string): Promise<OpenLeagueSession[]> {
  const leagueSessions = await openSessions(orgId);
  if (!leagueSessions.length) return [];
  const rounds = await Promise.all(leagueSessions.map((n) => listRounds(orgId, n.id)));

  let requests: { session_id: string }[] = [];
  try {
    requests = await listRequests(orgId, { leagueSessionIds: leagueSessions.map((n) => n.id), status: ["pending"] });
  } catch {
    // Subs aren't set up in the database yet.
  }
  let games: { round_id: string; status: string }[] = [];
  try {
    games = await listGames(orgId, rounds.flat().map((r) => r.id));
  } catch {
    // Scores aren't set up in the database yet.
  }

  return leagueSessions.map((n, i) => {
    const rs = rounds[i];
    const current = rs.filter((r) => r.status === "published").at(-1) ?? rs.at(-1) ?? null;
    const ids = new Set(rs.map((r) => r.id));
    return {
      id: n.id, number: n.number, date: n.date, status: n.status as OpenLeagueSession["status"],
      league: n.league.name, season: n.season.name,
      startTime: leagueSessionPlace(n, n.season).start_time, location: leagueSessionPlace(n, n.season).location,
      leagueSessionsTotal: Math.max(n.season.nights_count ?? 0, n.number),
      roundsTotal: roundsFor(n), minutes: roundMinutes(n.season),
      round: current ? { number: current.number, timer: current.timer } : null,
      subRequests: requests.filter((r) => r.session_id === n.id).length,
      disputes: games.filter((g) => ids.has(g.round_id) && g.status === "disputed").length,
    };
  });
}
