// Admin changes to a built round: swap, put a sub in, remove, add a late arrival.
// Pure functions (tested in lib/seat-edits.test.ts). The page saves the result.
import { WINDS, type Layout, type Wind } from "./seating.ts";

/** credited: seat key "3E" -> registered player the seat scores for, when someone else is playing it. */
export type RoundSeats = { layout: Layout; credited: Record<string, string> };
export type SeatRef = { table: number; wind: Wind };
export type EditResult = { ok: true; seats: RoundSeats } | { ok: false; error: string };

export const seatKey = (s: SeatRef) => `${s.table}${s.wind}`;
export const parseSeat = (v: string): SeatRef | null => {
  const m = /^(\d+)([ESWN])$/.exec(v);
  return m ? { table: Number(m[1]), wind: m[2] as Wind } : null;
};

const copy = (s: RoundSeats): RoundSeats => ({
  layout: s.layout.map((t) => ({ ...t, seats: { ...t.seats } })),
  credited: { ...s.credited },
});
const count = (t: Layout[number]) => WINDS.filter((w) => t.seats[w]).length;

/** Moves both people (and whose score each seat counts for). */
export function swapSeats(s: RoundSeats, a: SeatRef, b: SeatRef): EditResult {
  const n = copy(s);
  const ta = n.layout.find((t) => t.table === a.table), tb = n.layout.find((t) => t.table === b.table);
  if (!ta?.seats[a.wind] || !tb?.seats[b.wind]) return { ok: false, error: "Pick two seats that have someone in them." };
  if (seatKey(a) === seatKey(b)) return { ok: false, error: "Pick two different seats." };
  [ta.seats[a.wind], tb.seats[b.wind]] = [tb.seats[b.wind], ta.seats[a.wind]];
  const ca = n.credited[seatKey(a)], cb = n.credited[seatKey(b)];
  delete n.credited[seatKey(a)]; delete n.credited[seatKey(b)];
  if (cb) n.credited[seatKey(a)] = cb;
  if (ca) n.credited[seatKey(b)] = ca;
  return { ok: true, seats: n };
}

/** A sub takes over a seat. The seat keeps scoring for the registered player. */
export function putInSub(s: RoundSeats, at: SeatRef, subId: string): EditResult {
  const n = copy(s);
  const t = n.layout.find((x) => x.table === at.table);
  const current = t?.seats[at.wind];
  if (!t || !current) return { ok: false, error: "Pick a seat that has someone in it." };
  if (n.layout.some((x) => WINDS.some((w) => x.seats[w] === subId))) return { ok: false, error: "That sub is already seated. Swap seats instead." };
  n.credited[seatKey(at)] ??= current;
  t.seats[at.wind] = subId;
  return { ok: true, seats: n };
}

/** Takes someone off a 4-player table. Blocked below 3 players. */
export function removeFromSeat(s: RoundSeats, at: SeatRef): EditResult {
  const n = copy(s);
  const t = n.layout.find((x) => x.table === at.table);
  if (!t?.seats[at.wind]) return { ok: false, error: "Pick a seat that has someone in it." };
  if (count(t) <= 3) return { ok: false, error: "A table can't go below 3 players. Put a sub in instead, or swap seats." };
  delete t.seats[at.wind];
  delete n.credited[seatKey(at)];
  // A 3-player table uses East, South, West. North moves into the empty seat.
  if (at.wind !== "N" && t.seats.N) {
    t.seats[at.wind] = t.seats.N;
    delete t.seats.N;
    const c = n.credited[`${t.table}N`];
    delete n.credited[`${t.table}N`];
    if (c) n.credited[seatKey(at)] = c;
  }
  t.size = 3;
  return { ok: true, seats: n };
}

/** Late arrival joins a 3-player table (takes North). */
export function addToTable(s: RoundSeats, table: number, personId: string): EditResult {
  const n = copy(s);
  const t = n.layout.find((x) => x.table === table);
  if (!t) return { ok: false, error: "Pick a table." };
  if (count(t) >= 4) return { ok: false, error: "That table is full. Pick a 3-player table." };
  if (n.layout.some((x) => WINDS.some((w) => x.seats[w] === personId))) return { ok: false, error: "They're already seated." };
  const wind = WINDS.find((w) => !t.seats[w])!;
  t.seats[wind] = personId;
  t.size = 4;
  return { ok: true, seats: n };
}
