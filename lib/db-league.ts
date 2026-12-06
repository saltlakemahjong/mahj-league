// Data layer for leagues, seasons, sessions (table "sessions"), check-in and seating.
// Club > League (table "events") > Season > Session ("sessions") > Round.
// Same rules as lib/db.ts: secret key on the server, so EVERY query filters by
// organization_id explicitly. Tables: supabase/migrations/0002_leagues_checkin_seating.sql, 0005_seasons.sql

import "server-only";
import { pingLive } from "./live-ping";
import { serviceDb } from "./supabase";
import type { Layout, Method, Wind } from "./seating";
import type { TimerState } from "./timer";
import {
  dateChangeProblem, planLeagueSessions, skipProblem, type ExistingLeagueSession, type LeagueSessionPlace, type SeasonSettings,
} from "./season-plan";

/** A league. Its settings live on each season. */
export type League = { id: string; organization_id: string; name: string; status: "active" | "archived" };
export type Season = SeasonSettings & Partial<LeagueSessionPlace> & {
  id: string; organization_id: string; event_id: string; number: number; name: string;
  status: "active" | "ended"; copied_from_season_id: string | null;
  /** Dates the Admin skipped (migration 0012). Planned sessions never land on these. */
  skipped_dates?: string[];
};
/** A session. The table is called "sessions". 'scheduled' = planned, not open for check-in yet. */
export type LeagueSession = Partial<LeagueSessionPlace> & {
  id: string; organization_id: string; event_id: string; season_id: string; number: number; date: string;
  status: "scheduled" | "check_in" | "live" | "closed";
  /** Rounds for this session only (null = the season's number). Migration 0012. */
  rounds_per_session?: number | null;
  /** The Admin changed this date by hand, so re-planning the season won't move it. */
  date_locked?: boolean;
  /** The Admin chose "Use a 3-player table this session" (3-player tables are off for the season). */
  three_player_ok?: boolean;
};
/** A session with its league and season (the season holds the settings). */
export type SessionFull = LeagueSession & { league: League; season: Season };
export type AttendanceStatus = "here" | "late" | "no_show" | "out";
export type Attendance = {
  member_id: string; status: AttendanceStatus; previous_status: AttendanceStatus | null;
  is_walk_in: boolean; checked_in_at: string | null; updated_via: "phone" | "admin";
};
export type Round = {
  id: string; session_id: string; number: number; seating_method: Method;
  status: "draft" | "published"; notes: string[]; layout: Layout;
  /** seat key `${table}${wind}` -> credited member, when different from who played */
  credited: Record<string, string>;
  /** Server-authoritative timer (lib/timer.ts). */
  timer: TimerState;
  /** Session opened by calling time on this (last) round, so Undo can put it back. */
  opened_session_id: string | null;
};

/** Minutes per round. null = no time limit ("Number of games" rounds). */
export const roundMinutes = (s: Pick<Season, "round_minutes"> & Partial<Pick<Season, "round_end_mode">>): number | null =>
  s.round_end_mode === "games" ? null : s.round_minutes ?? 60;
/** Rounds in this session: its own number if the Admin changed it, else the season's. */
export const roundsFor = (n: Pick<LeagueSession, "rounds_per_session"> & { season: Pick<Season, "rounds_per_session"> }) =>
  n.rounds_per_session ?? n.season.rounds_per_session;
export const gamesCounted = (s: Pick<Season, "games_counted">) => s.games_counted ?? 3;
const LEAGUE_COLS = "id,organization_id,name,status";

const db = () => serviceDb();
const now = () => new Date().toISOString();
const isId = (id: string) => /^[0-9a-f-]{36}$/i.test(id);

function must<T>(res: { data: T; error: { message: string } | null }): T {
  if (res.error) throw new Error(`Database error: ${res.error.message}`);
  return res.data;
}

// ---------- Leagues ----------
export async function listLeagues(orgId: string): Promise<League[]> {
  return must(await db().from("events").select(LEAGUE_COLS).eq("organization_id", orgId).eq("status", "active").order("created_at")) as League[];
}

export async function getLeague(orgId: string, id: string): Promise<League | null> {
  if (!isId(id)) return null;
  return must(await db().from("events").select(LEAGUE_COLS).eq("organization_id", orgId).eq("id", id).maybeSingle());
}

