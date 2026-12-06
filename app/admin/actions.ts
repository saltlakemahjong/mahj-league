"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import {
  addMembers, createRosterImport, deleteMember, getMember, getRosterImport, listMembers,
  resetMemberPin, setRosterImportStatus, updateMember, updateRosterImport, type Role,
} from "@/lib/db";
import { hasGameHistory } from "@/lib/db-games";
import { listLevels } from "@/lib/db-levels";
import { matchLevel } from "@/lib/levels";
import { cookies } from "next/headers";
import { endAdminSession, getAdmin, getPlatformOwner, signInAdmin, requireCan, VIEW_AS_COOKIE } from "@/lib/auth";
import {
  formatPhone, IMPORT_FIELDS, normalizeEmail, planImport, readStored, rowsFromTable, splitCsv,
  type ColumnMap, type PlanItem, type StoredImport,
} from "@/lib/roster-import";

const str = (f: FormData, k: string) => String(f.get(k) ?? "").trim();
const orNull = (s: string) => (s === "" ? null : s);

/** The level picked on the Add / Edit player form: one of this club's levels, or No level. */
async function levelFromForm(orgId: string, form: FormData): Promise<{ level_id?: string | null }> {
  if (!form.has("level")) return {};
  const id = str(form, "level");
  if (!id) return { level_id: null };
  return (await listLevels(orgId)).some((l) => l.id === id) ? { level_id: id } : {};
}


// ---------- Sign in / out ----------
export async function adminSignIn(form: FormData) {
  const ok = await signInAdmin(str(form, "email"), String(form.get("password") ?? ""));
  if (!ok) redirect("/admin/login?error=1");
  if (!(await getAdmin())) {
    if (await getPlatformOwner()) redirect("/platform");
    // Correct password, but this login isn't an Admin of any club.
    await endAdminSession();
    redirect("/admin/login?error=notadmin");
  }
  redirect("/admin/roster");
}

export async function adminSignOut() {
  (await cookies()).delete(VIEW_AS_COOKIE); // signing out also ends any "View as club"
  await endAdminSession();
  redirect("/admin/login");
}

// ---------- Roster ----------
export async function addPlayer(form: FormData) {
  const { org } = await requireCan("editPlayers");
  const first = str(form, "first_name");
  if (!first) redirect("/admin/roster?error=name");
  const role = (str(form, "role") === "sub" ? "sub" : "player") as Role;
  await addMembers(org.id, [{
    first_name: first, last_name: str(form, "last_name"),
    email: orNull(normalizeEmail(str(form, "email"))), phone: orNull(formatPhone(str(form, "phone"))),
    ...await levelFromForm(org.id, form),
  }], role);
  revalidatePath("/admin/roster");
  redirect(`/admin/roster?added=${encodeURIComponent(first)}`);
}

export async function savePlayer(form: FormData) {
  const { org, role } = await requireCan("editPlayers");
  const id = str(form, "id");
  // A Team member can't change the details of someone who signs in to the Admin console.
  if (role === "team" && (await getMember(org.id, id))?.auth_user_id) redirect(`/admin/roster/${id}?notallowed=1`);
  const roles = (["player", "sub"] as Role[]).filter((r) => form.get(`role_${r}`));
  await updateMember(org.id, id, {
    first_name: str(form, "first_name"), last_name: str(form, "last_name"),
    email: orNull(normalizeEmail(str(form, "email"))), phone: orNull(formatPhone(str(form, "phone"))),
    ...await levelFromForm(org.id, form),
  }, roles);
  redirect(`/admin/roster?saved=1`);
}

export async function removePlayer(form: FormData) {
  const { org } = await requireCan("deletePlayers");
  if (form.get("confirm") !== "yes") redirect(`/admin/roster/${str(form, "id")}?error=confirm`);
  if (await hasGameHistory(org.id, str(form, "id"))) redirect(`/admin/roster/${str(form, "id")}?error=history`);
  await deleteMember(org.id, str(form, "id"));
  redirect("/admin/roster?deleted=1");
}

export async function resetPin(form: FormData) {
  const { org } = await requireCan("editPlayers");
  const id = str(form, "id");
  await resetMemberPin(org.id, id);
  revalidatePath("/admin/roster");
  redirect(`${str(form, "back") || "/admin/roster"}?pinReset=1`);
}

