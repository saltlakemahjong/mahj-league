// Loads a night's standings for the CSV download (columns built in lib/export-csv.ts).
import "server-only";
import { listMembers } from "./db";
import { listGames } from "./db-games";
import { gamesCounted, getSession, listRegistrations, listSeasonRounds, listSessions } from "./db-league";
import { standingsCsv } from "./export-csv";
import { computeStandings, type StandingGame } from "./standings";

export async function nightCsv(orgId: string, sessionId: string): Promise<{ csv: string; filename: string } | null> {
  const session = await getSession(orgId, sessionId);
  if (!session) return null;
  const [members, regs, seasonRounds, nights] = await Promise.all([
    listMembers(orgId), listRegistrations(orgId, session.season_id), listSeasonRounds(orgId, session.season_id),
    listSessions(orgId, session.season_id),
  ]);
  const games = await listGames(orgId, seasonRounds.map((r) => r.id));
  const opts = {
    counted: gamesCounted(session.season), registered: new Set(regs),
    names: new Map(members.map((m) => [m.id, `${m.first_name} ${m.last_name}`.trim()])),
  };
  const nightOfRound = new Map(seasonRounds.map((r) => [r.id, r.session_id]));
  const nightNumber = new Map(nights.map((n) => [n.id, n.number]));
  const upTo = nights.filter((n) => n.number <= session.number);
  const pointsOf = (gs: StandingGame[]) => new Map(computeStandings(gs, opts).map((s) => [s.member, s.points]));

  const csv = standingsCsv({
    season: computeStandings(games.filter((g) => (nightNumber.get(nightOfRound.get(g.round_id) ?? "") ?? Infinity) <= session.number), {
      ...opts, include: regs, // everyone in the season, even with 0
    }),
    nights: upTo.map((n) => ({ number: n.number, points: pointsOf(games.filter((g) => nightOfRound.get(g.round_id) === n.id)) })),
    thisNight: session.number,
    rounds: seasonRounds.filter((r) => r.session_id === session.id)
      .map((r) => ({ number: r.number, points: pointsOf(games.filter((g) => g.round_id === r.id)) })),
  });
  const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
  return { csv, filename: `${slug(session.league.name)}-${slug(session.season.name)}-night-${session.number}.csv` };
}