/** Creates a league. Its first season (with the players and settings) is created next. */
export async function createLeague(orgId: string, name: string): Promise<League> {
  return must(await db().from("events").insert({ organization_id: orgId, name }).select(LEAGUE_COLS).single()) as League;
}

/** How many leagues and seasons the club has ever made (archived ones count), for plan limits. */
export async function countLeaguesAndSeasons(orgId: string): Promise<{ leagues: number; seasons: number }> {
  const [l, s] = await Promise.all([
    db().from("events").select("id", { count: "exact", head: true }).eq("organization_id", orgId).eq("type", "league"),
    db().from("seasons").select("id", { count: "exact", head: true }).eq("organization_id", orgId),
  ]);
  if (l.error || s.error) throw new Error(`Database error: ${(l.error ?? s.error)!.message}`);
  return { leagues: l.count ?? 0, seasons: s.count ?? 0 };
}

// ---------- Seasons ----------
const toSeason = (r: Season) => ({ ...r, scoring: r.scoring ?? {} }) as Season;

export async function listSeasons(orgId: string, eventId: string): Promise<Season[]> {
  const rows = must(await db().from("seasons").select("*").eq("organization_id", orgId).eq("event_id", eventId).order("number")) as Season[];
  return rows.map(toSeason);
}

/** Every season in the club, newest first, with its league name (for "copy settings from"). */
export async function listAllSeasons(orgId: string): Promise<(Season & { league: League })[]> {
  const rows = must(await db().from("seasons").select(`*, events!inner(${LEAGUE_COLS})`).eq("organization_id", orgId)
    .order("start_date", { ascending: false })) as (Season & { events: League })[];
  return rows.map(({ events, ...r }) => ({ ...toSeason(r as Season), league: events }));
}

export async function getSeason(orgId: string, id: string): Promise<(Season & { league: League }) | null> {
  if (!isId(id)) return null;
  const row = must(await db().from("seasons").select(`*, events(${LEAGUE_COLS})`).eq("organization_id", orgId).eq("id", id).maybeSingle()) as
    (Season & { events: League }) | null;
  if (!row) return null;
  const { events, ...r } = row;
  return { ...toSeason(r as Season), league: events };
}

/** Creates a season, its sessions (all 'scheduled') and registers these players. */
export async function createSeason(orgId: string, eventId: string, name: string, settings: SeasonSettings,
  copiedFrom: string | null, playerIds: string[]): Promise<Season> {
  const existing = await listSeasons(orgId, eventId);
  const number = existing.reduce((n, x) => Math.max(n, x.number), 0) + 1;
  const season = must(await db().from("seasons").insert({
    organization_id: orgId, event_id: eventId, number, name, ...settings, copied_from_season_id: copiedFrom,
  }).select().single()) as Season;
  await syncLeagueSessions(orgId, season);
  if (playerIds.length) await registerMembers(orgId, season.id, playerIds);
  return toSeason(season);
}

/** Saves a season's settings, then moves/adds/removes planned sessions to match.
 *  Returns session numbers that couldn't be removed because they're already in use. */
export async function updateSeason(orgId: string, id: string, name: string, settings: SeasonSettings): Promise<number[]> {
  const season = must(await db().from("seasons").update({ name, ...settings, updated_at: now() })
    .eq("organization_id", orgId).eq("id", id).select().single()) as Season;
  const kept = await syncLeagueSessions(orgId, season);
  await pingLive(orgId);
  return kept;
}

async function syncLeagueSessions(orgId: string, season: Season): Promise<number[]> {
  const leagueSessions = await listSessions(orgId, season.id);
  const used = await usedLeagueSessionIds(orgId, leagueSessions.map((n) => n.id));
  const plan = planLeagueSessions(season, leagueSessions.map((n) => ({ ...n, used: used.has(n.id), date_locked: !!n.date_locked })));
  if (plan.remove.length) must(await db().from("sessions").delete().eq("organization_id", orgId).in("id", plan.remove));
  for (const m of plan.move) {
    must(await db().from("sessions").update({ date: m.date, updated_at: now() }).eq("organization_id", orgId).eq("id", m.id));
  }
  if (plan.add.length) {
    must(await db().from("sessions").insert(plan.add.map((n) => ({
      organization_id: orgId, event_id: season.event_id, season_id: season.id, number: n.number, date: n.date, status: "scheduled",
    }))));
  }
  return plan.kept;
}