// ---------- CSV import ----------
// Step 1: upload. Keep the raw file on a preview record, then the Admin matches columns.
export async function previewImport(form: FormData) {
  const { org, member } = await requireCan("importCsv");
  const file = form.get("file");
  if (!(file instanceof File) || file.size === 0) redirect("/admin/roster?error=nofile");
  if (file.size > 2_000_000) redirect("/admin/roster?error=big");
  const { header, rows, error } = splitCsv(await file.text());
  if (error) redirect(`/admin/roster?error=csv&msg=${encodeURIComponent(error)}`);
  const stored: StoredImport = { header, rows };
  const rec = await createRosterImport({
    organization_id: org.id, file_name: file.name, status: "preview", plan: stored,
    rows_total: rows.length, rows_added: 0, rows_matched: 0, rows_skipped: 0,
    created_by: member.id,
  });
  redirect(`/admin/import/${rec.id}`);
}

// Step 2: the Admin's column choices -> add / update / skip list. Nothing saved to the roster yet.
export async function matchImportColumns(form: FormData) {
  const { org } = await requireCan("importCsv");
  const id = str(form, "id");
  const rec = await getRosterImport(org.id, id);
  if (!rec || rec.status !== "preview") redirect("/admin/roster");
  const stored = readStored(rec.plan);
  const map: ColumnMap = {};
  for (const f of IMPORT_FIELDS) {
    const v = str(form, `col_${f}`);
    const n = Number(v);
    if (v !== "" && Number.isInteger(n) && n >= 0 && n < stored.header.length) map[f] = n;
  }
  const { rows, error } = rowsFromTable(stored.rows, map);
  if (error) redirect(`/admin/import/${id}?step=match&error=${encodeURIComponent(error)}`);
  const items = planImport(rows, await listMembers(org.id));
  await updateRosterImport(org.id, id, {
    plan: { ...stored, map, items } satisfies StoredImport,
    rows_total: items.length,
    rows_added: items.filter((p) => p.action === "add").length,
    rows_matched: items.filter((p) => p.action === "update").length,
    rows_skipped: items.filter((p) => p.action === "skip").length,
  });
  redirect(`/admin/import/${id}`);
}

// Step 3: write it to the roster.
export async function applyImport(form: FormData) {
  const { org } = await requireCan("importCsv");
  const rec = await getRosterImport(org.id, str(form, "id"));
  if (!rec || rec.status !== "preview") redirect("/admin/roster");
  const plan = readStored(rec.plan).items;
  if (!plan) redirect(`/admin/import/${rec.id}`);
  // Levels are matched by name (capitals don't matter). Unknown or blank = no level from the file.
  const levels = await listLevels(org.id);
  const toData = (row: PlanItem["row"]) =>
    ({ first_name: row.firstName, last_name: row.lastName, email: orNull(row.email), phone: orNull(row.phone),
       level_id: matchLevel(row.level ?? "", levels)?.id ?? null });
  const adds = plan.filter((p) => p.action === "add");
  // New people join as a Sub when the file says so, otherwise as a Player.
  await addMembers(org.id, adds.filter((p) => p.row.role !== "sub").map((p) => toData(p.row)), "player");
  await addMembers(org.id, adds.filter((p) => p.row.role === "sub").map((p) => toData(p.row)), "sub");
  for (const item of plan) {
    if (item.action !== "update") continue;
    // Fill in from the file, but never blank out something we already have.
    const patch = Object.fromEntries(Object.entries(toData(item.row)).filter(([, v]) => v));
    // Change Player/Sub only when the file's role column says which.
    await updateMember(org.id, item.memberId, patch, item.row.role ? [item.row.role] : undefined);
  }
  await setRosterImportStatus(org.id, rec.id, "applied");
  redirect(`/admin/roster?imported=${rec.rows_added}&updated=${rec.rows_matched}`);
}

export async function cancelImport(form: FormData) {
  const { org } = await requireCan("importCsv");
  await setRosterImportStatus(org.id, str(form, "id"), "cancelled");
  redirect("/admin/roster");
}
