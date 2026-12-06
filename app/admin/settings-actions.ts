"use server";

// Club Settings: club details, branding, Player levels, Admins and Team members.
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { isHex } from "@/lib/contrast";
import { addAdmin, removeAdmin, resetLoginPassword, saveTheme, updateClubDetails, uploadClubImage, type ThemeInput } from "@/lib/db-club";
import { getTheme } from "@/lib/db";
import { addLevel, levelCounts, listLevels, moveLevel, removeLevel, updateLevel } from "@/lib/db-levels";
import { requireCan } from "@/lib/auth";
import { canManageLogin } from "@/lib/permissions";
import { DEFAULT_THEME, FONTS } from "@/lib/theme";

const str = (f: FormData, k: string) => String(f.get(k) ?? "").trim();
const BACK = "/admin/settings";
const COLORS = ["primary", "secondary", "accent", "background", "text", "alert"] as const;
const looksLikeEmail = (s: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s);


const done = (section: string, msg: string) => {
  revalidatePath("/", "layout"); // every screen picks up the new name/colors
  redirect(`${BACK}?${section}=${encodeURIComponent(msg)}#${section}`);
};

export async function saveDetailsAction(form: FormData) {
  const { org } = await requireCan("clubSettings");
  const name = str(form, "name");
  const email = str(form, "contact_email").toLowerCase();
  if (!name) redirect(`${BACK}?details_error=name#details`);
  if (email && !looksLikeEmail(email)) redirect(`${BACK}?details_error=email#details`);
  try {
    await updateClubDetails(org.id, { name, contact_email: email || null });
  } catch (e) {
    redirect(`${BACK}?details_error=${encodeURIComponent(e instanceof Error ? e.message : "Try again.")}#details`);
  }
  done("details", "saved");
}

export async function saveBrandingAction(form: FormData) {
  const { org } = await requireCan("branding");
  const current = { ...DEFAULT_THEME, ...((await getTheme(org.id)) ?? {}) };
  if (form.get("reset") === "yes") {
    // Product default look; keeps the club's logo and icon.
    await saveTheme(org.id, { ...DEFAULT_THEME, logo_url: current.logo_url, favicon_url: current.favicon_url ?? null });
    done("branding", "saved");
  }
  const theme: ThemeInput = {
    ...COLORS.reduce((t, k) => ({ ...t, [k]: str(form, k) }), {} as Pick<ThemeInput, (typeof COLORS)[number]>),
    heading_font: FONTS[str(form, "heading_font")] ? str(form, "heading_font") : current.heading_font,
    body_font: FONTS[str(form, "body_font")] ? str(form, "body_font") : current.body_font,
    header_style: str(form, "header_style") === "striped" ? "striped" : "plain",
    logo_url: form.get("remove_logo") === "on" ? null : current.logo_url,
    favicon_url: form.get("remove_favicon") === "on" ? null : current.favicon_url ?? null,
  };
  if (COLORS.some((k) => !isHex(theme[k]))) redirect(`${BACK}?branding_error=color#branding`);
  try {
    for (const kind of ["logo", "favicon"] as const) {
      const file = form.get(kind);
      if (file instanceof File && file.size > 0) theme[`${kind}_url`] = await uploadClubImage(org.id, kind, file);
    }
  } catch (e) {
    const m = e instanceof Error ? e.message : "";
    redirect(`${BACK}?branding_error=${m === "type" ? "type" : m === "size" ? "size" : encodeURIComponent(m)}#branding`);
  }
  await saveTheme(org.id, theme);
  done("branding", "saved");
}

