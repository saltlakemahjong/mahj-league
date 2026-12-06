// Player levels (Club settings > Player levels). Pure helpers, no database,
// so they can be tested on their own (lib/levels.test.ts).
// A club's levels are an ordered list; "By skill level" seating uses that order.
// A player's level is shown to Admins and Team members only, never on phones or the TV.

export type PlayerLevel = { id: string; name: string; definition: string; position: number };

/** Levels in list order. */
export const sortLevels = <T extends { position: number; name: string }>(levels: T[]) =>
  [...levels].sort((a, b) => a.position - b.position || a.name.localeCompare(b.name));

const key = (s: string) => s.trim().replace(/\s+/g, " ").toLowerCase();

/** The level with this name, ignoring capitals and extra spaces. Blank or unknown = undefined. */
export function matchLevel<T extends { name: string }>(name: string, levels: T[]): T | undefined {
  const k = key(name);
  return k ? levels.find((l) => key(l.name) === k) : undefined;
}

/** Names from a file that don't match any level (blank ignored), each listed once with its rows. */
export function unknownLevels(rows: { line: number; level?: string }[], levels: { name: string }[]): { name: string; lines: number[] }[] {
  const out = new Map<string, { name: string; lines: number[] }>();
  for (const r of rows) {
    const name = (r.level ?? "").trim();
    if (!name || matchLevel(name, levels)) continue;
    const k = key(name);
    if (!out.has(k)) out.set(k, { name, lines: [] });
    out.get(k)!.lines.push(r.line);
  }
  return [...out.values()];
}

/**
 * Tables with more than one level on them, worked out from who is sitting there now
 * (after swaps, subs and late arrivals). People with no level count as their own group.
 * Admin screen only: never shown on phones or the TV.
 */
export function mixedTables(layout: { table: number; seats: Partial<Record<string, string>> }[], ranks: Map<string, number>): Set<number> {
  const out = new Set<number>();
  for (const t of layout) {
    const groups = new Set(Object.values(t.seats).filter((id): id is string => !!id).map((id) => ranks.get(id) ?? -1));
    if (groups.size > 1) out.add(t.table);
  }
  return out;
}

/** person id -> their level's place in the list (0 = first). People with no level are left out. */
export function levelRanks(people: { id: string; level_id?: string | null }[], levels: { id: string; position: number; name: string }[]): Map<string, number> {
  const place = new Map(sortLevels(levels).map((l, i) => [l.id, i]));
  const out = new Map<string, number>();
  for (const p of people) if (p.level_id && place.has(p.level_id)) out.set(p.id, place.get(p.level_id)!);
  return out;
}
