// Season planning: night dates from start date + how often + number of nights,
// and the settings a new season copies from an earlier one. No database here.
import { NMJL_DEFAULT } from "./games.ts";

export type Frequency = "weekly" | "every_2_weeks" | "monthly";
export const FREQUENCIES: Frequency[] = ["weekly", "every_2_weeks", "monthly"];

/** Every setting a season owns. Copying a season copies all of these except the dates. */
export type SeasonSettings = {
  start_date: string; frequency: Frequency; nights_count: number;
  rounds_per_session: number; round_minutes: number; games_counted: number;
  scoring: Record<string, number>; auto_confirm_minutes: number;
  round1_method: "random" | "seeded"; seating_method: "rotation" | "ranked"; avoid_repeats: boolean;
};

/** Product defaults for a brand-new season (NMJL scoring, 2 rounds of 60 minutes, best 3 of 4). */
export const defaultSettings = (startDate: string): SeasonSettings => ({
  start_date: startDate, frequency: "weekly", nights_count: 10,
  rounds_per_session: 2, round_minutes: 60, games_counted: 3,
  scoring: { ...NMJL_DEFAULT }, auto_confirm_minutes: 5,
  round1_method: "random", seating_method: "rotation", avoid_repeats: true,
});

/** Just the settings part of a season row. */
export const settingsOf = (s: SeasonSettings): SeasonSettings => ({
  start_date: s.start_date, frequency: s.frequency, nights_count: s.nights_count,
  rounds_per_session: s.rounds_per_session, round_minutes: s.round_minutes, games_counted: s.games_counted,
  scoring: { ...NMJL_DEFAULT, ...s.scoring }, auto_confirm_minutes: s.auto_confirm_minutes,
  round1_method: s.round1_method, seating_method: s.seating_method, avoid_repeats: s.avoid_repeats,
});

const isoDay = (d: Date) => d.toISOString().slice(0, 10);

/** Dates of nights 1..count. Monthly keeps the day of the month (31st -> last day of shorter months). */
export function nightDates(start: string, frequency: Frequency, count: number): string[] {
  const [y, m, d] = start.split("-").map(Number);
  return Array.from({ length: count }, (_, i) => {
    if (frequency === "monthly") {
      const last = new Date(Date.UTC(y, m - 1 + i + 1, 0)).getUTCDate();
      return isoDay(new Date(Date.UTC(y, m - 1 + i, Math.min(d, last))));
    }
    const step = frequency === "weekly" ? 7 : 14;
    return isoDay(new Date(Date.UTC(y, m - 1, d + i * step)));
  });
}

/** A night already in the database. Only 'scheduled' nights with nothing in them can be moved or removed. */
export type ExistingNight = { id: string; number: number; date: string; status: string; used: boolean };

export type NightPlan = {
  add: { number: number; date: string }[];
  move: { id: string; date: string }[];
  remove: string[];
  /** Nights that would be removed but already have check-ins or tables, so they stay. */
  kept: number[];
};

/**
 * What to change so the season's nights match its settings.
 * Nights that are open, played or closed keep their date. Extra nights added by hand
 * (numbers above the plan) are only removed if unused.
 */
export function planNights(s: Pick<SeasonSettings, "start_date" | "frequency" | "nights_count">, existing: ExistingNight[]): NightPlan {
  const dates = nightDates(s.start_date, s.frequency, s.nights_count);
  const byNumber = new Map(existing.map((n) => [n.number, n]));
  const plan: NightPlan = { add: [], move: [], remove: [], kept: [] };
  dates.forEach((date, i) => {
    const n = byNumber.get(i + 1);
    if (!n) plan.add.push({ number: i + 1, date });
    else if (n.status === "scheduled" && !n.used && n.date !== date) plan.move.push({ id: n.id, date });
  });
  for (const n of existing) {
    if (n.number <= s.nights_count) continue;
    if (n.status === "scheduled" && !n.used) plan.remove.push(n.id);
    else plan.kept.push(n.number);
  }
  return plan;
}

/** Settings for a new season: copied from an earlier one, with a new start date. */
export function copySettings(from: SeasonSettings, startDate: string): SeasonSettings {
  return { ...settingsOf(from), start_date: startDate };
}

/** The first night after the last one of a season, same rhythm. Suggested start for the next season. */
export function nextStartAfter(s: Pick<SeasonSettings, "start_date" | "frequency" | "nights_count">): string {
  return nightDates(s.start_date, s.frequency, s.nights_count + 1).at(-1)!;
}

const int = (v: unknown, min: number, max: number, fallback: number) => {
  const n = Math.round(Number(v));
  return Number.isFinite(n) && String(v ?? "").trim() !== "" ? Math.min(max, Math.max(min, n)) : fallback;
};

/** Reads and checks season settings from a form. Out-of-range numbers are pulled into range. */
export function settingsFromForm(get: (k: string) => string, defaults: SeasonSettings): SeasonSettings | { error: string } {
  const start = get("start_date");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(start)) return { error: "start_date" };
  const freq = get("frequency") as Frequency;
  const scoring: Record<string, number> = {};
  for (const [k, v] of Object.entries(defaults.scoring)) scoring[k] = int(get(`scoring.${k}`), k === "max_games" ? 1 : 0, 100, v);
  return {
    start_date: start,
    frequency: FREQUENCIES.includes(freq) ? freq : defaults.frequency,
    nights_count: int(get("nights_count"), 1, 52, defaults.nights_count),
    rounds_per_session: int(get("rounds_per_session"), 1, 6, defaults.rounds_per_session),
    round_minutes: int(get("round_minutes"), 5, 240, defaults.round_minutes),
    games_counted: Math.min(int(get("games_counted"), 1, 10, defaults.games_counted), scoring.max_games ?? 10),
    scoring,
    auto_confirm_minutes: int(get("auto_confirm_minutes"), 1, 60, defaults.auto_confirm_minutes),
    round1_method: get("round1_method") === "seeded" ? "seeded" : "random",
    seating_method: get("seating_method") === "ranked" ? "ranked" : "rotation",
    avoid_repeats: get("avoid_repeats") === "on",
  };
}

// ---------- Night start time and location ----------
/** Usual start time ("18:30") and location. On a season these are the defaults;
 *  on a night, null means "use the season's". */
export type NightPlace = { start_time: string | null; location: string | null };
export const LOCATION_MAX = 120;

/** Reads a start time and location from a form. Blank = null. A bad time is an error. */
export function placeFromForm(get: (k: string) => string): NightPlace | { error: "start_time" } {
  const t = get("start_time").trim();
  const m = t.match(/^(\d{1,2}):(\d{2})(?::\d{2})?$/);
  if (t && (!m || +m[1] > 23 || +m[2] > 59)) return { error: "start_time" };
  const location = get("location").trim().replace(/\s+/g, " ").slice(0, LOCATION_MAX);
  return { start_time: m ? `${m[1].padStart(2, "0")}:${m[2]}` : null, location: location || null };
}

/** What a night actually uses: its own time/location, else the season's. */
export function nightPlace(night: Partial<NightPlace>, season: Partial<NightPlace>): NightPlace {
  return {
    start_time: night.start_time ?? season.start_time ?? null,
    location: night.location ?? season.location ?? null,
  };
}

/** For a <input type="time">: "18:30:00" -> "18:30". */
export const timeInput = (t: string | null | undefined) => (t ? t.slice(0, 5) : "");
