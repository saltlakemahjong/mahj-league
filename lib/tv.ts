// Which session the private TV link shows (pure, tested in tv.test.ts).

export type LeagueSessionChoice<T> =
  | { kind: "show"; leagueSession: T }
  | { kind: "pick"; leagueSessions: T[] } // several leagues open at once: tap one
  | { kind: "none" };             // nothing open yet: wait, the screen updates itself

/**
 * `open` = the club's sessions open for check-in or playing.
 * `wanted` = the session picked on this TV earlier (?session=…, or ?night=… on older links). If that session has
 * closed, fall back so next week's session shows without anyone touching the TV.
 */
export function chooseLeagueSession<T extends { id: string }>(open: T[], wanted?: string | null): LeagueSessionChoice<T> {
  const picked = wanted ? open.find((n) => n.id === wanted) : undefined;
  if (picked) return { kind: "show", leagueSession: picked };
  if (open.length === 1) return { kind: "show", leagueSession: open[0] };
  if (open.length > 1) return { kind: "pick", leagueSessions: open };
  return { kind: "none" };
}
