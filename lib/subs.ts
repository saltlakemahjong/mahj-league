// Sub rules. Pure functions, no database (tested in lib/subs.test.ts).
//
// Rules (from CLAUDE.md):
// - The sub pool belongs to the club (members with the Sub role).
// - A player asks for a sub for a session (whole session, or the rest of it from a round),
//   optionally naming one. The Admin approves, declines, or assigns someone else.
// - A booked sub plays in the player's place; scores credit the registered player,
//   and each seat records who actually played.
import type { Layout } from "./seating.ts";
import { WINDS } from "./seating.ts";

/** subFor[session][player] = { sub, fromRound }, for one session. */
export type Booking = { player: string; sub: string; from_round: number };

/**
 * Bookings that apply to this round: player -> sub.
 * Only when the sub is checked in (an absent sub can't be seated).
 */
export function standInsFor(bookings: Booking[], round: number, isHere: (id: string) => boolean): Map<string, string> {
  const map = new Map<string, string>();
  for (const b of bookings) {
    if (b.from_round <= round && isHere(b.sub)) map.set(b.player, b.sub);
  }
  return map;
}

/**
 * Subs the Admin put in a player's seat earlier this session keep playing for that player
 * in later rounds, while the player is away (marked out). player -> sub.
 * Bookings win: a sub booked for someone else this round isn't carried over.
 */
export function carriedOver(rounds: { number: number; layout: Layout; credited: Record<string, string> }[],
  round: number, isHere: (id: string) => boolean, booked: Map<string, string> = new Map()): Map<string, string> {
  const map = new Map<string, string>();
  for (const r of [...rounds].filter((x) => x.number < round).sort((a, b) => a.number - b.number)) {
    for (const t of r.layout) for (const w of WINDS) {
      const sub = t.seats[w], player = r.credited[`${t.table}${w}`];
      if (sub && player) map.set(player, sub);
    }
  }
  const bookedSubs = new Set(booked.values());
  for (const [player, sub] of map) {
    if (!isHere(sub) || isHere(player) || booked.has(player) || bookedSubs.has(sub)) map.delete(player);
  }
  return map;
}

/** Everyone who plays in a player's place this round: bookings, then subs carried over from earlier rounds. */
export function allStandIns(bookings: Booking[], rounds: Parameters<typeof carriedOver>[0], round: number,
  isHere: (id: string) => boolean): Map<string, string> {
  const booked = standInsFor(bookings, round, isHere);
  return new Map([...booked, ...carriedOver(rounds, round, isHere, booked)]);
}

/**
 * Puts each booked sub in their player's place before seating:
 * - the sub joins the players (taking the player's spot in the order), the player doesn't play;
 * - the sub leaves the spare-subs list;
 * - in last round's tables and the ranking, the player is swapped for the sub,
 *   so rotation and ranked seating move the sub exactly as the player would have moved.
 */
export function applyStandIns(input: { players: string[]; subs: string[]; previous?: Layout; ranking: string[] },
  standIns: Map<string, string>) {
  if (!standIns.size) return input;
  const swap = (id: string) => standIns.get(id) ?? id;
  const bookedSubs = new Set(standIns.values());
  const players = input.players.filter((id) => !bookedSubs.has(id)).map(swap);
  for (const [player, sub] of standIns) if (!players.includes(sub) && !input.players.includes(player)) players.push(sub);
  // A booked sub who also had their own seat last round takes their player's seat instead,
  // so their own old seat is cleared (otherwise they'd be seated twice). Someone else fills it.
  const seatedBefore = new Set(input.previous?.flatMap((t) => WINDS.map((w) => t.seats[w]).filter(Boolean)) ?? []);
  const leavesOwnSeat = new Set([...standIns].filter(([player]) => seatedBefore.has(player)).map(([, sub]) => sub));
  return {
    players,
    subs: input.subs.filter((id) => !bookedSubs.has(id)),
    previous: input.previous?.map((t) => ({
      ...t,
      seats: Object.fromEntries(WINDS.filter((w) => t.seats[w] && !leavesOwnSeat.has(t.seats[w]!)).map((w) => [w, swap(t.seats[w]!)])),
    })),
    ranking: input.ranking.map(swap),
  };
}

export type Availability = "yes" | "no" | "none";

/** How a sub shows in the Admin's "choose a sub" list for one session. Can play first, then not answered, then can't. */
export function rankSubs<T extends { id: string; name: string }>(subs: T[], avail: Map<string, boolean>, booked: Set<string>) {
  const state = (id: string): Availability => (avail.has(id) ? (avail.get(id) ? "yes" : "no") : "none");
  const order: Record<Availability, number> = { yes: 0, none: 1, no: 2 };
  return subs
    .map((s) => ({ ...s, availability: state(s.id), booked: booked.has(s.id) }))
    .sort((a, b) => Number(a.booked) - Number(b.booked) || order[a.availability] - order[b.availability] || a.name.localeCompare(b.name));
}

/** Rounds a player can still ask a sub for this session: from the round after the latest one built, up to the last. */
export function roundsLeft(roundsPerLeagueSession: number, roundsBuilt: number): number[] {
  const first = Math.max(1, roundsBuilt + 1);
  return Array.from({ length: Math.max(0, roundsPerLeagueSession - first + 1) }, (_, i) => first + i);
}