/** Sessions that already have a check-in or tables. */
async function usedLeagueSessionIds(orgId: string, ids: string[]): Promise<Set<string>> {
  if (!ids.length) return new Set();
  const [att, rounds] = await Promise.all([
    db().from("attendance").select("session_id").eq("organization_id", orgId).in("session_id", ids),
    db().from("rounds").select("session_id").eq("organization_id", orgId).in("session_id", ids),
  ]);
  const rows = [...(must(att) as { session_id: string }[]), ...(must(rounds) as { session_id: string }[])];
  return new Set(rows.map((r) => r.session_id));
}

// ---------- Changing or skipping a session's date (migration 0012) ----------
/** The season's sessions with whether each is in use (for the date rules in lib/season-plan.ts). */
export async function sessionsWithUse(orgId: string, seasonId: string): Promise<(LeagueSession & ExistingLeagueSession)[]> {
  const all = await listSessions(orgId, seasonId);
  const used = await usedLeagueSessionIds(orgId, all.map((n) => n.id));
  return all.map((n) => ({ ...n, used: used.has(n.id), date_locked: !!n.date_locked }));
}

/** Subs who said "I can play" for this session. */
async function availableSubs(orgId: string, leagueSessionId: string): Promise<string[]> {
  const { data, error } = await db().from("sub_availability").select("member_id")
    .eq("organization_id", orgId).eq("session_id", leagueSessionId).eq("available", true);
  if (error) return []; // sub tables not set up yet (migration 0009)
  return (data as { member_id: string }[]).map((r) => r.member_id);
}

/** Changes a session that hasn't happened yet to a new date (kept when the season is re-planned).
 *  Subs' "I can play / I can't" answers were for the old date, so they are cleared.
 *  Returns the old date and the subs who had said they could play, so the Admin can check with them. */
export async function changeLeagueSessionDate(orgId: string, seasonId: string, id: string, date: string):
  Promise<{ ok: true; oldDate: string; subs: string[] } | { ok: false; error: string }> {
  const all = await sessionsWithUse(orgId, seasonId);
  const problem = dateChangeProblem(all, id, date);
  if (problem) return { ok: false, error: problem };
  const n = all.find((x) => x.id === id)!;
  if (n.date === date) return { ok: true, oldDate: n.date, subs: [] };
  const subs = await availableSubs(orgId, id);
  must(await db().from("sessions").update({ date, date_locked: true, updated_at: now() }).eq("organization_id", orgId).eq("id", id));
  await db().from("sub_availability").delete().eq("organization_id", orgId).eq("session_id", id);
  await pingLive(orgId);
  return { ok: true, oldDate: n.date, subs };
}

/** Skips a date before the season starts: that session is removed, the ones after it move up a number,
 *  and one is added at the end so the season keeps the same number of sessions.
 *  Returns the subs who had said they could play on the skipped date. */
export async function skipLeagueSessionDate(orgId: string, season: Season, id: string):
  Promise<{ ok: true; date: string; subs: string[] } | { ok: false; error: string }> {
  const all = await sessionsWithUse(orgId, season.id);
  const problem = skipProblem(all, id);
  if (problem) return { ok: false, error: problem };
  const n = all.find((x) => x.id === id)!;
  const subs = await availableSubs(orgId, id);
  const skipped = [...new Set([...(season.skipped_dates ?? []), n.date])].sort();
  must(await db().from("seasons").update({ skipped_dates: skipped, updated_at: now() }).eq("organization_id", orgId).eq("id", season.id));
  must(await db().from("sessions").delete().eq("organization_id", orgId).eq("id", id));
  // Move later sessions up one number, lowest first (session numbers are unique in a season).
  for (const later of all.filter((x) => x.number > n.number).sort((a, b) => a.number - b.number)) {
    must(await db().from("sessions").update({ number: later.number - 1, updated_at: now() }).eq("organization_id", orgId).eq("id", later.id));
  }
  await syncLeagueSessions(orgId, { ...season, skipped_dates: skipped });
  await pingLive(orgId);
  return { ok: true, date: n.date, subs };
}

