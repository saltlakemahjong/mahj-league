"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import {
  addMembers, createRosterImport, deleteMember, getRosterImport, listMembers,
  resetMemberPin, setRosterImportStatus, updateMember, type Role,
} from "@/lib/db";
import { hasGameHistory } from "@/lib/db-games";
import { cookies } from "next/headers";
import { endAdminSession, getAdmin, getPlatformOwner, signInAdmin, requireOpenAdmin, VIEW_AS_COOKIE } from "@/lib/session";
import { formatPhone, normalizeEmail, planImport, rowsFromCsv, type PlanItem } from "@/lib/roster-import";

const str = (f: FormData, k: string) => String(f.get(k) ?? "").trim();
const orNull = (s: string) => (s === "" ? null : s);

/** Signed-in Admin of a club that isn't locked (lib/plan.ts). */
const requireAdmin = requireOpenAdmin;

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
  const { org } = await requireAdmin();
  const first = str(form, "first_name");
  if (!first) redirect("/admin/roster?error=name");
  const role = (str(form, "role") === "sub" ? "sub" : "player") as Role;
  await addMembers(org.id, [{
    first_name: first, last_name: str(form, "last_name"),
    email: orNull(normalizeEmail(str(form, "email"))), phone: orNull(formatPhone(str(form, "phone"))),
  }], role);
  revalidatePath("/admin/roster");
  redirect(`/admin/roster?added=${encodeURIComponent(first)}`);
}

export async function savePlayer(form: FormData) {
  const { org } = await requireAdmin();
  const id = str(form, "id");
  const roles = (["player", "sub"] as Role[]).filter((r) => form.get(`role_${r}`));
  await updateMember(org.id, id, {
    first_name: str(form, "first_name"), last_name: str(form, "last_name"),
    email: orNull(normalizeEmail(str(form, "email"))), phone: orNull(formatPhone(str(form, "phone"))),
  }, roles);
  redirect(`/admin/roster?saved=1`);
}

export async function removePlayer(form: FormData) {
  const { org } = await requireAdmin();
  if (form.get("confirm") !== "yes") redirect(`/admin/roster/${str(form, "id")}?error=confirm`);
  if (await hasGameHistory(org.id, str(form, "id"))) redirect(`/admin/roster/${str(form, "id")}?error=history`);
  await deleteMember(org.id, str(form, "id"));
  redirect("/admin/roster?deleted=1");
}

export async function resetPin(form: FormData) {
  const { org } = await requireAdmin();
  const id = str(form, "id");
  await resetMemberPin(org.id, id);
  revalidatePath("/admin/roster");
  redirect(`${str(form, "back") || "/admin/roster"}?pinReset=1`);
}

// ---------- Acuity CSV import ----------
export async function previewImport(form: FormData) {
  const { org, member } = await requireAdmin();
  const file = form.get("file");
  if (!(file instanceof File) || file.size === 0) redirect("/admin/roster?error=nofile");
  if (file.size > 2_000_000) redirect("/admin/roster?error=big");
  const { rows, error } = rowsFromCsv(await file.text());
  if (error) redirect(`/admin/roster?error=csv&msg=${encodeURIComponent(error)}`);
  const plan = planImport(rows, await listMembers(org.id));
  const rec = await createRosterImport({
    organization_id: org.id, file_name: file.name, status: "preview", plan,
    rows_total: plan.length,
    rows_added: plan.filter((p) => p.action === "add").length,
    rows_matched: plan.filter((p) => p.action === "update").length,
    rows_skipped: plan.filter((p) => p.action === "skip").length,
    created_by: member.id,
  });
  redirect(`/admin/import/${rec.id}`);
}

export async function applyImport(form: FormData) {
  const { org } = await requireAdmin();
  const rec = await getRosterImport(org.id, str(form, "id"));
  if (!rec || rec.status !== "preview") redirect("/admin/roster");
  const plan = rec.plan as PlanItem[];
  const toData = (row: PlanItem["row"]) =>
    ({ first_name: row.firstName, last_name: row.lastName, email: orNull(row.email), phone: orNull(row.phone) });
  await addMembers(org.id, plan.filter((p) => p.action === "add").map((p) => toData(p.row)));
  for (const item of plan) {
    if (item.action !== "update") continue;
    // Fill in from the file, but never blank out something we already have.
    const patch = Object.fromEntries(Object.entries(toData(item.row)).filter(([, v]) => v));
    await updateMember(org.id, item.memberId, patch);
  }
  await setRosterImportStatus(org.id, rec.id, "applied");
  redirect(`/admin/roster?imported=${rec.rows_added}&updated=${rec.rows_matched}`);
}

export async function cancelImport(form: FormData) {
  const { org } = await requireAdmin();
  await setRosterImportStatus(org.id, str(form, "id"), "cancelled");
  redirect("/admin/roster");
}
