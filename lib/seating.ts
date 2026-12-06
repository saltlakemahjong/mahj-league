// Seating engine. Pure functions, no database, so it can be tested on its own
// (see lib/seating.test.ts) and reused by any screen.
//
// Rules (from CLAUDE.md):
// - Uneven counts: subs first, then the fewest 3-player tables at the bottom of
//   the room. 5 players cannot be seated. No byes.
// - Round 1: random, or seeded by rating (seeded = ranked order).
// - Later rounds default to the fixed rotation: East moves up one table, West
//   moves down one table, North slides to East, South stays, incoming East
//   takes North. The last table wraps to Table 1 (and Table 1 to the last).
// - Alternate: ranked seating (ranks 1-4 at Table 1, ...) with an optional
//   "avoid repeat opponents" swap pass.

export type Wind = "E" | "S" | "W" | "N";
export const WINDS: Wind[] = ["E", "S", "W", "N"];
const THREE: Wind[] = ["E", "S", "W"]; // a 3-player table has no North

export type Seats = Partial<Record<Wind, string>>; // wind -> person id
export type Table = { table: number; size: 3 | 4; seats: Seats };
export type Layout = Table[];
export type Method = "random" | "seeded" | "rotation" | "ranked";

export type SeatingInput = {
  method: Method;
  /** Registered players who are here, in check-in order. */
  players: string[];
  /** Subs who are here, in priority order (subs already seated earlier this session first). */
  subs: string[];
  /** Best first. Used by "seeded" and "ranked". Anyone missing goes to the end. */
  ranking?: string[];
  /** Last round's tables. Required for "rotation". */
  previous?: Layout;
  /** Pairs who already shared a table this session, for avoid-repeats. */
  metBefore?: Set<string>;
  avoidRepeats?: boolean;
  /** Random number source (0..1). Pass a seeded one in tests. */
  rng?: () => number;
};

export type SeatingResult =
  | { ok: true; layout: Layout; subsSeated: string[]; subsNotNeeded: string[]; notes: string[] }
  | { ok: false; error: string };

/** Table sizes for n people: as many 4s as possible, 3s at the bottom. null if impossible. */
export function tableSizes(n: number): (3 | 4)[] | null {
  if (n < 3) return null;
  const threes = (4 - (n % 4)) % 4;
  const fours = (n - 3 * threes) / 4;
  if (fours < 0) return null; // only happens for 5
  return [...Array(fours).fill(4), ...Array(threes).fill(3)];
}

/** How many subs to bring in: just enough to reach a multiple of 4 (fewer if fewer are here). */
export function subsNeeded(players: number, subsAvailable: number): number {
  return Math.min((4 - (players % 4)) % 4, subsAvailable);
}

export const pairKey = (a: string, b: string) => (a < b ? `${a}|${b}` : `${b}|${a}`);

export function seatedIds(layout: Layout): string[] {
  return layout.flatMap((t) => WINDS.map((w) => t.seats[w]).filter((x): x is string => !!x));
}

/** All pairs who sat together in these layouts. */
export function pairsFrom(layouts: Layout[]): Set<string> {
  const set = new Set<string>();
  for (const l of layouts) for (const t of l) {
    const ids = WINDS.map((w) => t.seats[w]).filter((x): x is string => !!x);
    for (let i = 0; i < ids.length; i++) for (let j = i + 1; j < ids.length; j++) set.add(pairKey(ids[i], ids[j]));
  }
  return set;
}

export function buildSeating(input: SeatingInput): SeatingResult {
  const rng = input.rng ?? Math.random;
  const players = unique(input.players);
  const subsHere = unique(input.subs).filter((s) => !players.includes(s));
  const take = subsNeeded(players.length, subsHere.length);
  const subsSeated = subsHere.slice(0, take);
  const subsNotNeeded = subsHere.slice(take);
  const people = [...players, ...subsSeated];
  const sizes = tableSizes(people.length);
  if (!sizes) {
    return {
      ok: false,
      error: people.length === 5
        ? "5 players can't be seated. Add a sub or a walk-in, or mark someone out."
        : `Need at least 3 people to seat a table (have ${people.length}).`,
    };
  }

  const notes: string[] = [];
  let layout: Layout;
  if (input.method === "rotation") {
    if (!input.previous?.length) return { ok: false, error: "Rotation needs the previous round's tables." };
    layout = fitToPeople(rotate(input.previous), people, sizes);
    const moved = people.filter((p) => !seatedIds(input.previous!).includes(p)).length;
    if (moved) notes.push(`${moved} new ${moved === 1 ? "person" : "people"} placed in open seats.`);
  } else if (input.method === "random") {
    layout = seatInOrder(shuffle(people, rng), sizes);
  } else {
    const order = rankOrder(people, input.ranking ?? [], rng);
    layout = seatInOrder(order, sizes);
    if (input.method === "ranked" && input.avoidRepeats && input.metBefore?.size) {
      const swaps = avoidRepeats(layout, input.metBefore);
      if (swaps) notes.push(`${swaps} swap${swaps === 1 ? "" : "s"} made to avoid repeat opponents.`);
    }
  }
  const threes = sizes.filter((s) => s === 3).length;
  if (threes) notes.push(`${threes} three-player table${threes === 1 ? "" : "s"} at the bottom of the room.`);
  return { ok: true, layout, subsSeated, subsNotNeeded, notes };
}

