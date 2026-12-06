"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { hashSecret, verifySecret } from "@/lib/crypto";
import { getMember, getOrgBySlug, isLocked, recordPinAttempt, setMemberPin } from "@/lib/db";
import { getLeagueSession, seasonsForMember, setAttendance } from "@/lib/db-league";
import { endPlayerSession, getPlayer, startPlayerSession } from "@/lib/auth";

const PIN = /^\d{4}$/;

async function load(form: FormData) {
  const org = await getOrgBySlug(String(form.get("org") ?? ""));
  if (!org) redirect("/");
  const member = await getMember(org.id, String(form.get("member") ?? ""));
  if (!member || !member.is_active) redirect(`/l/${org.slug}`);
  return { org, member, back: `/l/${org.slug}/pin/${member.id}` };
}

async function deviceLabel() {
  const ua = (await headers()).get("user-agent") ?? "";
  return /iPhone/.test(ua) ? "iPhone" : /Android/.test(ua) ? "Android" : /iPad/.test(ua) ? "iPad" : "Browser";
}

export async function setPin(form: FormData) {
  const { org, member, back } = await load(form);
  if (member.pin_hash) redirect(`${back}?error=alreadySet`);
  const pin = String(form.get("pin") ?? "");
  if (!PIN.test(pin)) redirect(`${back}?error=format`);
  if (pin !== String(form.get("pin2") ?? "")) redirect(`${back}?error=mismatch`);
  if (!(await setMemberPin(org.id, member.id, hashSecret(pin)))) redirect(`${back}?error=alreadySet`);
  await startPlayerSession(org, member.id, await deviceLabel());
  redirect(`/l/${org.slug}?welcome=1`);
}

export async function enterPin(form: FormData) {
  const { org, member, back } = await load(form);
  if (isLocked(member)) redirect(`${back}?error=locked`);
  const pin = String(form.get("pin") ?? "");
  if (!PIN.test(pin)) redirect(`${back}?error=format`);
  const ok = verifySecret(pin, member.pin_hash);
  await recordPinAttempt(org.id, member, ok);
  if (!ok) redirect(`${back}?error=wrong`);
  await startPlayerSession(org, member.id, await deviceLabel());
  redirect(`/l/${org.slug}`);
}

export async function playerSignOut(form: FormData) {
  const org = await getOrgBySlug(String(form.get("org") ?? ""));
  if (!org) redirect("/");
  await endPlayerSession(org);
  redirect(`/l/${org.slug}`);
}

export async function playerCheckIn(form: FormData) {
  const org = await getOrgBySlug(String(form.get("org") ?? ""));
  if (!org) redirect("/");
  const me = await getPlayer(org);
  if (!me) redirect(`/l/${org.slug}`);
  const status = form.get("status") === "late" ? "late" : "here";
  const leagueSession = await getLeagueSession(org.id, String(form.get("session") ?? ""));
  if (!leagueSession || leagueSession.status === "closed") redirect(`/l/${org.slug}`);
  // Registered in this league, or a Sub in this club.
  const mine = (await seasonsForMember(org.id, me.id)).includes(leagueSession.season_id);
  const full = await getMember(org.id, me.id);
  if (!mine && !full?.roles.includes("sub")) redirect(`/l/${org.slug}`);
  await setAttendance(org.id, leagueSession.id, me.id, status, { via: "phone", memberId: me.id });
  redirect(`/l/${org.slug}`);
}
