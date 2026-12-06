"use server";

// Platform Owner console actions. Every one is written to the platform audit log.
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import {
  changeAdminEmail, createClub, getOrgById, logPlatform, resetAdminPassword, resetBranding, setPlan,
} from "@/lib/db-platform";
import { todayIn } from "@/lib/format";
import { getPlatformOwner, VIEW_AS_COOKIE } from "@/lib/auth";

const str = (f: FormData, k: string) => String(f.get(k) ?? "").trim();
const isDay = (s: string) => /^\d{4}-\d{2}-\d{2}$/.test(s);
const plusDays = (day: string, n: number) => {
  const [y, m, d] = day.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
};

async function requireOwner() {
  const owner = await getPlatformOwner();
  if (!owner) redirect("/admin/login");
  return owner;
}

async function clubFor(form: FormData) {
  const owner = await requireOwner();
  const org = await getOrgById(str(form, "club"));
  if (!org) redirect("/platform");
  return { owner, org, back: `/platform/clubs/${org.id}` };
}

const go = (url: string) => { revalidatePath("/", "layout"); redirect(url); };

// ---------- Create a club ----------
export async function createClubAction(form: FormData) {
  const owner = await requireOwner();
  const slug = str(form, "slug").toLowerCase();
  const plan = str(form, "plan") === "season_pass" ? "season_pass" : "unlimited";
  const ends = str(form, "access_ends_on");
  const admin = { first_name: str(form, "first_name"), last_name: str(form, "last_name"), email: str(form, "email"), password: String(form.get("password") ?? "") };
  const fail = (e: string) => redirect(`/platform?error=${e}#create`);
  if (!str(form, "name") || !admin.first_name || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(admin.email)) fail("missing");
  if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(slug) || slug.length > 40) fail("slug");
  if (admin.password.length < 8) fail("password");
  if (plan === "season_pass" && !isDay(ends)) fail("endDate");
  let orgId = "";
  try {
    const org = await createClub({
      name: str(form, "name"), slug, timezone: str(form, "timezone") || "America/Denver",
      plan, access_ends_on: plan === "season_pass" ? ends : null, admin,
    });
    orgId = org.id;
    await logPlatform(owner, org.id, "club_created", { name: org.name, slug, plan, admin_email: admin.email.toLowerCase() });
  } catch (e) {
    const m = e instanceof Error ? e.message : "";
    fail(m === "slug" || m === "email" ? m : encodeURIComponent(m || "Try again."));
  }
  go(`/platform/clubs/${orgId}?done=created`);
}

// ---------- Plans ----------
export async function savePlanAction(form: FormData) {
  const { owner, org, back } = await clubFor(form);
  const plan = str(form, "plan") === "season_pass" ? "season_pass" : "unlimited";
  const ends = str(form, "access_ends_on");
  if (plan === "season_pass" && !isDay(ends)) redirect(`${back}?error=endDate#plan`);
  const patch = { plan, access_ends_on: plan === "season_pass" ? ends : null } as const;
  await setPlan(org.id, patch);
  await logPlatform(owner, org.id, "plan", { before: { plan: org.plan, access_ends_on: org.access_ends_on }, after: patch });
  go(`${back}?done=plan#plan`);
}

/** Adds days to a Season Pass. From the current end date, or from today if it has already passed. */
export async function extendPlanAction(form: FormData) {
  const { owner, org, back } = await clubFor(form);
  const days = Math.max(1, Math.min(365, Number(str(form, "days")) || 30));
  const today = todayIn(org.timezone);
  const from = org.access_ends_on && org.access_ends_on >= today ? org.access_ends_on : today;
  const ends = plusDays(from, days);
  await setPlan(org.id, { plan: "season_pass", access_ends_on: ends });
  await logPlatform(owner, org.id, "extend", { days, before: org.access_ends_on, after: ends });
  go(`${back}?done=plan#plan`);
}

export async function lockAction(form: FormData) {
  const { owner, org, back } = await clubFor(form);
  const lock = str(form, "to") === "locked";
  await setPlan(org.id, { plan_status: lock ? "locked" : "active" });
  await logPlatform(owner, org.id, lock ? "lock" : "unlock");
  go(`${back}?done=plan#plan`);
}

// ---------- Branding ----------
export async function resetBrandingAction(form: FormData) {
  const { owner, org, back } = await clubFor(form);
  if (form.get("confirm") !== "yes") redirect(`${back}?error=confirm#branding`);
  await resetBranding(org.id);
  await logPlatform(owner, org.id, "branding_reset");
  go(`${back}?done=branding#branding`);
}

// ---------- Club logins (Admins and Team members) ----------
export async function resetPasswordAction(form: FormData) {
  const { owner, org, back } = await clubFor(form);
  const password = String(form.get("password") ?? "");
  if (password.length < 8) redirect(`${back}?error=password#admins`);
  let email = "";
  try {
    email = await resetAdminPassword(org.id, str(form, "member"), password);
  } catch (e) {
    redirect(`${back}?error=${encodeURIComponent(e instanceof Error ? e.message : "Try again.")}#admins`);
  }
  await logPlatform(owner, org.id, "password_reset", { admin_email: email }); // never the password itself
  go(`${back}?done=${encodeURIComponent(`password:${email}`)}#admins`);
}

export async function changeEmailAction(form: FormData) {
  const { owner, org, back } = await clubFor(form);
  const email = str(form, "email");
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) redirect(`${back}?error=missing#admins`);
  let before = "";
  try {
    before = await changeAdminEmail(org.id, str(form, "member"), email);
  } catch (e) {
    const m = e instanceof Error ? e.message : "";
    redirect(`${back}?error=${m === "email" || m === "nologin" ? m : encodeURIComponent(m)}#admins`);
  }
  await logPlatform(owner, org.id, "email_change", { before, after: email.toLowerCase() });
  go(`${back}?done=email#admins`);
}

// ---------- View as club ----------
export async function viewAsAction(form: FormData) {
  const { owner, org } = await clubFor(form);
  (await cookies()).set(VIEW_AS_COOKIE, org.id, { httpOnly: true, sameSite: "lax", path: "/", secure: process.env.NODE_ENV === "production", maxAge: 4 * 3600 });
  await logPlatform(owner, org.id, "view_as", { club: org.name });
  go("/admin/roster");
}

export async function exitViewAsAction() {
  const owner = await requireOwner();
  const jar = await cookies();
  const orgId = jar.get(VIEW_AS_COOKIE)?.value ?? null;
  jar.delete(VIEW_AS_COOKIE);
  if (orgId && await getOrgById(orgId)) await logPlatform(owner, orgId, "view_as_exit");
  go(orgId ? `/platform/clubs/${orgId}` : "/platform");
}
