// Data layer for leagues, sessions, check-in and seating.
// Same rules as lib/db.ts: secret key on the server, so EVERY query filters by
// organization_id explicitly. Tables: supabase/migrations/0002_leagues_checkin_seating.sql

import "server-only";
import { pingLive } from "./live-ping";
import { serviceDb } from "./supabase";
import type { Layout, Method, Wind } from "./seating";
import type { TimerState } from "./timer";

export type League = {
  id: string; organization_id: string; name: string;
  round1_method: "random" | "seeded"; seating_method: "rotation" | "ranked";
  avoid_repeats: boolean; rounds_per_session: number; status: "active" | "archived";
  /** Scoring rules (lib/games.ts ScoringRules). Missing values use the NMJL default. */
  scoring?: Record<string, number> | null; auto_confirm_minutes?: number | null;
  /** Round length and best-N games counted (migration 0004). Missing = 60 minutes, best 3. */
  round_minutes?: number | null; games_counted?: number | null;
};
export type Session = {
  id: string; organization_id: string; event_id: string; number: number; date: string;
  status: "check_in" | "live" | "closed";
};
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
  /** Session opened by calling time on this (last) round, so Undo can remove it. */
  opened_session_id: string | null;
};

export const roundMinutes = (l: Pick<League, "round_minutes">) => l.round_minutes ?? 60;
export const gamesCounted = (l: Pick<League, "games_counted">) => l.games_counted ?? 3;

const db = () => serviceDb();
const now = () => new Date().toISOString();
const isId = (id: string) => /^[0-9a-f-]{36}$/i.test(id);

function must<T>(res: { data: T; error: { message: string } | null }): T {
  if (res.error) throw new Error(`Database error: ${res.error.message}`);
  return res.data;
}

// ---------- Leagues ----------
export async function listLeagues(orgId: string): Promise<League[]> {
  return must(await db().from("events").select("*").eq("organization_id", orgId).eq("status", "active").order("created_at")) as League[];
}

export async function getLeague(orgId: string, id: string): Promise<League | null> {
  if (!isId(id)) return null;
  return must(await db().from("events").select("*").eq("organization_id", orgId).eq("id", id).maybeSingle());
}

/** Creates a league and registers every active Player on the roster. */
export async function createLeague(orgId: string, input: Pick<League, "name" | "seating_method" | "avoid_repeats">, playerIds: string[]) {
  const ev = must(await db().from("events").insert({ organization_id: orgId, ...input }).select().single()) as League;
  if (playerIds.length) await registerMembers(orgId, ev.id, playerIds);
  return ev;
}

export async function updateLeague(orgId: string, id: string, patch: Partial<Pick<League, "name" | "seating_method" | "avoid_repeats">>) {
  must(await db().from("events").update({ ...patch, updated_at: now() }).eq("organization_id", orgId).eq("id", id));
}

export async function listRegistrations(orgId: string, eventId: string): Promise<string[]> {
  const rows = must(await db().from("event_registrations").select("member_id").eq("organization_id", orgId).eq("event_id", eventId)) as { member_id: string }[];
  return rows.map((r) => r.member_id);
}

export async function registerMembers(orgId: string, eventId: string, memberIds: string[]) {
  must(await db().from("event_registrations").upsert(
    memberIds.map((member_id) => ({ organization_id: orgId, event_id: eventId, member_id })),
    { onConflict: "event_id,member_id", ignoreDuplicates: true },
  ));
}

export async function unregisterMember(orgId: string, eventId: string, memberId: string) {
  must(await db().from("event_registrations").delete().eq("organization_id", orgId).eq("event_id", eventId).eq("member_id", memberId));
}

/** League ids this member is registered in. */
export async function leaguesForMember(orgId: string, memberId: string): Promise<string[]> {
  const rows = must(await db().from("event_registrations").select("event_id").eq("organization_id", orgId).eq("member_id", memberId)) as { event_id: string }[];
  return rows.map((r) => r.event_id);
}

// ---------- Sessions ----------
export async function listSessions(orgId: string, eventId: string): Promise<Session[]> {
  return must(await db().from("sessions").select("*").eq("organization_id", orgId).eq("event_id", eventId).order("number")) as Session[];
}