/** Rounds for one session only (null = use the season's number). Can't go below the rounds already built. */
export async function setLeagueSessionRounds(orgId: string, id: string, rounds: number | null) {
  must(await db().from("sessions").update({ rounds_per_session: rounds, updated_at: now() }).eq("organization_id", orgId).eq("id", id));
  await pingLive(orgId);
}

// ---------- Start time and location (migration 0011) ----------
/** Saves a season's usual start time and location, or one session's own (null = use the season's).
 *  Returns false if the database doesn't have these columns yet (run 0011_night_time_location.sql). */
export async function savePlace(orgId: string, table: "seasons" | "sessions", id: string, p: LeagueSessionPlace): Promise<boolean> {
  const { error } = await db().from(table).update({ start_time: p.start_time, location: p.location, updated_at: now() })
    .eq("organization_id", orgId).eq("id", id);
  if (error && /start_time|location|column/i.test(error.message)) return false;
  if (error) throw new Error(`Database error: ${error.message}`);
  await pingLive(orgId);
  return true;
}

// ---------- Season players ----------
export async function listRegistrations(orgId: string, seasonId: string): Promise<string[]> {
  const rows = must(await db().from("season_registrations").select("member_id").eq("organization_id", orgId).eq("season_id", seasonId)) as { member_id: string }[];
  return rows.map((r) => r.member_id);
}

export async function registerMembers(orgId: string, seasonId: string, memberIds: string[]) {
  must(await db().from("season_registrations").upsert(
    memberIds.map((member_id) => ({ organization_id: orgId, season_id: seasonId, member_id })),
    { onConflict: "season_id,member_id", ignoreDuplicates: true },
  ));
}

/** Season ids this member plays in. */
export async function seasonsForMember(orgId: string, memberId: string): Promise<string[]> {
  const rows = must(await db().from("season_registrations").select("season_id").eq("organization_id", orgId).eq("member_id", memberId)) as { season_id: string }[];
  return rows.map((r) => r.season_id);
}

// ---------- Sessions (table "sessions") ----------
export async function listSessions(orgId: string, seasonId: string): Promise<LeagueSession[]> {
  return must(await db().from("sessions").select("*").eq("organization_id", orgId).eq("season_id", seasonId).order("number")) as LeagueSession[];
}

const FULL = `*, events!inner(${LEAGUE_COLS}), seasons!inner(*)`;
type FullRow = LeagueSession & { events: League; seasons: Season };
const toFull = ({ events, seasons, ...s }: FullRow): SessionFull => ({ ...s, league: events, season: toSeason(seasons) });

export async function getLeagueSession(orgId: string, id: string): Promise<SessionFull | null> {
  if (!isId(id)) return null;
  const row = must(await db().from("sessions").select(FULL).eq("organization_id", orgId).eq("id", id).maybeSingle()) as FullRow | null;
  return row ? toFull(row) : null;
}

/** An extra session added by hand, opened for check-in straight away. */
export async function createLeagueSession(orgId: string, season: Pick<Season, "id" | "event_id">, date: string): Promise<LeagueSession> {
  const existing = await listSessions(orgId, season.id);
  const number = existing.reduce((n, s) => Math.max(n, s.number), 0) + 1;
  return must(await db().from("sessions").insert({
    organization_id: orgId, event_id: season.event_id, season_id: season.id, number, date,
  }).select().single()) as LeagueSession;
}

/** Opens the season's next planned session for check-in (after calling time on the last round).
 *  Returns null when this was the season's last session. */
export async function openNextLeagueSession(orgId: string, current: Pick<LeagueSession, "season_id" | "number">): Promise<LeagueSession | null> {
  const next = must(await db().from("sessions").select("*").eq("organization_id", orgId).eq("season_id", current.season_id)
    .eq("status", "scheduled").gt("number", current.number).order("number").limit(1).maybeSingle()) as LeagueSession | null;
  if (!next) return null;
  await setSessionStatus(orgId, next.id, "check_in");
  return { ...next, status: "check_in" };
}

/** Undo for openNextLeagueSession: puts the session back to planned, unless someone already checked in. */
export async function unopenLeagueSession(orgId: string, id: string): Promise<boolean> {
  if ((await usedLeagueSessionIds(orgId, [id])).size) return false;
  await setSessionStatus(orgId, id, "scheduled");
  return true;
}

