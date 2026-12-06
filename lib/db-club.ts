// Data layer for Club Settings: club details, branding (theme + logo) and the club's Admins.
// Same rules as lib/db.ts: secret key on the server, so EVERY query filters by
// organization_id explicitly. Tables: organizations, org_themes, members, member_roles;
// storage bucket "club-assets" (supabase/migrations/0006_club_settings.sql).

import "server-only";
import { serviceDb } from "./supabase";
import type { Member, OrgTheme, Role } from "./db";
import { auditRoleOf, canManageLogin, canResetPasswordOf, type StaffRole } from "./permissions";

const db = () => serviceDb();
const now = () => new Date().toISOString();
const BUCKET = "club-assets";

function must<T>(res: { data: T; error: { message: string } | null }): T {
  if (res.error) throw new Error(`Database error: ${res.error.message}`);
  return res.data;
}

// ---------- Club details ----------
export async function updateClubDetails(orgId: string, patch: { name: string; contact_email: string | null }) {
  const { error } = await db().from("organizations").update({ ...patch, updated_at: now() }).eq("id", orgId);
  if (error) throw new Error(/contact_email/.test(error.message)
    ? "Club details aren't set up in the database yet. Run supabase/migrations/0006_club_settings.sql in Supabase."
    : `Database error: ${error.message}`);
}

// ---------- Branding ----------
export type ThemeInput = Omit<OrgTheme, "organization_id">;

export async function saveTheme(orgId: string, theme: ThemeInput) {
  must(await db().from("org_themes").upsert({ organization_id: orgId, ...theme, updated_at: now() }, { onConflict: "organization_id" }));
}

export const IMAGE_TYPES: Record<string, string> = { "image/png": "png", "image/jpeg": "jpg", "image/webp": "webp" };
export const MAX_IMAGE_BYTES = 2 * 1024 * 1024;

/** Uploads a logo or favicon into the club's own folder and returns its public web address. */
export async function uploadClubImage(orgId: string, kind: "logo" | "favicon", file: File): Promise<string> {
  const ext = IMAGE_TYPES[file.type];
  if (!ext) throw new Error("type");
  if (file.size > MAX_IMAGE_BYTES) throw new Error("size");
  // A new name each time, so phones don't keep showing an old cached logo.
  const path = `${orgId}/${kind}-${Date.now()}.${ext}`;
  const { error } = await db().storage.from(BUCKET).upload(path, file, { contentType: file.type, upsert: false });
  if (error) throw new Error(/bucket/i.test(error.message)
    ? "Logo storage isn't set up yet. Run supabase/migrations/0006_club_settings.sql in Supabase."
    : `Upload failed: ${error.message}`);
  return db().storage.from(BUCKET).getPublicUrl(path).data.publicUrl;
}

// ---------- Admins ----------
export type ClubAdmin = Member & { roles: Role[] };

/** Everyone in this club who can sign in to the Admin console: Owner, Admins and Team members. */
export async function listAdmins(orgId: string): Promise<ClubAdmin[]> {
  const rows = must(await db().from("members").select("*, member_roles!inner(role)")
    .eq("organization_id", orgId).in("member_roles.role", ["owner", "admin", "team"]).order("first_name")) as (Member & { member_roles: { role: Role }[] })[];
  // The inner filter trims member_roles to owner/admin/team, which is all this list needs.
  return rows.map(({ member_roles, ...m }) => ({ ...m, roles: member_roles.map((r) => r.role) }));
}

export type AddAdminResult = { ok: true } | { ok: false; error: "email_taken" | "other"; message?: string };

/**
 * Gives someone an Admin or Team member login (email + a password chosen and shared in person).
 * If they're already on this club's roster (same email), their existing record gets the login.
 * Who may do this (only the Owner adds Admins) is checked by the caller: lib/permissions.ts canManageLogin.
 */
