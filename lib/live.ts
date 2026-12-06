// Everything the timer and standings screens need (Admin, phone, TV), loaded once.
import "server-only";
import { listMembers } from "./db";
import { listGames, type GameRow } from "./db-games";
import {
  gamesCounted, getLeagueSession, listSeasonRounds, listRegistrations, listRounds, listSessions, roundMinutes, type Round,
} from "./db-league";
import { WINDS } from "./seating";
import { computeStandings, movement, seasonStandings, type Standing } from "./standings";

export type Live = NonNullable<Awaited<ReturnType<typeof loadLive>>>;

/** Whose score each seat counts for, across these rounds. */
const creditedIn = (rounds: Round[]) => rounds.flatMap((r) =>
  r.layout.flatMap((t) => WINDS.filter((w) => t.seats[w]).map((w) => r.credited[`${t.table}${w}`] ?? t.seats[w]!)));

export async function loadLive(orgId: string, leagueSessionId: string) {
  const leagueSession = await getLeagueSession(orgId, leagueSessionId);
  if (!leagueSession) return null;
  const { league, season: settings } = leagueSession;
  // Season standings = the sessions of this season only.
  const [members, regs, rounds, leagueRounds, leagueSessions] = await Promise.all([
    listMembers(orgId), listRegistrations(orgId, settings.id), listRounds(orgId, leagueSessionId),
    listSeasonRounds(orgId, settings.id), listSessions(orgId, settings.id),
  ]);
  let games: GameRow[] = [];
  try {
    games = await listGames(orgId, leagueRounds.map((r) => r.id));
  } catch {
    // Scores aren't set up in the database yet.
  }

  const names = new Map(members.map((m) => [m.id, `${m.first_name} ${m.last_name}`.trim()]));
  // TV shows first name + last initial.
  const shortNames = new Map(members.map((m) => [m.id, `${m.first_name}${m.last_name ? ` ${m.last_name[0]}.` : ""}`]));
  const registered = new Set(regs);
  const counted = gamesCounted(settings);
  const opts = { counted, names, registered };

  const sessionOf = new Map(leagueRounds.map((r) => [r.id, r.session_id]));
  const numberOf = new Map(leagueSessions.map((s) => [s.id, s.number]));
  const sessionGames = games.filter((g) => sessionOf.get(g.round_id) === leagueSessionId);
  const current = rounds.filter((r) => r.status === "published").at(-1) ?? rounds.at(-1) ?? null;

  const leagueSessionStandings = computeStandings(sessionGames, { ...opts, include: creditedIn(rounds) });
  // Scores entered but not confirmed yet (tablemates haven't tapped "Looks right", or it's flagged).
  // Shown as "waiting" so nothing looks lost; they join the standings once confirmed.
  const waiting = sessionGames.filter((g) => g.status === "submitted" || g.status === "review" || g.status === "disputed");
  const ifConfirmed = computeStandings(sessionGames.map((g) => (waiting.includes(g) ? { ...g, status: "confirmed" as const } : g)),
    { ...opts, include: creditedIn(rounds) });
  const confirmedPts = new Map(leagueSessionStandings.map((s) => [s.member, s.points]));
  const leagueSessionWaiting = new Map(ifConfirmed.map((s) => [s.member, s.points - (confirmedPts.get(s.member) ?? 0)]));
  const earlierRounds = current ? rounds.filter((r) => r.number < current.number) : [];
  const leagueSessionBefore = earlierRounds.length
    ? computeStandings(sessionGames.filter((g) => earlierRounds.some((r) => r.id === g.round_id)), { ...opts, include: creditedIn(earlierRounds) })
    : null;

  // Season = this session and every one before it.
  const upTo = (n: number) => games.filter((g) => (numberOf.get(sessionOf.get(g.round_id) ?? "") ?? Infinity) <= n);
  // Season standings setting: total points, or total minus each player's lowest played session.
  const seasonOpts = (n: number) => ({
    ...opts, mode: settings.standings_mode ?? "total" as const,
    sessionOf: (g: { round_id: string }) => sessionOf.get(g.round_id) ?? "",
    played: leagueSessions.filter((s) => s.number <= n && s.status !== "scheduled").map((s) => s.id),
  });
  const season = seasonStandings(upTo(leagueSession.number), { ...seasonOpts(leagueSession.number), include: leagueSessionStandings.map((s) => s.member) });
  const seasonBefore = leagueSessions.some((s) => s.number < leagueSession.number) ? seasonStandings(upTo(leagueSession.number - 1), seasonOpts(leagueSession.number - 1)) : null;

  return {
    leagueSession: leagueSession, league, rounds, current, names, shortNames, counted,
    minutes: roundMinutes(settings),
    leagueSessionStandings: leagueSessionStandings, leagueSessionMoves: movement(leagueSessionStandings, leagueSessionBefore), leagueSessionWaiting: leagueSessionWaiting, waitingGames: waiting.length,
    season, seasonMoves: movement(season, seasonBefore),
    /** Server clock at load time. Screens count down from this so they all agree. */
    serverNow: Date.now(),
  };
}

/** Plain rows for client components (Maps don't cross to the browser). */
export const boardRows = (rows: Standing[], moves: Map<string, number | null>, names: Map<string, string>,
  waiting?: Map<string, number>) =>
  rows.map((r) => ({ ...r, name: names.get(r.member) ?? r.name, move: moves.get(r.member) ?? null, waiting: waiting?.get(r.member) ?? 0 }));
export type BoardRow = ReturnType<typeof boardRows>[number];