/** The Admin chose "Use a 3-player table this session". Saved for this session only, with an audit entry. */
export async function allowThreePlayerForSession(orgId: string, leagueSessionId: string, adminId: string, reason: string, role: "admin" | "team") {
  must(await db().from("sessions").update({ three_player_ok: true, updated_at: now() })
    .eq("organization_id", orgId).eq("id", leagueSessionId));
  must(await db().from("audit_log").insert({
    organization_id: orgId, actor_member_id: adminId, actor_role: role, entity: "session", entity_id: leagueSessionId,
    action: "three_player_ok", reason, after: { three_player_ok: true },
  }));
  await pingLive(orgId);
}

export async function setSessionStatus(orgId: string, id: string, status: LeagueSession["status"]) {
  must(await db().from("sessions").update({ status, updated_at: now() }).eq("organization_id", orgId).eq("id", id));
  await pingLive(orgId);
}

/** Sessions open for check-in or playing (not planned, not closed), optionally only in these seasons. */
export async function openSessions(orgId: string, seasonIds?: string[]): Promise<SessionFull[]> {
  let q = db().from("sessions").select(FULL).eq("organization_id", orgId).in("status", ["check_in", "live"])
    .eq("events.status", "active"); // archived leagues are hidden
  if (seasonIds) {
    if (!seasonIds.length) return [];
    q = q.in("season_id", seasonIds);
  }
  const rows = must(await q.order("date")) as FullRow[];
  return rows.map(toFull);
}

// ---------- Check-in ----------
export async function listAttendance(orgId: string, leagueSessionId: string): Promise<Attendance[]> {
  return must(await db().from("attendance").select("member_id,status,previous_status,is_walk_in,checked_in_at,updated_via")
    .eq("organization_id", orgId).eq("session_id", leagueSessionId)) as Attendance[];
}

export async function setAttendance(orgId: string, leagueSessionId: string, memberId: string, status: AttendanceStatus,
  by: { via: "phone" | "admin"; memberId: string | null; walkIn?: boolean }) {
  const cur = must(await db().from("attendance").select("status,checked_in_at,is_walk_in")
    .eq("organization_id", orgId).eq("session_id", leagueSessionId).eq("member_id", memberId).maybeSingle()) as
    { status: AttendanceStatus; checked_in_at: string | null; is_walk_in: boolean } | null;
  if (cur?.status === status) return;
  must(await db().from("attendance").upsert({
    organization_id: orgId, session_id: leagueSessionId, member_id: memberId, status,
    previous_status: cur?.status ?? null,
    is_walk_in: by.walkIn ?? cur?.is_walk_in ?? false,
    // Keep the first time they arrived so check-in order stays fair.
    checked_in_at: status === "here" ? (cur?.checked_in_at ?? now()) : (cur?.checked_in_at ?? null),
    updated_via: by.via, updated_by: by.memberId, updated_at: now(),
  }, { onConflict: "session_id,member_id" }));
  await pingLive(orgId);
}

/** Admin "Undo": back to the previous status (or to not checked in). */
export async function undoAttendance(orgId: string, leagueSessionId: string, memberId: string) {
  const q = () => db().from("attendance");
  const cur = must(await q().select("previous_status").eq("organization_id", orgId).eq("session_id", leagueSessionId).eq("member_id", memberId).maybeSingle()) as
    { previous_status: AttendanceStatus | null } | null;
  if (!cur) return;
  if (!cur.previous_status) {
    must(await q().delete().eq("organization_id", orgId).eq("session_id", leagueSessionId).eq("member_id", memberId));
  } else {
    must(await q().update({ status: cur.previous_status, previous_status: null, updated_via: "admin", updated_at: now() })
      .eq("organization_id", orgId).eq("session_id", leagueSessionId).eq("member_id", memberId));
  }
  await pingLive(orgId);
}

// ---------- Rounds and seating ----------
type SeatRow = { wind: Wind; credited_member_id: string; played_by_member_id: string };
type RoundRow = Omit<Round, "layout" | "credited" | "timer" | "opened_session_id"> & Partial<TimerState> & {
  opened_session_id?: string | null;
  round_tables: { id: string; table_number: number; size: 3 | 4; mixed?: boolean; seats: SeatRow[] }[];
};

