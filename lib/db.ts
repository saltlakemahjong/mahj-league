// Data layer. Every function here is the ONLY way pages touch data.
// Uses Supabase with the server-only secret key, which bypasses Row Level
// Security, so EVERY query below filters by organization_id explicitly.
// Tables: supabase/migrations/0001_people_and_sign_in.sql

import "server-only";
import { serviceDb } from "./supabase";
import { FIRST_ORG } from "./first-org";
import type { PlanId, PlanStatus } from "./plan";
import { staffRoleOf, type StaffRole } from "./permissions";

export type Role = "owner" | "admin" | "team" | "player" | "sub";

export type Organization = {
  id: string; name: string; slug: string; timezone: string;
  season_ends_on: string; // players stay signed in until this date
  contact_email?: string | null; // shown to players (migration 0006)
  /** Plan and access (migration 0007, rules in lib/plan.ts). */
  plan?: PlanId; plan_status?: PlanStatus; access_ends_on?: string | null;
  created_at: string; updated_at: string;
};

export type OrgTheme = {
  organization_id: string;
  primary: string; secondary: string; accent: string; background: string; text: string; alert: string;
  heading_font: string; body_font: string; logo_url: string | null; favicon_url?: string | null;
  header_style: "striped" | "plain";
};

export type Member = {
  id: string; organization_id: string;
  first_name: string; last_name: string; email: string | null; phone: string | null;
  auth_user_id: string | null; // Owners, Admins and Team members only
  pin_hash: string | null; pin_set_at: string | null;
  pin_failed_attempts: number; pin_locked_until: string | null;
  is_active: boolean; created_at: string; updated_at: string;
  /** Player level (migration 0015). Admins and Team members only: never send to phones or the TV. */
  level_id?: string | null;
};

export type MemberWithRoles = Member & { roles: Role[] };

export type RosterImport = {
  id: string; organization_id: string; file_name: string;
  status: "preview" | "applied" | "cancelled";
  rows_total: number; rows_added: number; rows_matched: number; rows_skipped: number;
  plan: unknown; created_by: string | null; created_at: string;
};

const db = () => serviceDb();
const now = () => new Date().toISOString();

function must<T>(res: { data: T; error: { message: string } | null }): T {
  if (res.error) throw new Error(`Database error: ${res.error.message}`);
  return res.data;
}

// ---------- Organizations ----------
export async function getOrgBySlug(slug: string): Promise<Organization | null> {
  return must(await db().from("organizations").select("*").eq("slug", slug).maybeSingle());
}

export async function getTheme(orgId: string): Promise<OrgTheme | null> {
  return must(await db().from("org_themes").select("*").eq("organization_id", orgId).maybeSingle());
}

export async function hasAnyOrganization(): Promise<boolean> {
  const { count, error } = await db().from("organizations").select("id", { count: "exact", head: true });
  if (error) throw new Error(`Database error: ${error.message}`);
  return (count ?? 0) > 0;
}

/**
 * First-run setup: creates the first organization, its theme, and the Owner's
 * Supabase Auth login. Only allowed while there are no organizations.
 */
export async function createFirstOrganization(admin: { first_name: string; last_name: string; email: string; password: string }) {
  if (await hasAnyOrganization()) throw new Error("Setup has already been done.");
  const { data: created, error } = await db().auth.admin.createUser({
    email: admin.email, password: admin.password, email_confirm: true,
  });
  if (error || !created.user) throw new Error(error?.message ?? "Could not create the login.");
  const org = must(await db().from("organizations").insert(FIRST_ORG.org).select().single()) as Organization;
  must(await db().from("org_themes").insert({ organization_id: org.id, ...FIRST_ORG.theme }));
  const member = must(await db().from("members").insert({
    organization_id: org.id, first_name: admin.first_name, last_name: admin.last_name,
    email: admin.email.toLowerCase(), auth_user_id: created.user.id,
  }).select().single()) as Member;
  must(await db().from("member_roles").insert([
    { organization_id: org.id, member_id: member.id, role: "owner" },
    { organization_id: org.id, member_id: member.id, role: "admin" },
  ]));
  return org;
}

// ---------- Admins ----------
/** The member record and console role, if this Supabase Auth user is an active Owner, Admin or Team member. */
export async function getAdminForAuthUser(authUserId: string): Promise<{ member: Member; org: Organization; role: StaffRole } | null> {
  const row = must(await db().from("members")
    .select("*, member_roles(role), organizations(*)")
    .eq("auth_user_id", authUserId).eq("is_active", true).maybeSingle()) as
    (Member & { member_roles: { role: Role }[]; organizations: Organization }) | null;
  const role = row && staffRoleOf(row.member_roles.map((r) => r.role));
  if (!row || !role) return null;
  const { member_roles: _r, organizations: org, ...member } = row;
  return { member, org, role };
}

// ---------- Members ----------
type MemberRow = Member & { member_roles: { role: Role }[] };
const withRoles = ({ member_roles, ...m }: MemberRow): MemberWithRoles => ({ ...m, roles: member_roles.map((r) => r.role) });

export async function listMembers(orgId: string): Promise<MemberWithRoles[]> {
  const rows = must(await db().from("members").select("*, member_roles(role)")
    .eq("organization_id", orgId).order("first_name").order("last_name")) as MemberRow[];
  return rows.map(withRoles);
}

export async function getMember(orgId: string, id: string): Promise<MemberWithRoles | null> {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  const row = must(await db().from("members").select("*, member_roles(role)")
    .eq("organization_id", orgId).eq("id", id).maybeSingle()) as MemberRow | null;
  return row ? withRoles(row) : null;
}