export async function addAdmin(orgId: string, p: { first_name: string; last_name: string; email: string; password: string }, role: "admin" | "team" = "admin"): Promise<AddAdminResult> {
  const email = p.email.toLowerCase();
  const existing = must(await db().from("members").select("id,auth_user_id").eq("organization_id", orgId).ilike("email", email).maybeSingle()) as
    { id: string; auth_user_id: string | null } | null;
  if (existing?.auth_user_id) return { ok: false, error: "email_taken" };

  const { data, error } = await db().auth.admin.createUser({ email, password: p.password, email_confirm: true });
  if (error || !data.user) {
    // The email already has a login (in this club or another one).
    if (/already|registered|exists/i.test(error?.message ?? "")) return { ok: false, error: "email_taken" };
    return { ok: false, error: "other", message: error?.message };
  }
  try {
    let memberId = existing?.id;
    if (memberId) {
      must(await db().from("members").update({ auth_user_id: data.user.id, is_active: true, updated_at: now() })
        .eq("organization_id", orgId).eq("id", memberId));
    } else {
      const m = must(await db().from("members").insert({
        organization_id: orgId, first_name: p.first_name, last_name: p.last_name, email, auth_user_id: data.user.id,
      }).select("id").single()) as { id: string };
      memberId = m.id;
    }
    must(await db().from("member_roles").upsert({ organization_id: orgId, member_id: memberId, role },
      { onConflict: "member_id,role", ignoreDuplicates: true }));
  } catch (e) {
    await db().auth.admin.deleteUser(data.user.id); // don't leave a login with no club
    throw e;
  }
  return { ok: true };
}

/**
 * Takes away someone's Admin or Team member login. Their roster record (and any scores) stay.
 * The club's Owner can't be removed here, nobody can remove themself, and only the Owner removes Admins.
 */
export async function removeAdmin(orgId: string, memberId: string, by: { memberId: string; role: StaffRole }):
  Promise<"ok" | "self" | "owner" | "missing" | "notallowed"> {
  if (memberId === by.memberId) return "self";
  const admins = await listAdmins(orgId);
  const target = admins.find((a) => a.id === memberId);
  if (!target) return "missing";
  if (target.roles.includes("owner")) return "owner";
  if (!canManageLogin(by.role, target.roles.includes("admin") ? "admin" : "team")) return "notallowed";
  must(await db().from("member_roles").delete().eq("organization_id", orgId).eq("member_id", memberId).in("role", ["admin", "team"]));
  if (target.auth_user_id) {
    must(await db().from("members").update({ auth_user_id: null, updated_at: now() }).eq("organization_id", orgId).eq("id", memberId));
    await db().auth.admin.deleteUser(target.auth_user_id); // frees the email and ends their sign-in
  }
  return "ok";
}

/**
 * Sets a new password for an Admin or Team member login, from Club settings (told in person: no email yet).
 * Owner: any Admin or Team member. Admin: Team members. Nobody resets their own this way.
 * Written to the club's audit log, without the password.
 */
export async function resetLoginPassword(orgId: string, memberId: string, password: string, by: { memberId: string; role: StaffRole }):
  Promise<{ ok: true; email: string } | { ok: false; error: "self" | "notallowed" | "missing" | "password" | "other"; message?: string }> {
  if (memberId === by.memberId) return { ok: false, error: "self" };
  if (password.length < 8) return { ok: false, error: "password" };
  const target = (await listAdmins(orgId)).find((a) => a.id === memberId);
  if (!target?.auth_user_id) return { ok: false, error: "missing" };
  if (!canResetPasswordOf(by, target)) return { ok: false, error: "notallowed" };
  const { error } = await db().auth.admin.updateUserById(target.auth_user_id, { password });
  if (error) return { ok: false, error: "other", message: error.message };
  must(await db().from("audit_log").insert({
    organization_id: orgId, actor_member_id: by.memberId, actor_role: auditRoleOf(by.role), entity: "member", entity_id: memberId,
    action: "password_reset", reason: "New password set on Club settings and told in person.",
  }));
  return { ok: true, email: target.email ?? "" };
}