export async function listRounds(orgId: string, leagueSessionId: string): Promise<Round[]> {
  const rows = must(await db().from("rounds")
    // "*" so this still works before migration 0004 adds the timer columns.
    .select("*, round_tables(*, seats(wind,credited_member_id,played_by_member_id))")
    .eq("organization_id", orgId).eq("session_id", leagueSessionId).order("number")) as RoundRow[];
  return rows.map(({ round_tables, ...row }) => {
    const r = {
      id: row.id, session_id: row.session_id, number: row.number, seating_method: row.seating_method,
      status: row.status, notes: row.notes, opened_session_id: row.opened_session_id ?? null,
    };
    const timer: TimerState = {
      started_at: row.started_at ?? null, paused_at: row.paused_at ?? null, paused_seconds: row.paused_seconds ?? 0,
      extra_minutes: row.extra_minutes ?? 0, time_called_at: row.time_called_at ?? null,
    };
    const credited: Record<string, string> = {};
    const layout: Layout = [...round_tables].sort((a, b) => a.table_number - b.table_number).map((t) => ({
      table: t.table_number, size: t.size, id: t.id, ...(t.mixed ? { mixed: true } : {}),
      seats: Object.fromEntries(t.seats.map((s) => {
        if (s.credited_member_id !== s.played_by_member_id) credited[`${t.table_number}${s.wind}`] = s.credited_member_id;
        return [s.wind, s.played_by_member_id];
      })),
    }));
    return { ...r, layout, credited, timer };
  });
}

/** Every round of every session in a season (for season standings). */
export async function listSeasonRounds(orgId: string, seasonId: string): Promise<{ id: string; session_id: string; number: number }[]> {
  const rows = must(await db().from("rounds").select("id,session_id,number, sessions!rounds_session_id_fkey!inner(season_id)")
    .eq("organization_id", orgId).eq("sessions.season_id", seasonId)) as { id: string; session_id: string; number: number }[];
  return rows.map(({ id, session_id, number }) => ({ id, session_id, number }));
}

/** Saves the timer (start, pause, +5, call time...). Needs migration 0004. */
export async function saveRoundTimer(orgId: string, roundId: string, t: TimerState, openedSessionId?: string | null) {
  const patch: Record<string, unknown> = { ...t, updated_at: now() };
  if (openedSessionId !== undefined) patch.opened_session_id = openedSessionId;
  const { error } = await db().from("rounds").update(patch).eq("organization_id", orgId).eq("id", roundId);
  if (error) {
    if (/started_at|opened_session_id|column/.test(error.message)) {
      throw new Error("The timer isn't set up in the database yet. Run supabase/migrations/0004_round_timer.sql in Supabase.");
    }
    throw new Error(`Database error: ${error.message}`);
  }
  await pingLive(orgId);
}

/** Saves (or replaces) a round's tables. Replacing is how "Regenerate" works. */
export async function saveRound(orgId: string, leagueSessionId: string, number: number, method: Method, layout: Layout, notes: string[],
  credited: Record<string, string> = {}) {
  must(await db().from("rounds").delete().eq("organization_id", orgId).eq("session_id", leagueSessionId).eq("number", number));
  const round = must(await db().from("rounds").insert({
    organization_id: orgId, session_id: leagueSessionId, number, seating_method: method, notes,
  }).select("id").single()) as { id: string };
  await insertSeats(orgId, round.id, layout, credited);
  await pingLive(orgId);
  return round.id;
}

/** Saves a round's seats after an Admin seat change. Keeps the round (and whether it's on phones).
 *  Table records are updated in place, never re-created, so games stay linked to their table. */