type MemberInput = { first_name: string; last_name: string; email: string | null; phone: string | null; level_id?: string | null };

/** Adds one or many members with a role each. */
export async function addMembers(orgId: string, people: MemberInput[], role: Role = "player"): Promise<string[]> {
  if (people.length === 0) return [];
  const rows = must(await db().from("members")
    .insert(people.map((p) => ({ ...p, organization_id: orgId }))).select("id")) as { id: string }[];
  must(await db().from("member_roles").insert(rows.map((r) => ({ organization_id: orgId, member_id: r.id, role }))));
  return rows.map((r) => r.id);
}

export async function updateMember(orgId: string, id: string, patch: Partial<MemberInput>, roles?: Role[]) {
  must(await db().from("members").update({ ...patch, updated_at: now() }).eq("organization_id", orgId).eq("id", id));
  if (roles) {
    // Only Player/Sub are edited here; Owner/Admin/Team member roles are left alone.
    must(await db().from("member_roles").delete().eq("organization_id", orgId).eq("member_id", id).in("role", ["player", "sub"]));
    if (roles.length) {
      must(await db().from("member_roles").insert(roles.map((role) => ({ organization_id: orgId, member_id: id, role }))));
    }
  }
}

export async function deleteMember(orgId: string, id: string) {
  // Never delete an Admin login from the roster screen.
  must(await db().from("members").delete().eq("organization_id", orgId).eq("id", id).is("auth_user_id", null));
}

// ---------- Player PIN + device sessions ----------
export const MAX_PIN_TRIES = 5;
export const LOCK_MINUTES = 15;

/** First-use only: succeeds only if no PIN is set yet. Admin must reset to change. */
export async function setMemberPin(orgId: string, id: string, pinHash: string): Promise<boolean> {
  const rows = must(await db().from("members")
    .update({ pin_hash: pinHash, pin_set_at: now(), pin_failed_attempts: 0, pin_locked_until: null })
    .eq("organization_id", orgId).eq("id", id).eq("is_active", true).is("pin_hash", null).select("id")) as unknown[];
  return rows.length === 1;
}

/** The player changes their own PIN (the old one was already checked). */
export async function changeMemberPin(orgId: string, id: string, pinHash: string) {
  must(await db().from("members")
    .update({ pin_hash: pinHash, pin_set_at: now(), pin_failed_attempts: 0, pin_locked_until: null, updated_at: now() })
    .eq("organization_id", orgId).eq("id", id));
}

export async function recordPinAttempt(orgId: string, m: Member, ok: boolean) {
  let patch: Partial<Member> = { pin_failed_attempts: 0, pin_locked_until: null };
  if (!ok) {
    const tries = m.pin_failed_attempts + 1;
    patch = tries >= MAX_PIN_TRIES
      ? { pin_failed_attempts: 0, pin_locked_until: new Date(Date.now() + LOCK_MINUTES * 60_000).toISOString() }
      : { pin_failed_attempts: tries };
  }
  must(await db().from("members").update(patch).eq("organization_id", orgId).eq("id", m.id));
}

export const isLocked = (m: Member) => !!m.pin_locked_until && new Date(m.pin_locked_until) > new Date();

/** Admin reset: clears the PIN and signs the player out on every phone. */
export async function resetMemberPin(orgId: string, id: string) {
  must(await db().from("members")
    .update({ pin_hash: null, pin_set_at: null, pin_failed_attempts: 0, pin_locked_until: null, updated_at: now() })
    .eq("organization_id", orgId).eq("id", id));
  must(await db().from("device_sessions").update({ revoked_at: now() })
    .eq("organization_id", orgId).eq("member_id", id).is("revoked_at", null));
}

export async function createDeviceSession(orgId: string, memberId: string, tokenHash: string, expiresAt: Date, label: string | null) {
  must(await db().from("device_sessions").insert({
    organization_id: orgId, member_id: memberId, token_hash: tokenHash, device_label: label, expires_at: expiresAt.toISOString(),
  }));
}

export async function getPlayerBySession(orgId: string, tokenHash: string): Promise<Member | null> {
  const row = must(await db().from("device_sessions").select("members(*)")
    .eq("organization_id", orgId).eq("token_hash", tokenHash).is("revoked_at", null)
    .gt("expires_at", now()).maybeSingle()) as { members: Member } | null;
  return row?.members?.is_active ? row.members : null;
}

export async function revokeDeviceSession(tokenHash: string) {
  must(await db().from("device_sessions").update({ revoked_at: now() }).eq("token_hash", tokenHash));
}

// ---------- Roster imports ----------
export async function createRosterImport(rec: Omit<RosterImport, "id" | "created_at">): Promise<RosterImport> {
  return must(await db().from("roster_imports").insert(rec).select().single()) as RosterImport;
}

export async function getRosterImport(orgId: string, id: string): Promise<RosterImport | null> {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  return must(await db().from("roster_imports").select("*").eq("organization_id", orgId).eq("id", id).maybeSingle());
}

/** Save the column choices and the add / update / skip list on a preview import. */
export async function updateRosterImport(orgId: string, id: string,
  patch: Pick<RosterImport, "plan" | "rows_total" | "rows_added" | "rows_matched" | "rows_skipped">) {
  must(await db().from("roster_imports").update(patch).eq("organization_id", orgId).eq("id", id).eq("status", "preview"));
}

export async function setRosterImportStatus(orgId: string, id: string, status: RosterImport["status"]) {
  must(await db().from("roster_imports").update({ status }).eq("organization_id", orgId).eq("id", id));
}
