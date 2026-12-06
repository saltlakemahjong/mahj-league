// Data layer for subs: availability per session, sub requests, bookings (sub_assignments).
// Same rules as lib/db.ts: secret key on the server, so EVERY query filters by
// organization_id explicitly. Tables: supabase/migrations/0009_subs.sql
// Rules (pure, tested): lib/subs.ts

import "server-only";
import { pingLive } from "./live-ping";
import { serviceDb } from "./supabase";
import type { Booking } from "./subs";

export type SubRequest = {
  id: string; session_id: string; member_id: string; from_round: number; requested_sub_id: string | null;
  note: string | null; status: "pending" | "approved" | "declined" | "cancelled"; assigned_sub_id: string | null;
  decided_by: string | null; decided_at: string | null; created_at: string;
};
export type SubAssignment = Booking & { id: string; session_id: string; request_id: string | null; created_at: string };

const db = () => serviceDb();
const now = () => new Date().toISOString();
const isId = (id: string) => /^[0-9a-f-]{36}$/i.test(id);

/** True when the error means migration 0009 hasn't been run yet. */
const missingTable = (e: { message: string; code?: string } | null) =>
  !!e && (e.code === "42P01" || e.code === "PGRST205" || /sub_(requests|assignments|availability)/.test(e.message));

function must<T>(res: { data: T; error: { message: string } | null }): T {
  if (res.error) throw new Error(`Database error: ${res.error.message}`);
  return res.data;
}

/** Reads that return nothing (instead of failing) before migration 0009 is run, so other screens keep working. */
function orEmpty<T>(res: { data: T[] | null; error: { message: string; code?: string } | null }): T[] {
  if (missingTable(res.error)) return [];
  return must(res) ?? [];
}

export async function subsReady(orgId: string): Promise<boolean> {
  const { error } = await db().from("sub_requests").select("id").eq("organization_id", orgId).limit(1);
  if (missingTable(error)) return false;
  if (error) throw new Error(`Database error: ${error.message}`);
  return true;
}

// ---------- Availability ----------
/** session -> member -> can play */
export async function listAvailability(orgId: string, leagueSessionIds: string[]): Promise<Map<string, Map<string, boolean>>> {
  const out = new Map<string, Map<string, boolean>>();
  if (!leagueSessionIds.length) return out;
  const rows = orEmpty(await db().from("sub_availability").select("session_id,member_id,available")
    .eq("organization_id", orgId).in("session_id", leagueSessionIds)) as { session_id: string; member_id: string; available: boolean }[];
  for (const r of rows) {
    if (!out.has(r.session_id)) out.set(r.session_id, new Map());
    out.get(r.session_id)!.set(r.member_id, r.available);
  }
  return out;
}

export async function setAvailability(orgId: string, leagueSessionId: string, memberId: string, available: boolean) {
  must(await db().from("sub_availability").upsert(
    { organization_id: orgId, session_id: leagueSessionId, member_id: memberId, available, updated_at: now() },
    { onConflict: "session_id,member_id" },
  ));
}

// ---------- Requests ----------
export async function listRequests(orgId: string, opts: { leagueSessionIds?: string[]; memberId?: string; status?: SubRequest["status"][] } = {}): Promise<SubRequest[]> {
  let q = db().from("sub_requests").select("*").eq("organization_id", orgId);
  if (opts.leagueSessionIds) {
    if (!opts.leagueSessionIds.length) return [];
    q = q.in("session_id", opts.leagueSessionIds);
  }
  if (opts.memberId) q = q.eq("member_id", opts.memberId);
  if (opts.status) q = q.in("status", opts.status);
  return orEmpty(await q.order("created_at", { ascending: false })) as SubRequest[];
}

export async function getRequest(orgId: string, id: string): Promise<SubRequest | null> {
  if (!isId(id)) return null;
  return must(await db().from("sub_requests").select("*").eq("organization_id", orgId).eq("id", id).maybeSingle());
}

export async function createRequest(orgId: string, r: Pick<SubRequest, "session_id" | "member_id" | "from_round" | "requested_sub_id" | "note">) {
  must(await db().from("sub_requests").insert({ organization_id: orgId, ...r }));
  await pingLive(orgId);
}

/** Decide a pending request. Returns false if it was already handled. */
export async function decideRequest(orgId: string, id: string, status: "approved" | "declined" | "cancelled",
  by: string | null, assignedSubId: string | null = null): Promise<boolean> {
  const rows = must(await db().from("sub_requests")
    .update({ status, assigned_sub_id: assignedSubId, decided_by: by, decided_at: now() })
    .eq("organization_id", orgId).eq("id", id).eq("status", "pending").select("id")) as unknown[];
  await pingLive(orgId);
  return rows.length === 1;
}

// ---------- Bookings (sub_assignments) ----------
type AssignmentRow = { id: string; session_id: string; member_id: string; sub_member_id: string; from_round: number; request_id: string | null; created_at: string };
const toAssignment = (r: AssignmentRow): SubAssignment => ({
  id: r.id, session_id: r.session_id, player: r.member_id, sub: r.sub_member_id, from_round: r.from_round,
  request_id: r.request_id, created_at: r.created_at,
});

export async function listAssignments(orgId: string, leagueSessionIds: string[]): Promise<SubAssignment[]> {
  if (!leagueSessionIds.length) return [];
  const rows = orEmpty(await db().from("sub_assignments").select("*").eq("organization_id", orgId).in("session_id", leagueSessionIds)
    .order("created_at")) as AssignmentRow[];
  return rows.map(toAssignment);
}

/** Books a sub for a player for one session. Replaces any earlier booking for that player.
 *  Returns false if that sub is already booked for someone else that session. */
export async function bookSub(orgId: string, b: { session_id: string; player: string; sub: string; from_round: number; request_id: string | null; by: string }): Promise<boolean> {
  const taken = must(await db().from("sub_assignments").select("member_id").eq("organization_id", orgId)
    .eq("session_id", b.session_id).eq("sub_member_id", b.sub).maybeSingle()) as { member_id: string } | null;
  if (taken && taken.member_id !== b.player) return false;
  must(await db().from("sub_assignments").delete().eq("organization_id", orgId).eq("session_id", b.session_id).eq("member_id", b.player));
  must(await db().from("sub_assignments").insert({
    organization_id: orgId, session_id: b.session_id, member_id: b.player, sub_member_id: b.sub,
    from_round: b.from_round, request_id: b.request_id, created_by: b.by,
  }));
  await pingLive(orgId);
  return true;
}

export async function removeAssignment(orgId: string, id: string) {
  if (!isId(id)) return;
  const rows = must(await db().from("sub_assignments").delete().eq("organization_id", orgId).eq("id", id).select("request_id")) as { request_id: string | null }[];
  // The player's phone then shows no sub for that session (not "approved").
  const reqId = rows[0]?.request_id;
  if (reqId) must(await db().from("sub_requests").update({ status: "cancelled" }).eq("organization_id", orgId).eq("id", reqId));
  await pingLive(orgId);
}
