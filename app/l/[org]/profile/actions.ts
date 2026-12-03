"use server";

import { redirect } from "next/navigation";
import { hashSecret, verifySecret } from "@/lib/crypto";
import { changeMemberPin, getMember, getOrgBySlug, isLocked, listMembers, recordPinAttempt, updateMember } from "@/lib/db";
import { formatPhone, normalizeEmail } from "@/lib/roster-import";
import { getPlayer } from "@/lib/session";

const str = (f: FormData, k: string) => String(f.get(k) ?? "").trim();
const orNull = (s: string) => (s ? s : null);
const PIN = /^\d{4}$/;

async function me(form: FormData) {
  const org = await getOrgBySlug(str(form, "org"));
  if (!org) redirect("/");
  const player = await getPlayer(org);
  if (!player) redirect(`/l/${org.slug}`);
  return { org, player, back: `/l/${org.slug}/profile` };
}

/** The player edits their own name, email and phone. Roles and PIN are not touched here. */
export async function saveProfileAction(form: FormData) {
  const { org, player, back } = await me(form);
  const first = str(form, "first_name").slice(0, 60);
  const last = str(form, "last_name").slice(0, 60);
  const email = orNull(normalizeEmail(str(form, "email")));
  if (!first) redirect(`${back}?error=name`);
  if (email && (await listMembers(org.id)).some((m) => m.id !== player.id && m.email?.toLowerCase() === email)) {
    redirect(`${back}?error=emailTaken`);
  }
  await updateMember(org.id, player.id, {
    first_name: first, last_name: last, email, phone: orNull(formatPhone(str(form, "phone"))),
  });
  redirect(`${back}?saved=1`);
}

/** Change PIN: the current PIN must be right (wrong tries count toward the 15-minute lock). */
export async function changePinAction(form: FormData) {
  const { org, player, back } = await me(form);
  const member = await getMember(org.id, player.id);
  if (!member) redirect(back);
  if (isLocked(member)) redirect(`${back}?pinError=locked#pin`);
  const ok = verifySecret(str(form, "current"), member.pin_hash);
  await recordPinAttempt(org.id, member, ok);
  if (!ok) redirect(`${back}?pinError=wrongPin#pin`);
  const pin = str(form, "pin");
  if (!PIN.test(pin)) redirect(`${back}?pinError=format#pin`);
  if (pin !== str(form, "pin2")) redirect(`${back}?pinError=mismatch#pin`);
  await changeMemberPin(org.id, member.id, hashSecret(pin));
  redirect(`${back}?pinSaved=1#pin`);
}