export async function rewriteRoundSeats(orgId: string, roundId: string, layout: Layout, credited: Record<string, string>) {
  const existing = must(await db().from("round_tables").select("id,table_number")
    .eq("organization_id", orgId).eq("round_id", roundId)) as { id: string; table_number: number }[];
  const byNumber = new Map(existing.map((t) => [t.table_number, t.id]));
  const gone = existing.filter((t) => !layout.some((l) => l.table === t.table_number)).map((t) => t.id);
  must(await db().from("seats").delete().eq("organization_id", orgId).eq("round_id", roundId));
  if (gone.length) {
    const { error } = await db().from("round_tables").delete().eq("organization_id", orgId).in("id", gone);
    if (error) throw new Error("That table already has scores, so it can't be removed.");
  }
  for (const t of layout.filter((l) => byNumber.has(l.table))) {
    must(await db().from("round_tables").update({ size: t.size }).eq("organization_id", orgId).eq("id", byNumber.get(t.table)!));
  }
  await insertSeats(orgId, roundId, layout, credited, byNumber);
  must(await db().from("rounds").update({ updated_at: now() }).eq("organization_id", orgId).eq("id", roundId));
  await pingLive(orgId);
}

/** Adds the tables a layout needs (skipping ones already saved) and seats everyone. */
async function insertSeats(orgId: string, roundId: string, layout: Layout, credited: Record<string, string>,
  saved: Map<number, string> = new Map()) {
  const fresh = layout.filter((t) => !saved.has(t.table));
  const anyMixed = fresh.some((t) => t.mixed);
  const added = fresh.length ? must(await db().from("round_tables").insert(fresh.map((t) => ({
    organization_id: orgId, round_id: roundId, table_number: t.table, size: t.size,
    // Only sent for "By skill level" rounds with a mixed table (needs migration 0015).
    // This is how the table looked when built. The Seating screen works out Mixed from who is seated now.
    ...(anyMixed ? { mixed: !!t.mixed } : {}),
  }))).select("id,table_number")) as { id: string; table_number: number }[] : [];
  const tableId = new Map([...saved, ...added.map((t) => [t.table_number, t.id] as const)]);
  const seats = layout.flatMap((t) => Object.entries(t.seats).map(([wind, member]) => ({
    organization_id: orgId, round_id: roundId, table_id: tableId.get(t.table), wind,
    credited_member_id: credited[`${t.table}${wind}`] ?? member, played_by_member_id: member,
  })));
  if (seats.length) must(await db().from("seats").insert(seats));
}

export async function publishRound(orgId: string, roundId: string) {
  must(await db().from("rounds").update({ status: "published", updated_at: now() }).eq("organization_id", orgId).eq("id", roundId));
  await pingLive(orgId);
}

export async function deleteRound(orgId: string, roundId: string) {
  must(await db().from("rounds").delete().eq("organization_id", orgId).eq("id", roundId));
}

/** One round with its session (and league). */
export async function getRound(orgId: string, roundId: string): Promise<{ round: Round; leagueSession: SessionFull } | null> {
  if (!isId(roundId)) return null;
  const row = must(await db().from("rounds").select("session_id").eq("organization_id", orgId).eq("id", roundId).maybeSingle()) as
    { session_id: string } | null;
  if (!row) return null;
  const [leagueSession, rounds] = await Promise.all([getLeagueSession(orgId, row.session_id), listRounds(orgId, row.session_id)]);
  const round = rounds.find((r) => r.id === roundId);
  return leagueSession && round ? { round, leagueSession: leagueSession } : null;
}

/** Permanently deletes a league with its sessions, check-ins and tables. Players stay on the roster.
 *  The database refuses if any round has scores (games keep their rounds). */
export async function deleteLeague(orgId: string, id: string) {
  must(await db().from("events").delete().eq("organization_id", orgId).eq("id", id));
}

/** Hides a league (and its sessions) without losing any scores. */
export async function archiveLeague(orgId: string, id: string) {
  must(await db().from("events").update({ status: "archived", updated_at: now() }).eq("organization_id", orgId).eq("id", id));
}

/** Sessions not closed yet (planned, check-in or playing), soonest first, optionally only in these seasons.
 *  Archived leagues and ended seasons are left out. Used by the Subs screens. */
export async function upcomingSessions(orgId: string, seasonIds?: string[]): Promise<SessionFull[]> {
  let q = db().from("sessions").select(FULL).eq("organization_id", orgId).in("status", ["scheduled", "check_in", "live"])
    .eq("events.status", "active").eq("seasons.status", "active");
  if (seasonIds) {
    if (!seasonIds.length) return [];
    q = q.in("season_id", seasonIds);
  }
  const rows = must(await q.order("date").order("number")) as FullRow[];
  return rows.map(toFull);
}