export async function getSession(orgId: string, id: string): Promise<(Session & { league: League }) | null> {
  if (!isId(id)) return null;
  const row = must(await db().from("sessions").select("*, events(*)").eq("organization_id", orgId).eq("id", id).maybeSingle()) as
    (Session & { events: League }) | null;
  if (!row) return null;
  const { events, ...s } = row;
  return { ...s, league: events };
}

export async function createSession(orgId: string, eventId: string, date: string): Promise<Session> {
  const existing = await listSessions(orgId, eventId);
  const number = existing.reduce((n, s) => Math.max(n, s.number), 0) + 1;
  return must(await db().from("sessions").insert({ organization_id: orgId, event_id: eventId, number, date }).select().single()) as Session;
}

export async function setSessionStatus(orgId: string, id: string, status: Session["status"]) {
  must(await db().from("sessions").update({ status, updated_at: now() }).eq("organization_id", orgId).eq("id", id));
  await pingLive(orgId);
}

/** Sessions that are open (not closed) in any of these leagues. */
export async function openSessions(orgId: string, eventIds?: string[]): Promise<(Session & { league: League })[]> {
  let q = db().from("sessions").select("*, events!inner(*)").eq("organization_id", orgId).neq("status", "closed")
    .eq("events.status", "active"); // archived leagues are hidden
  if (eventIds) {
    if (!eventIds.length) return [];
    q = q.in("event_id", eventIds);
  }
  const rows = must(await q.order("date")) as (Session & { events: League })[];
  return rows.map(({ events, ...s }) => ({ ...s, league: events }));
}

// ---------- Check-in ----------
export async function listAttendance(orgId: string, sessionId: string): Promise<Attendance[]> {
  return must(await db().from("attendance").select("member_id,status,previous_status,is_walk_in,checked_in_at,updated_via")
    .eq("organization_id", orgId).eq("session_id", sessionId)) as Attendance[];
}

export async function setAttendance(orgId: string, sessionId: string, memberId: string, status: AttendanceStatus,
  by: { via: "phone" | "admin"; memberId: string | null; walkIn?: boolean }) {
  const cur = must(await db().from("attendance").select("status,checked_in_at,is_walk_in")
    .eq("organization_id", orgId).eq("session_id", sessionId).eq("member_id", memberId).maybeSingle()) as
    { status: AttendanceStatus; checked_in_at: string | null; is_walk_in: boolean } | null;
  if (cur?.status === status) return;
  must(await db().from("attendance").upsert({
    organization_id: orgId, session_id: sessionId, member_id: memberId, status,
    previous_status: cur?.status ?? null,
    is_walk_in: by.walkIn ?? cur?.is_walk_in ?? false,
    // Keep the first time they arrived so check-in order stays fair.
    checked_in_at: status === "here" ? (cur?.checked_in_at ?? now()) : (cur?.checked_in_at ?? null),
    updated_via: by.via, updated_by: by.memberId, updated_at: now(),
  }, { onConflict: "session_id,member_id" }));
  await pingLive(orgId);
}

/** Admin "Undo": back to the previous status (or to not checked in). */
export async function undoAttendance(orgId: string, sessionId: string, memberId: string) {
  const q = () => db().from("attendance");
  const cur = must(await q().select("previous_status").eq("organization_id", orgId).eq("session_id", sessionId).eq("member_id", memberId).maybeSingle()) as
    { previous_status: AttendanceStatus | null } | null;
  if (!cur) return;
  if (!cur.previous_status) {
    must(await q().delete().eq("organization_id", orgId).eq("session_id", sessionId).eq("member_id", memberId));
  } else {
    must(await q().update({ status: cur.previous_status, previous_status: null, updated_via: "admin", updated_at: now() })
      .eq("organization_id", orgId).eq("session_id", sessionId).eq("member_id", memberId));
  }
  await pingLive(orgId);
}

// ---------- Rounds and seating ----------
type SeatRow = { wind: Wind; credited_member_id: string; played_by_member_id: string };
type RoundRow = Omit<Round, "layout" | "credited" | "timer" | "opened_session_id"> & Partial<TimerState> & {
  opened_session_id?: string | null;
  round_tables: { table_number: number; size: 3 | 4; seats: SeatRow[] }[];
};

