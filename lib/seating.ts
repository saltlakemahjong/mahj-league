// Seating engine. Pure functions, no database, so it can be tested on its own
// (see lib/seating.test.ts) and reused by any screen.
//
// Rules (from CLAUDE.md):
// - Uneven counts: subs first, then the fewest 3-player tables at the bottom of
//   the room. 5 players cannot be seated. No byes.
// - Round 1: random, seeded by rating (seeded = ranked order), or by skill level:
//   players grouped by level in the order of the club's levels list, shuffled
//   within each level, seated level by level. Leftovers that don't fill a whole
//   table join the next level's table, which is marked "mixed". No level = last.
// - Round 2 and later default to the fixed rotation:
//   East moves UP one table (Table 2 -> Table 3) and takes North there; the
//   last table's East wraps to Table 1.
//   West moves DOWN one table (Table 3 -> Table 2) and takes West there;
//   Table 1's West wraps to the last table.
//   North stays at the same table and moves to East. South stays.
//   3-player tables: East and West move the same way, the player left at the
//   table moves to East, incoming East takes North, incoming West takes West
//   (South is empty). Table sizes stay the same.
// - Alternate: ranked seating (ranks 1-4 at Table 1, ...) with an optional
//   "avoid repeat opponents" swap pass.

export type Wind = "E" | "S" | "W" | "N";
export const WINDS: Wind[] = ["E", "S", "W", "N"];
const THREE: Wind[] = ["E", "S", "W"]; // a 3-player table has no North

export type Seats = Partial<Record<Wind, string>>; // wind -> person id
/** id = the table's database record (round_tables), once saved. Seating code works by table number. */
export type Table = { table: number; size: 3 | 4; seats: Seats; id?: string; /** Skill seating: more than one level here. Admin screen only. */ mixed?: boolean };
export type Layout = Table[];
export type Method = "random" | "seeded" | "skill" | "rotation" | "ranked";

export type SeatingInput = {
  method: Method;
  /** Registered players who are here, in check-in order. */
  players: string[];
  /** Subs who are here, in priority order (subs already seated earlier this session first). */
  subs: string[];
  /** Best first. Used by "seeded" and "ranked". Anyone missing goes to the end. */
  ranking?: string[];
  /** Used by "skill": person id -> their level's place in the club's levels list (0 = first). Missing = no level, seated last. */
  levels?: Map<string, number>;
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
  } else if (input.method === "skill") {
    layout = seatBySkill(people, input.levels ?? new Map(), sizes, rng);
    const mixed = layout.filter((t) => t.mixed).length;
    if (mixed) notes.push(`${mixed} mixed-level table${mixed === 1 ? "" : "s"}.`);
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

/**
 * Round 1 "By skill level": everyone in level order (shuffled within each level,
 * no level last), seated table by table. A table with more than one level is mixed.
 */
export function seatBySkill(people: string[], levels: Map<string, number>, sizes: (3 | 4)[], rng: () => number): Layout {
  const NONE = Number.MAX_SAFE_INTEGER;
  const rank = (p: string) => levels.get(p) ?? NONE;
  const groups = [...new Set(people.map(rank))].sort((a, b) => a - b);
  const order = groups.flatMap((g) => shuffle(people.filter((p) => rank(p) === g), rng));
  return seatInOrder(order, sizes).map((t) => {
    const here = new Set(seatedIds([t]).map(rank));
    return here.size > 1 ? { ...t, mixed: true } : t;
  });
}

/**
 * The fixed rotation for Round 2 and later. Table sizes stay the same.
 * East moves up one table and takes North; West moves down one table and takes West.
 */
export function rotate(prev: Layout): Layout {
  const T = prev.length;
  const at = (i: number) => prev[((i % T) + T) % T].seats;
  return prev.map((t, i) => {
    // East moves UP: this table gets the East from the table below it in number
    // (Table 1 gets the last table's East).
    const incomingEast = at(i - 1).E;
    // West moves DOWN: this table gets the West from the next table number
    // (the last table gets Table 1's West).
    const incomingWest = at(i + 1).W;
    let seats: Seats;
    if (t.size === 4) {
      // North stays and moves to East; South stays.
      seats = { E: t.seats.N, S: t.seats.S, W: incomingWest, N: incomingEast };
    } else {
      // 3-player table: whoever isn't East or West stays and moves to East. South is empty.
      const left = (["S", "N"] as Wind[]).map((w) => t.seats[w]).find(Boolean);
      seats = { E: left, W: incomingWest, N: incomingEast };
    }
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
  // A 3-player table can use any 3 seats (after rotation South is the empty one).
  // If a table has more people than it seats, the extra (North first) waits for an open seat.
  const filled = (t: Table) => WINDS.filter((w) => t.seats[w]).length;
  for (const t of tables) {
    for (const w of ["N", "W", "S", "E"] as Wind[]) {
      if (filled(t) <= t.size) break;
      if (t.seats[w]) { pool.push(t.seats[w]!); delete t.seats[w]; }
    }
  }
  const seated = new Set(seatedIds(tables));
  for (const p of people) if (!seated.has(p) && !pool.includes(p)) pool.push(p);
  for (const t of tables) {
    for (const w of WINDS) if (!t.seats[w] && filled(t) < t.size && pool.length) t.seats[w] = pool.shift()!;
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
