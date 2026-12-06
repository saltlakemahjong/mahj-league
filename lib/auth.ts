import "server-only";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { newToken, sha256 } from "./crypto";
import { todayIn } from "./format";
import { accessFor } from "./plan";
import {
  createDeviceSession, getAdminForAuthUser, getPlayerBySession, revokeDeviceSession, type Member, type Organization,
} from "./db";
import { getOrgById, isPlatformOwner } from "./db-platform";
import { authClient } from "./supabase";
import { actionGate, can, type Permission, type StaffRole } from "./permissions";

const secure = process.env.NODE_ENV === "production";

// ----- Admin (Supabase Auth, email + password) -----
/**
 * The signed-in Admin, their club, and the club's access today (lib/plan.ts).
 * A Platform Owner using "View as club" gets that club instead, with viewAs set (read-only).
 */
export async function getAdmin() {
  const supabase = await authClient();
  const { data } = await supabase.auth.getUser();
  if (!data.user) return null;
  const viewAsId = (await cookies()).get(VIEW_AS_COOKIE)?.value;
  if (viewAsId && await isPlatformOwner(data.user.id)) {
    const org = await getOrgById(viewAsId);
    // Sees everything a club Owner sees (read-only: requireOpenAdmin refuses every change).
    if (org) return { member: viewer(org.id, data.user.email ?? null), org, role: "owner" as StaffRole, access: clubAccess(org), viewAs: true as const };
  }
  const admin = await getAdminForAuthUser(data.user.id);
  return admin ? { ...admin, access: clubAccess(admin.org), viewAs: false as const } : null;
}

/**
 * For server actions: a signed-in Owner, Admin or Team member of a club that isn't locked, who is
 * allowed to do this (lib/permissions.ts). Anyone else is sent back with a "not allowed" note.
 * Every server action starts with this, so hidden buttons are never the only protection.
 */
export async function requireCan(p: Permission) {
  const admin = await getAdmin();
  const verdict = actionGate(admin && { role: admin.role, viewAs: admin.viewAs, locked: admin.access.state === "locked" }, p);
  if (verdict === "signin") redirect("/admin/login");
  if (verdict === "readonly") redirect(await backToSamePage("readonly=1"));
  if (verdict === "locked") redirect("/admin"); // shows the locked notice
  if (verdict === "notallowed") redirect(await backToSamePage("notallowed=1"));
  return admin!;
}

/** For pages: signed in and allowed to see this page, otherwise back to the Roster with a note. */
export async function requirePage(p: Permission) {
  const admin = await getAdmin();
  if (!admin) redirect("/admin/login");
  if (!can(admin.role, p)) redirect("/admin/roster?notallowed=1");
  return admin;
}

/** Signed in, club not locked. View as club can't change anything. Server actions use requireCan instead. */
export async function requireOpenAdmin() {
  const admin = await getAdmin();
  if (!admin) redirect("/admin/login");
  if (admin.viewAs) redirect(await backToSamePage("readonly=1"));
  if (admin.access.state === "locked") redirect("/admin"); // shows the locked notice
  return admin;
}

/** The Admin page the form was sent from (with a note added), so a refused change doesn't jump to another page. */
async function backToSamePage(note: string): Promise<string> {
  const from = (await headers()).get("referer");
  try {
    const url = new URL(from ?? "", "http://x");
    if (url.pathname.startsWith("/admin/") && !url.pathname.startsWith("/admin/login")) {
      url.searchParams.delete("readonly");
      url.searchParams.delete("notallowed");
      const q = url.searchParams.toString();
      return `${url.pathname}?${q ? `${q}&` : ""}${note}`;
    }
  } catch { /* no usable page: fall through */ }
  return `/admin/roster?${note}`;
}

// ----- Platform Owner (above every club; never granted from a club's settings) -----
export const VIEW_AS_COOKIE = "ml_view_as";

/** The signed-in Platform Owner, or null. */
export async function getPlatformOwner(): Promise<{ authUserId: string; email: string | null } | null> {
  const supabase = await authClient();
  const { data } = await supabase.auth.getUser();
  if (!data.user || !(await isPlatformOwner(data.user.id))) return null;
  return { authUserId: data.user.id, email: data.user.email ?? null };
}

/** Stand-in "member" for a Platform Owner viewing a club. It owns nothing and can't act. */
const viewer = (orgId: string, email: string | null): Member => ({
  id: "platform-owner", organization_id: orgId, first_name: "Platform", last_name: "Owner", email, phone: null,
  auth_user_id: null, pin_hash: null, pin_set_at: null, pin_failed_attempts: 0, pin_locked_until: null,
  is_active: true, created_at: "", updated_at: "",
});

export const clubAccess = (org: Organization) => accessFor(org, todayIn(org.timezone));

/** Returns true when the email/password are correct. */
export async function signInAdmin(email: string, password: string): Promise<boolean> {
  const supabase = await authClient();
  const { error } = await supabase.auth.signInWithPassword({ email, password });
  return !error;
}

export async function endAdminSession() {
  const supabase = await authClient();
  // "local" = only this browser. The default signs the Admin out on every device.
  await supabase.auth.signOut({ scope: "local" });
}

// ----- Player (stays signed in until the season ends) -----
const playerCookie = (org: Organization) => `ml_player_${org.slug}`;

export function seasonExpiry(org: Organization): Date {
  const end = new Date(`${org.season_ends_on}T23:59:59`);
  // Safety net: if the season end is missing or past, give 180 days.
  return end > new Date() ? end : new Date(Date.now() + 180 * 86_400_000);
}

/** The signed-in player. Nobody is signed in while the club is locked. */
export async function getPlayer(org: Organization) {
  if (clubAccess(org).state === "locked") return null;
  const token = (await cookies()).get(playerCookie(org))?.value;
  return token ? getPlayerBySession(org.id, sha256(token)) : null;
}

export async function startPlayerSession(org: Organization, memberId: string, deviceLabel: string | null) {
  const token = newToken();
  const expires = seasonExpiry(org);
  await createDeviceSession(org.id, memberId, sha256(token), expires, deviceLabel);
  (await cookies()).set(playerCookie(org), token, { httpOnly: true, sameSite: "lax", secure, path: "/", expires });
}

export async function endPlayerSession(org: Organization) {
  const jar = await cookies();
  const token = jar.get(playerCookie(org))?.value;
  if (token) await revokeDeviceSession(sha256(token));
  jar.delete(playerCookie(org));
}