export async function listRounds(orgId: string, sessionId: string): Promise<Round[]> {
  const rows = must(await db().from("rounds")
    // "*" so this still works before migration 0004 adds the timer columns.
    .select("*, round_tables(table_number,size, seats(wind,credited_member_id,played_by_member_id))")
    .eq("organization_id", orgId).eq("session_id", sessionId).order("number")) as RoundRow[];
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
      table: t.table_number, size: t.size,
      seats: Object.fromEntries(t.seats.map((s) => {
        if (s.credited_member_id !== s.played_by_member_id) credited[`${t.table_number}${s.wind}`] = s.credited_member_id;
        return [s.wind, s.played_by_member_id];
      })),
    }));
    return { ...r, layout, credited, timer };
  });
}

/** Every round of every session in a league (for season standings). */
export async function listLeagueRounds(orgId: string, eventId: string): Promise<{ id: string; session_id: string; number: number }[]> {
  const rows = must(await db().from("rounds").select("id,session_id,number, sessions!rounds_session_id_fkey!inner(event_id)")
    .eq("organization_id", orgId).eq("sessions.event_id", eventId)) as { id: string; session_id: string; number: number }[];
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

/** Removes a session nobody has used yet (Undo after calling time on the last round). */
export async function deleteEmptySession(orgId: string, id: string): Promise<boolean> {
  const [att, rounds] = await Promise.all([
    db().from("attendance").select("id", { count: "exact", head: true }).eq("organization_id", orgId).eq("session_id", id),
    db().from("rounds").select("id", { count: "exact", head: true }).eq("organization_id", orgId).eq("session_id", id),
  ]);
  if ((att.count ?? 0) > 0 || (rounds.count ?? 0) > 0) return false;
  must(await db().from("sessions").delete().eq("organization_id", orgId).eq("id", id));
  return true;
}

/** Saves (or replaces) a round's tables. Replacing is how "Regenerate" works. */
export async function saveRound(orgId: string, sessionId: string, number: number, method: Method, layout: Layout, notes: string[],
  credited: Record<string, string> = {}) {
  must(await db().from("rounds").delete().eq("organization_id", orgId).eq("session_id", sessionId).eq("number", number));
  const round = must(await db().from("rounds").insert({
    organization_id: orgId, session_id: sessionId, number, seating_method: method, notes,
  }).select("id").single()) as { id: string };
  await insertSeats(orgId, round.id, layout, credited);
  await pingLive(orgId);
  return round.id;
}

/** Replaces a round's tables after an Admin seat change. Keeps the round (and whether it's on phones). */
export async function rewriteRoundSeats(orgId: string, roundId: string, layout: Layout, credited: Record<string, string>) {
  must(await db().from("round_tables").delete().eq("organization_id", orgId).eq("round_id", roundId));
  await insertSeats(orgId, roundId, layout, credited);
  must(await db().from("rounds").update({ updated_at: now() }).eq("organization_id", orgId).eq("id", roundId));
  await pingLive(orgId);
}

async function insertSeats(orgId: string, roundId: string, layout: Layout, credited: Record<string, string>) {
  const tables = must(await db().from("round_tables").insert(layout.map((t) => ({
    organization_id: orgId, round_id: roundId, table_number: t.table, size: t.size,
  }))).select("id,table_number")) as { id: string; table_number: number }[];
  const tableId = new Map(tables.map((t) => [t.table_number, t.id]));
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
export async function getRound(orgId: string, roundId: string): Promise<{ round: Round; session: Session & { league: League } } | null> {
  if (!isId(roundId)) return null;
  const row = must(await db().from("rounds").select("session_id").eq("organization_id", orgId).eq("id", roundId).maybeSingle()) as
    { session_id: string } | null;
  if (!row) return null;
  const [session, rounds] = await Promise.all([getSession(orgId, row.session_id), listRounds(orgId, row.session_id)]);
  const round = rounds.find((r) => r.id === roundId);
  return session && round ? { round, session } : null;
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
