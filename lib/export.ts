// Loads a session's standings for the CSV download (columns built in lib/export-csv.ts).
import "server-only";
import { listMembers } from "./db";
import { listGames } from "./db-games";
import { gamesCounted, getLeagueSession, listRegistrations, listSeasonRounds, listSessions } from "./db-league";
import { standingsCsv } from "./export-csv";
import { computeStandings, seasonStandings, type StandingGame } from "./standings";

export async function leagueSessionCsv(orgId: string, leagueSessionId: string): Promise<{ csv: string; filename: string } | null> {
  const leagueSession = await getLeagueSession(orgId, leagueSessionId);
  if (!leagueSession) return null;
  const [members, regs, seasonRounds, leagueSessions] = await Promise.all([
    listMembers(orgId), listRegistrations(orgId, leagueSession.season_id), listSeasonRounds(orgId, leagueSession.season_id),
    listSessions(orgId, leagueSession.season_id),
  ]);
  const games = await listGames(orgId, seasonRounds.map((r) => r.id));
  const opts = {
    counted: gamesCounted(leagueSession.season), registered: new Set(regs),
    names: new Map(members.map((m) => [m.id, `${m.first_name} ${m.last_name}`.trim()])),
  };
  const leagueSessionOfRound = new Map(seasonRounds.map((r) => [r.id, r.session_id]));
  const leagueSessionNumber = new Map(leagueSessions.map((n) => [n.id, n.number]));
  const upTo = leagueSessions.filter((n) => n.number <= leagueSession.number);
  const pointsOf = (gs: StandingGame[]) => new Map(computeStandings(gs, opts).map((s) => [s.member, s.points]));

  const csv = standingsCsv({
    season: seasonStandings(games.filter((g) => (leagueSessionNumber.get(leagueSessionOfRound.get(g.round_id) ?? "") ?? Infinity) <= leagueSession.number), {
      ...opts, include: regs, // everyone in the season, even with 0
      mode: leagueSession.season.standings_mode ?? "total",
      sessionOf: (g) => leagueSessionOfRound.get(g.round_id) ?? "",
      played: upTo.filter((n) => n.status !== "scheduled").map((n) => n.id),
    }),
    leagueSessions: upTo.map((n) => ({ number: n.number, id: n.id, points: pointsOf(games.filter((g) => leagueSessionOfRound.get(g.round_id) === n.id)) })),
    thisLeagueSession: leagueSession.number,
    rounds: seasonRounds.filter((r) => r.session_id === leagueSession.id)
      .map((r) => ({ number: r.number, points: pointsOf(games.filter((g) => g.round_id === r.id)) })),
  });
  const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
  return { csv, filename: `${slug(leagueSession.league.name)}-${slug(leagueSession.season.name)}-session-${leagueSession.number}.csv` };
}