export async function addAdminAction(form: FormData) {
  const { org, role: myRole } = await requireCan("manageTeam");
  // Only the Owner can add Admins. Admins can add Team members.
  const role = str(form, "role") === "admin" ? "admin" : "team";
  if (!canManageLogin(myRole, role)) redirect(`${BACK}?admins_error=notallowed#admins`);
  const p = { first_name: str(form, "first_name"), last_name: str(form, "last_name"), email: str(form, "email"), password: String(form.get("password") ?? "") };
  if (!p.first_name || !looksLikeEmail(p.email)) redirect(`${BACK}?admins_error=missing#admins`);
  if (p.password.length < 8) redirect(`${BACK}?admins_error=password#admins`);
  const r = await addAdmin(org.id, p, role);
  if (!r.ok) redirect(`${BACK}?admins_error=${r.error === "email_taken" ? "taken" : encodeURIComponent(r.message ?? "Try again.")}#admins`);
  redirect(`${BACK}?admins=${encodeURIComponent(`added:${p.first_name}`)}#admins`);
}

export async function removeAdminAction(form: FormData) {
  const { org, member, role } = await requireCan("manageTeam");
  const r = await removeAdmin(org.id, str(form, "member"), { memberId: member.id, role });
  if (r !== "ok") redirect(`${BACK}?admins_error=${r}#admins`);
  redirect(`${BACK}?admins=removed#admins`);
}

/** New password for a Team member (any Admin) or an Admin (Owner only). Never your own. Audit logged. */
export async function resetLoginPasswordAction(form: FormData) {
  const { org, member, role } = await requireCan("manageTeam");
  const r = await resetLoginPassword(org.id, str(form, "member"), String(form.get("password") ?? ""), { memberId: member.id, role });
  // Own codes for "self" and "missing", so they don't show the remove / add-form messages.
  const code = !r.ok && ({ self: "reset_self", missing: "missing_login", other: encodeURIComponent(r.message ?? "Try again.") } as Record<string, string>)[r.error];
  if (!r.ok) redirect(`${BACK}?admins_error=${code || r.error}#admins`);
  redirect(`${BACK}?admins=${encodeURIComponent(`password:${r.email}`)}#admins`);
}

// ---------- Player levels ----------
// Admins only (clubSettings). Players' levels are set on the Roster.
const levelsBack = (q: string) => redirect(`${BACK}?${q}#levels`);

export async function saveLevelAction(form: FormData) {
  const { org } = await requireCan("clubSettings");
  const name = str(form, "name");
  if (!name) levelsBack("levels_error=level_name");
  const ok = await updateLevel(org.id, str(form, "id"), name, str(form, "definition"));
  if (!ok) levelsBack("levels_error=level_taken");
  revalidatePath("/admin", "layout");
  levelsBack("levels=saved");
}

export async function addLevelAction(form: FormData) {
  const { org } = await requireCan("clubSettings");
  const name = str(form, "name");
  if (!name) levelsBack("levels_error=level_name");
  const ok = await addLevel(org.id, name, str(form, "definition"));
  if (!ok) levelsBack("levels_error=level_taken");
  revalidatePath("/admin", "layout");
  levelsBack(`levels=${encodeURIComponent(`added:${name}`)}`);
}

// Two actions (not one with a "dir" field): a button with its own formAction can't also send a name/value.
export async function moveLevelUpAction(form: FormData) {
  const { org } = await requireCan("clubSettings");
  await moveLevel(org.id, str(form, "id"), "up");
  revalidatePath("/admin", "layout");
  levelsBack("levels=moved");
}

export async function moveLevelDownAction(form: FormData) {
  const { org } = await requireCan("clubSettings");
  await moveLevel(org.id, str(form, "id"), "down");
  revalidatePath("/admin", "layout");
  levelsBack("levels=moved");
}

/** Removes a level. If players have it, the page first asks which level to move them to. */
export async function removeLevelAction(form: FormData) {
  const { org } = await requireCan("clubSettings");
  const id = str(form, "id");
  const count = (await levelCounts(org.id)).get(id) ?? 0;
  // Players have this level but the Admin hasn't been asked yet: ask.
  if (count > 0 && !form.has("move_to")) levelsBack(`remove_level=${id}`);
  const moveTo = str(form, "move_to");
  const levels = await listLevels(org.id);
  await removeLevel(org.id, id, levels.some((l) => l.id === moveTo && l.id !== id) ? moveTo : null);
  revalidatePath("/admin", "layout");
  levelsBack("levels=removed");
}