// ---------- Building blocks (exported for tests) ----------

export function seatInOrder(order: string[], sizes: (3 | 4)[]): Layout {
  let i = 0;
  return sizes.map((size, t) => {
    const seats: Seats = {};
    for (const w of size === 4 ? WINDS : THREE) seats[w] = order[i++];
    return { table: t + 1, size, seats };
  });
}

/** The SLMC fixed rotation. Table sizes stay the same. */
export function rotate(prev: Layout): Layout {
  const T = prev.length;
  const at = (i: number) => prev[((i % T) + T) % T].seats;
  return prev.map((t, i) => {
    const incomingEast = at(i + 1).E; // East moves up one table (Table 1's East wraps to the last table)
    const incomingWest = at(i - 1).W; // West moves down one table (last table's West wraps to Table 1)
    const seats: Seats = t.size === 4
      ? { E: t.seats.N, S: t.seats.S, W: incomingWest, N: incomingEast }
      // 3-player table has no North to slide over, so incoming East sits East.
      : { E: incomingEast, S: t.seats.S, W: incomingWest };
    return { table: t.table, size: t.size, seats: clean(seats) };
  });
}

/**
 * Makes a layout match who is actually here and the right table sizes:
 * removes people who left, fills holes with new arrivals, keeps everyone else put.
 */
export function fitToPeople(layout: Layout, people: string[], sizes: (3 | 4)[]): Layout {
  const here = new Set(people);
  const tables: Layout = sizes.map((size, i) => ({ table: i + 1, size, seats: {} }));
  const pool: string[] = [];
  layout.forEach((t, i) => {
    for (const w of WINDS) {
      const id = t.seats[w];
      if (!id || !here.has(id)) continue;
      if (i < tables.length) tables[i].seats[w] = id; else pool.push(id);
    }
  });
  for (const t of tables) {
    const active = t.size === 4 ? WINDS : THREE;
    // Someone in a seat this table doesn't use (North on a 3-player table) moves to an empty one.
    for (const w of WINDS) {
      const id = t.seats[w];
      if (!id || active.includes(w)) continue;
      delete t.seats[w];
      const empty = active.find((a) => !t.seats[a]);
      if (empty) t.seats[empty] = id; else pool.push(id);
    }
  }
  const seated = new Set(seatedIds(tables));
  for (const p of people) if (!seated.has(p) && !pool.includes(p)) pool.push(p);
  for (const t of tables) {
    for (const w of t.size === 4 ? WINDS : THREE) if (!t.seats[w] && pool.length) t.seats[w] = pool.shift()!;
  }
  return tables;
}

/**
 * Greedy pass down the room: swap the lowest-ranked person at a table with the
 * highest-ranked person at the next table when it lowers repeat opponents.
 * Returns the number of swaps.
 */
export function avoidRepeats(layout: Layout, met: Set<string>): number {
  let swaps = 0;
  const ids = (t: Table) => (t.size === 4 ? WINDS : THREE).map((w) => t.seats[w]!).filter(Boolean);
  const repeats = (list: string[]) => {
    let n = 0;
    for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) if (met.has(pairKey(list[i], list[j]))) n++;
    return n;
  };
  for (let t = 0; t < layout.length - 1; t++) {
    const a = layout[t], b = layout[t + 1];
    const aIds = ids(a), bIds = ids(b);
    const before = repeats(aIds) + repeats(bIds);
    if (before === 0) continue;
    let best: { x: string; y: string; score: number } | null = null;
    // Only swap neighbours in rank: the bottom two of this table with the top two of the next.
    for (const x of aIds.slice(-2)) for (const y of bIds.slice(0, 2)) {
      const score = repeats(aIds.map((p) => (p === x ? y : p))) + repeats(bIds.map((p) => (p === y ? x : p)));
      if (score < before && (!best || score < best.score)) best = { x, y, score };
    }
    if (best) {
      const wa = WINDS.find((w) => a.seats[w] === best!.x)!;
      const wb = WINDS.find((w) => b.seats[w] === best!.y)!;
      a.seats[wa] = best.y;
      b.seats[wb] = best.x;
      swaps++;
    }
  }
  return swaps;
}

function rankOrder(people: string[], ranking: string[], rng: () => number) {
  const pos = new Map(ranking.map((id, i) => [id, i]));
  const ranked = people.filter((p) => pos.has(p)).sort((a, b) => pos.get(a)! - pos.get(b)!);
  return [...ranked, ...shuffle(people.filter((p) => !pos.has(p)), rng)];
}

export function shuffle<T>(list: T[], rng: () => number = Math.random): T[] {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/** Small seeded random generator for repeatable tests and demos. */
export function seededRng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const unique = (l: string[]) => [...new Set(l)];
const clean = (s: Seats): Seats => Object.fromEntries(Object.entries(s).filter(([, v]) => v)) as Seats;
