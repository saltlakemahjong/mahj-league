export const fmtDate = (d: string) =>
  new Date(`${d}T12:00:00`).toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" });

export const todayIn = (timeZone: string) =>
  new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());

/** "March 31, 2027": for plan and deletion dates, where the year matters. */
export const fmtLongDate = (d: string) =>
  new Date(`${d}T12:00:00`).toLocaleDateString(undefined, { month: "long", day: "numeric", year: "numeric" });

/** "18:30" or "18:30:00" (a wall-clock time, no time zone) -> "6:30 PM". */
export function fmtTime(t: string | null | undefined): string {
  const m = (t ?? "").match(/^(\d{1,2}):(\d{2})/);
  if (!m) return "";
  const h = +m[1];
  return `${h % 12 || 12}:${m[2]} ${h < 12 ? "AM" : "PM"}`;
}

/** Session band line: "Session 1 of 5 · Tue, Dec 1, 6:30 PM · Zupas Community Room".
 *  No start time = date only. `date` is already formatted. */
export function leagueSessionLine(leagueSessionOf: string, date: string, time: string | null, location: string | null): string {
  return [leagueSessionOf, time ? `${date}, ${fmtTime(time)}` : date, location].filter(Boolean).join(" · ");
}
