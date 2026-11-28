// Everything the timer and standings screens need (Admin, phone, TV), loaded once.
import "server-only";
import { listMembers } from "./db";
import { listGames, type GameRow } from "./db-games";
import {
  gamesCounted, getSession, listSeasonRounds, listRegistrations, listRounds, listSessions, roundMinutes, type Round,
} from "./db-league";
import { WINDS } from "./seating";
import { computeStandings, movement, type Standing } from "./standings";

export type Live = NonNullable<Awaited<ReturnType<typeof loadLive>>>;

/** Whose score each seat counts for, across these rounds. */
const creditedIn = (rounds: Round[]) => rounds.flatMap((r) =>
  r.layout.flatMap((t) => WINDS.filter((w) => t.seats[w]).map((w) => r.credited[`${t.table}${w}`] ?? t.seats[w]!)));

export async function loadLive(orgId: string, sessionId: string) {
  const session = await getSession(orgId, sessionId);
  if (!session) return null;
  const { league, season: settings } = session;
  // Season standings = the nights of this season only.
  const [members, regs, rounds, leagueRounds, sessions] = await Promise.all([
    listMembers(orgId), listRegistrations(orgId, settings.id), listRounds(orgId, sessionId),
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
  const numberOf = new Map(sessions.map((s) => [s.id, s.number]));
  const sessionGames = games.filter((g) => sessionOf.get(g.round_id) === sessionId);
  const current = rounds.filter((r) => r.status === "published").at(-1) ?? rounds.at(-1) ?? null;

  const tonight = computeStandings(sessionGames, { ...opts, include: creditedIn(rounds) });
  // Scores entered but not confirmed yet (tablemates haven't tapped "Looks right", or it's flagged).
  // Shown as "waiting" so nothing looks lost; they join the standings once confirmed.
  const waiting = sessionGames.filter((g) => g.status === "submitted" || g.status === "review" || g.status === "disputed");
  const ifConfirmed = computeStandings(sessionGames.map((g) => (waiting.includes(g) ? { ...g, status: "confirmed" as const } : g)),
    { ...opts, include: creditedIn(rounds) });
  const confirmedPts = new Map(tonight.map((s) => [s.member, s.points]));
  const tonightWaiting = new Map(ifConfirmed.map((s) => [s.member, s.points - (confirmedPts.get(s.member) ?? 0)]));
  const earlierRounds = current ? rounds.filter((r) => r.number < current.number) : [];
  const tonightBefore = earlierRounds.length
    ? computeStandings(sessionGames.filter((g) => earlierRounds.some((r) => r.id === g.round_id)), { ...opts, include: creditedIn(earlierRounds) })
    : null;

  // Season = this session and every one before it.
  const upTo = (n: number) => games.filter((g) => (numberOf.get(sessionOf.get(g.round_id) ?? "") ?? Infinity) <= n);
  const season = computeStandings(upTo(session.number), { ...opts, include: tonight.map((s) => s.member) });
  const seasonBefore = sessions.some((s) => s.number < session.number) ? computeStandings(upTo(session.number - 1), opts) : null;

  return {
    session, league, rounds, current, names, shortNames, counted,
    minutes: roundMinutes(settings),
    tonight, tonightMoves: movement(tonight, tonightBefore), tonightWaiting, waitingGames: waiting.length,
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
