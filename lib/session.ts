import "server-only";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { newToken, sha256 } from "./crypto";
import { todayIn } from "./format";
import { accessFor } from "./plan";
import {
  createDeviceSession, getAdminForAuthUser, getPlayerBySession, revokeDeviceSession, type Organization,
} from "./db";
import { authClient } from "./supabase";

const secure = process.env.NODE_ENV === "production";

// ----- Admin (Supabase Auth, email + password) -----
/** The signed-in Admin, their club, and the club's access today (lib/plan.ts). */
export async function getAdmin() {
  const supabase = await authClient();
  const { data } = await supabase.auth.getUser();
  const admin = data.user ? await getAdminForAuthUser(data.user.id) : null;
  return admin ? { ...admin, access: clubAccess(admin.org) } : null;
}

/** For server actions: a signed-in Admin of a club that isn't locked. */
export async function requireOpenAdmin() {
  const admin = await getAdmin();
  if (!admin) redirect("/admin/login");
  if (admin.access.state === "locked") redirect("/admin"); // shows the locked notice
  return admin;
}

export const clubAccess = (org: Organization) => accessFor(org, todayIn(org.timezone));

/** Returns true when the email/password are correct. */
export async function signInAdmin(email: string, password: string): Promise<boolean> {
  const supabase = await authClient();
  const { error } = await supabase.auth.signInWithPassword({ email, password });
  return !error;
}

export async function endAdminSession() {
  const supabase = await authClient();
  await supabase.auth.signOut();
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
