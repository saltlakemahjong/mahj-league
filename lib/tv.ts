// Which night the private TV link shows (pure, tested in tv.test.ts).

export type NightChoice<T> =
  | { kind: "show"; night: T }
  | { kind: "pick"; nights: T[] } // several leagues open at once: tap one
  | { kind: "none" };             // nothing open yet: wait, the screen updates itself

/**
 * `open` = the club's nights open for check-in or playing.
 * `wanted` = the night picked on this TV earlier (?night=…). If that night has
 * closed, fall back so next week's night shows without anyone touching the TV.
 */
export function chooseNight<T extends { id: string }>(open: T[], wanted?: string | null): NightChoice<T> {
  const picked = wanted ? open.find((n) => n.id === wanted) : undefined;
  if (picked) return { kind: "show", night: picked };
  if (open.length === 1) return { kind: "show", night: open[0] };
  if (open.length > 1) return { kind: "pick", nights: open };
  return { kind: "none" };
}
