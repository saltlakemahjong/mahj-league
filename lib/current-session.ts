// Everything a session screen needs, loaded once, plus the "who gets seated" rules.
import "server-only";
import { listMembers, type MemberWithRoles } from "./db";
import {
  getLeagueSession, listAttendance, listRegistrations, listRounds, type Attendance, type Round,
} from "./db-league";
import { listAssignments } from "./db-subs";
import { buildSeating, pairsFrom, seatedIds, type Method, type SeatingResult } from "./seating";
import { allStandIns, applyStandIns } from "./subs";
import { listLevels } from "./db-levels";
import { levelRanks } from "./levels";

export type CurrentLeagueSession = NonNullable<Awaited<ReturnType<typeof loadCurrentLeagueSession>>>;

export async function loadCurrentLeagueSession(orgId: string, leagueSessionId: string) {
  const leagueSession = await getLeagueSession(orgId, leagueSessionId);
  if (!leagueSession) return null;
  const [members, regs, attendance, rounds, bookings, levels] = await Promise.all([
    listMembers(orgId), listRegistrations(orgId, leagueSession.season_id), listAttendance(orgId, leagueSessionId), listRounds(orgId, leagueSessionId),
    listAssignments(orgId, [leagueSessionId]), // booked subs (empty until migration 0009 is run)
    listLevels(orgId).catch(() => []), // Player levels (empty until migration 0015 is run)
  ]);
  const registered = new Set(regs);
  const byId = new Map(members.map((m) => [m.id, m]));
  const att = new Map(attendance.map((a) => [a.member_id, a]));
  const active = members.filter((m) => m.is_active);
  // Players = registered in this season. Subs = the club's sub pool, not registered here.
  const players = active.filter((m) => registered.has(m.id));
  const subs = active.filter((m) => !registered.has(m.id) && m.roles.includes("sub"));
  return { leagueSession: leagueSession, members, byId, registered, att, players, subs, rounds, bookings, levels };
}

const arrived = (att: Map<string, Attendance>) => (a: MemberWithRoles, b: MemberWithRoles) =>
  (att.get(a.id)?.checked_in_at ?? "").localeCompare(att.get(b.id)?.checked_in_at ?? "");

export function hereIds(t: CurrentLeagueSession) {
  const isHere = (m: MemberWithRoles) => t.att.get(m.id)?.status === "here";
  const earlier = new Set(t.rounds.flatMap((r) => seatedIds(r.layout)));
  const players = t.players.filter(isHere).sort(arrived(t.att)).map((m) => m.id);
  // Subs who already played this session keep their spot; then first come, first seated.
  const subs = t.subs.filter(isHere).sort(arrived(t.att)).map((m) => m.id)
    .sort((a, b) => Number(earlier.has(b)) - Number(earlier.has(a)));
  return { players, subs };
}

export function defaultMethod(t: CurrentLeagueSession, roundNumber: number): Method {
  return roundNumber === 1 ? t.leagueSession.season.round1_method : t.leagueSession.season.seating_method;
}

/**
 * Subs who play in a player's place this round: player -> sub (lib/subs.ts).
 * Booked subs, plus a sub the Admin put in a seat earlier this session while that player is still out.
 */
export const standIns = (t: CurrentLeagueSession, roundNumber: number) =>
  allStandIns(t.bookings, t.rounds, roundNumber, (id) => t.att.get(id)?.status === "here");

/** `ranking` = best first (from lib/standings.ts), used by ranked and seeded seating. */
export function seatRound(t: CurrentLeagueSession, roundNumber: number, method: Method, ranking: string[] = []): SeatingResult {
  const before = t.rounds.filter((r) => r.number < roundNumber);
  // A booked sub takes their player's place (and moves exactly as the player would have).
  const { players, subs, previous, ranking: order } = applyStandIns(
    { ...hereIds(t), previous: before.at(-1)?.layout, ranking }, standIns(t, roundNumber));
  const r = buildSeating({
    method, players, subs, previous,
    ranking: order,
    levels: levelRanks(t.members, t.levels),
    metBefore: pairsFrom(before.map((x) => x.layout)),
    avoidRepeats: t.leagueSession.season.avoid_repeats,
  });
  return r;
}

/**
 * People with no level who would be seated in this round ("By skill level" seats them last):
 * checked-in players in check-in order, then the subs who'd be brought in (same rules as building).
 */
export function noLevelSeated(t: CurrentLeagueSession, roundNumber: number): { id: string; sub: boolean }[] {
  const ranks = levelRanks(t.members, t.levels);
  const r = seatRound(t, roundNumber, "skill");
  const players = hereIds(t).players;
  const seated = r.ok ? seatedIds(r.layout) : players;
  const order = [...players.filter((id) => seated.includes(id)), ...seated.filter((id) => !players.includes(id))];
  return order.filter((id) => !ranks.has(id)).map((id) => ({ id, sub: !t.registered.has(id) }));
}

/** Differences between a built round and who is here now. */
export function roundWarnings(t: CurrentLeagueSession, round: Round) {
  const seated = seatedIds(round.layout);
  const { players, subs } = hereIds(t);
  const absent = seated.filter((id) => t.att.get(id)?.status !== "here");
  const subbedOut = standIns(t, round.number); // their booked sub plays instead
  const unseated = players.filter((id) => !seated.includes(id) && !subbedOut.has(id));
  const unseatedSubs = subs.filter((id) => !seated.includes(id));
  // 3-player tables are off for the season and the Admin hasn't said "use one this session":
  // the round can't start until they add subs or choose to use the 3-player table(s).
  const threeTables = round.layout.filter((tb) => tb.size === 3).map((tb) => tb.table);
  const needsThreeOk = threeTables.length > 0 && !t.leagueSession.season.allow_three_player && !t.leagueSession.three_player_ok;
  return { absent, unseated, unseatedSubs, threeTables: needsThreeOk ? threeTables : [] };
}

export const fullName = (m?: { first_name: string; last_name: string }) => (m ? `${m.first_name} ${m.last_name}`.trim() : "?");
