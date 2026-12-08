// Data layer for the Platform Owner console: every club, plans, branding resets,
// club Admin logins, new clubs, and the platform audit log.
// Uses the secret key. Only call it after checking the caller is a Platform Owner
// (lib/auth.ts getPlatformOwner). Tables: supabase/migrations/0008_platform_owner.sql

import "server-only";
import { serviceDb } from "./supabase";
import type { Organization } from "./db";
import type { PlanId } from "./plan";
import { DEFAULT_THEME } from "./theme";
import { checkResult, MIGRATION_CHECKS, migrationState, type CheckResult, type MigrationCheck, type MigrationState } from "./migrations";

const db = () => serviceDb();
const now = () => new Date().toISOString();

function must<T>(res: { data: T; error: { message: string } | null }): T {
  if (res.error) throw new Error(`Database error: ${res.error.message}`);
  return res.data;
}

// ---------- Platform Owners ----------
export async function isPlatformOwner(authUserId: string): Promise<boolean> {
  const { data, error } = await db().from("platform_owners").select("id").eq("auth_user_id", authUserId).maybeSingle();
  if (error) return false; // table not created yet = nobody is
  return !!data;
}

// ---------- Audit ----------
export type PlatformAudit = { id: string; actor_email: string | null; organization_id: string | null; action: string; details: Record<string, unknown>; created_at: string };

export async function logPlatform(actor: { authUserId: string; email: string | null }, orgId: string | null, action: string, details: Record<string, unknown> = {}) {
  must(await db().from("platform_audit_log").insert({
    actor_auth_user_id: actor.authUserId, actor_email: actor.email, organization_id: orgId, action, details,
  }));
}

export async function listPlatformAudit(orgId?: string, limit = 30): Promise<PlatformAudit[]> {
  let q = db().from("platform_audit_log").select("id,actor_email,organization_id,action,details,created_at").order("created_at", { ascending: false }).limit(limit);
  if (orgId) q = q.eq("organization_id", orgId);
  return must(await q) as PlatformAudit[];
}

// ---------- Clubs ----------
export async function getOrgById(id: string): Promise<Organization | null> {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  return must(await db().from("organizations").select("*").eq("id", id).maybeSingle());
}

export type ClubRow = Organization & { leagues: number; players: number };

/** Every club with its plan and how many leagues and players it has. */
export async function listClubs(): Promise<ClubRow[]> {
  const orgs = must(await db().from("organizations").select("*").order("name")) as Organization[];
  const [events, roles] = await Promise.all([
    db().from("events").select("organization_id").eq("type", "league").eq("status", "active"),
    db().from("member_roles").select("organization_id").eq("role", "player"),
  ]);
  const count = (rows: { organization_id: string }[] | null, id: string) => (rows ?? []).filter((r) => r.organization_id === id).length;
  return orgs.map((o) => ({ ...o, leagues: count(must(events), o.id), players: count(must(roles), o.id) }));
}

export type NewClub = {
  name: string; slug: string; timezone: string; plan: PlanId; access_ends_on: string | null;
  admin: { first_name: string; last_name: string; email: string; password: string };
};

