// Everything a session screen needs, loaded once, plus the "who gets seated" rules.
import "server-only";
import { listMembers, type MemberWithRoles } from "./db";
import {
  getSession, listAttendance, listRegistrations, listRounds, type Attendance, type Round,
} from "./db-league";
import { buildSeating, pairsFrom, seatedIds, type Method, type SeatingResult } from "./seating";

export type Tonight = NonNullable<Awaited<ReturnType<typeof loadTonight>>>;

export async function loadTonight(orgId: string, sessionId: string) {
  const session = await getSession(orgId, sessionId);
  if (!session) return null;
  const [members, regs, attendance, rounds] = await Promise.all([
    listMembers(orgId), listRegistrations(orgId, session.season_id), listAttendance(orgId, sessionId), listRounds(orgId, sessionId),
  ]);
  const registered = new Set(regs);
  const byId = new Map(members.map((m) => [m.id, m]));
  const att = new Map(attendance.map((a) => [a.member_id, a]));
  const active = members.filter((m) => m.is_active);
  // Players = registered in this season. Subs = the club's sub pool, not registered here.
  const players = active.filter((m) => registered.has(m.id));
  const subs = active.filter((m) => !registered.has(m.id) && m.roles.includes("sub"));
  return { session, members, byId, registered, att, players, subs, rounds };
}

const arrived = (att: Map<string, Attendance>) => (a: MemberWithRoles, b: MemberWithRoles) =>
  (att.get(a.id)?.checked_in_at ?? "").localeCompare(att.get(b.id)?.checked_in_at ?? "");

export function hereIds(t: Tonight) {
  const isHere = (m: MemberWithRoles) => t.att.get(m.id)?.status === "here";
  const earlier = new Set(t.rounds.flatMap((r) => seatedIds(r.layout)));
  const players = t.players.filter(isHere).sort(arrived(t.att)).map((m) => m.id);
  // Subs who already played tonight keep their spot; then first come, first seated.
  const subs = t.subs.filter(isHere).sort(arrived(t.att)).map((m) => m.id)
    .sort((a, b) => Number(earlier.has(b)) - Number(earlier.has(a)));
  return { players, subs };
}

export function defaultMethod(t: Tonight, roundNumber: number): Method {
  return roundNumber === 1 ? t.session.season.round1_method : t.session.season.seating_method;
}

/** `ranking` = best first (from lib/standings.ts), used by ranked and seeded seating. */
export function seatRound(t: Tonight, roundNumber: number, method: Method, ranking: string[] = []): SeatingResult {
  const { players, subs } = hereIds(t);
  const before = t.rounds.filter((r) => r.number < roundNumber);
  const previous = before.at(-1)?.layout;
  const r = buildSeating({
    method, players, subs, previous,
    ranking,
    metBefore: pairsFrom(before.map((x) => x.layout)),
    avoidRepeats: t.session.season.avoid_repeats,
  });
  return r;
}

/** Differences between a built round and who is here now. */
export function roundWarnings(t: Tonight, round: Round) {
  const seated = seatedIds(round.layout);
  const { players, subs } = hereIds(t);
  const absent = seated.filter((id) => t.att.get(id)?.status !== "here");
  const unseated = players.filter((id) => !seated.includes(id));
  const unseatedSubs = subs.filter((id) => !seated.includes(id));
  return { absent, unseated, unseatedSubs };
}

export const fullName = (m?: { first_name: string; last_name: string }) => (m ? `${m.first_name} ${m.last_name}`.trim() : "?");