/** Creates a club on the product's default look, and its first Admin (as the club's Owner). */
export async function createClub(c: NewClub): Promise<Organization> {
  const taken = must(await db().from("organizations").select("id").eq("slug", c.slug).maybeSingle());
  if (taken) throw new Error("slug");
  const { data: created, error } = await db().auth.admin.createUser({ email: c.admin.email.toLowerCase(), password: c.admin.password, email_confirm: true });
  if (error || !created.user) throw new Error(/already|registered|exists/i.test(error?.message ?? "") ? "email" : error?.message ?? "login");
  try {
    // Phones stay signed in until this date; a year out, or the end of a Season Pass.
    const yearOut = new Date(Date.now() + 365 * 86_400_000).toISOString().slice(0, 10);
    const org = must(await db().from("organizations").insert({
      name: c.name, slug: c.slug, timezone: c.timezone, season_ends_on: c.access_ends_on ?? yearOut,
      plan: c.plan, access_ends_on: c.plan === "season_pass" ? c.access_ends_on : null,
    }).select().single()) as Organization;
    must(await db().from("org_themes").insert({ organization_id: org.id, ...DEFAULT_THEME, favicon_url: null }));
    const m = must(await db().from("members").insert({
      organization_id: org.id, first_name: c.admin.first_name, last_name: c.admin.last_name,
      email: c.admin.email.toLowerCase(), auth_user_id: created.user.id,
    }).select("id").single()) as { id: string };
    must(await db().from("member_roles").insert([
      { organization_id: org.id, member_id: m.id, role: "owner" },
      { organization_id: org.id, member_id: m.id, role: "admin" },
    ]));
    return org;
  } catch (e) {
    await db().auth.admin.deleteUser(created.user.id);
    throw e;
  }
}

// ---------- Plans ----------
export async function setPlan(orgId: string, patch: { plan?: PlanId; access_ends_on?: string | null; plan_status?: "active" | "locked" }) {
  must(await db().from("organizations").update({ ...patch, plan_updated_at: now(), updated_at: now() }).eq("id", orgId));
}

// ---------- Branding ----------
/** Back to the product's default look: colors, fonts, plain top bar, no logo or icon. */
export async function resetBranding(orgId: string) {
  must(await db().from("org_themes").upsert({ organization_id: orgId, ...DEFAULT_THEME, favicon_url: null, updated_at: now() }, { onConflict: "organization_id" }));
}

// ---------- Club logins (Owner, Admins, Team members) ----------
/** Sets a new password for a club Admin or Team member login (they can't receive email yet, so it's told in person). */
export async function resetAdminPassword(orgId: string, memberId: string, password: string): Promise<string> {
  const m = must(await db().from("members").select("auth_user_id,email").eq("organization_id", orgId).eq("id", memberId).maybeSingle()) as
    { auth_user_id: string | null; email: string | null } | null;
  if (!m?.auth_user_id) throw new Error("nologin");
  const { error } = await db().auth.admin.updateUserById(m.auth_user_id, { password });
  if (error) throw new Error(error.message);
  return m.email ?? "";
}

/** Changes the email a club Admin or Team member signs in with. */
export async function changeAdminEmail(orgId: string, memberId: string, email: string): Promise<string> {
  const m = must(await db().from("members").select("auth_user_id,email").eq("organization_id", orgId).eq("id", memberId).maybeSingle()) as
    { auth_user_id: string | null; email: string | null } | null;
  if (!m?.auth_user_id) throw new Error("nologin");
  const { error } = await db().auth.admin.updateUserById(m.auth_user_id, { email: email.toLowerCase(), email_confirm: true });
  if (error) throw new Error(/already|registered|exists/i.test(error.message) ? "email" : error.message);
  must(await db().from("members").update({ email: email.toLowerCase(), updated_at: now() }).eq("organization_id", orgId).eq("id", memberId));
  return m.email ?? "";
}

// ---------- Migrations ----------
export type MigrationStatus = { file: string; state: MigrationState; results: CheckResult[] };

/** Which migrations have been applied to this database. Read-only (lib/migrations.ts). */
export async function checkMigrations(): Promise<MigrationStatus[]> {
  const run = async (c: MigrationCheck): Promise<CheckResult> => {
    try {
      const { error } = "fn" in c
        ? await db().rpc(c.fn, c.args)
        : "enumValue" in c
          ? await db().from(c.table).select(c.column).eq(c.column, c.enumValue).limit(0)
          : await db().from(c.table).select(c.column).limit(0);
      return checkResult(c, error);
    } catch (e) {
      return checkResult(c, { message: e instanceof Error ? e.message : String(e) });
    }
  };
  return Promise.all(MIGRATION_CHECKS.map(async (m) => {
    const results = await Promise.all(m.checks.map(run));
    return { file: m.file, state: migrationState(results), results };
  }));
}
