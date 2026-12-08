"use server";

import { redirect } from "next/navigation";
import { getMember } from "@/lib/db";
import { getLeagueSession, listRegistrations } from "@/lib/db-league";
import { bookSub, decideRequest, getRequest, removeAssignment, setAvailability } from "@/lib/db-subs";
import { requireCan } from "@/lib/auth";

const str = (f: FormData, k: string) => String(f.get(k) ?? "").trim();
const BACK = "/admin/subs";
/** Back to the page the Admin came from: this session's "Sub requests" (?session=) or the full Subs page. */
const back = (f: FormData) => {
  const leagueSession = str(f, "leagueSession");
  return /^[0-9a-f-]{36}$/i.test(leagueSession) ? `${BACK}?session=${leagueSession}&` : `${BACK}?`;
};

/** A sub must be an active member of this club with the Sub role. */
async function poolSub(orgId: string, id: string) {
  const m = await getMember(orgId, id);
  return m && m.is_active && m.roles.includes("sub") ? m : null;
}

/** Approve the player's pick, or assign a different sub (form field "sub"). */
export async function approveRequestAction(form: FormData) {
  const fail = (code: string): never => redirect(`${back(form)}error=${code}`);
  const { org, member } = await requireCan("subRequests");
  const req = await getRequest(org.id, str(form, "request"));
  if (!req || req.status !== "pending") fail("gone");
  const subId = str(form, "sub") || req!.requested_sub_id || "";
  if (!subId) fail("pick");
  if (!(await poolSub(org.id, subId))) fail("notSub");
  const ok = await bookSub(org.id, {
    session_id: req!.session_id, player: req!.member_id, sub: subId, from_round: req!.from_round, request_id: req!.id, by: member.id,
  });
  if (!ok) fail("taken");
  if (!(await decideRequest(org.id, req!.id, "approved", member.id, subId))) fail("gone");
  redirect(`${back(form)}booked=${req!.member_id}:${req!.session_id}`);
}

export async function declineRequestAction(form: FormData) {
  const fail = (code: string): never => redirect(`${back(form)}error=${code}`);
  const { org, member } = await requireCan("subRequests");
  if (!(await decideRequest(org.id, str(form, "request"), "declined", member.id))) fail("gone");
  redirect(`${back(form)}declined=1`);
}

/** Admin books a sub directly (a player called or texted). */
export async function bookSubAction(form: FormData) {
  const fail = (code: string): never => redirect(`${back(form)}error=${code}`);
  const { org, member } = await requireCan("subRequests");
  const leagueSession = await getLeagueSession(org.id, str(form, "session"));
  const player = str(form, "player"), subId = str(form, "sub");
  if (!leagueSession || leagueSession.status === "closed" || !player || !subId || player === subId) fail("pick");
  if (!(await listRegistrations(org.id, leagueSession!.season_id)).includes(player)) fail("notInSeason");
  if (!(await poolSub(org.id, subId))) fail("notSub");
  const from = Math.min(6, Math.max(1, Number(str(form, "from_round")) || 1));
  if (!(await bookSub(org.id, { session_id: leagueSession!.id, player, sub: subId, from_round: from, request_id: null, by: member.id }))) fail("taken");
  redirect(`${back(form)}booked=${player}:${leagueSession!.id}`);
}

export async function cancelBookingAction(form: FormData) {
  const { org } = await requireCan("subRequests");
  await removeAssignment(org.id, str(form, "id"));
  redirect(`${back(form)}removed=1`);
}

export async function adminAvailabilityAction(form: FormData) {
  const { org } = await requireCan("subRequests");
  const leagueSession = await getLeagueSession(org.id, str(form, "session"));
  const sub = await poolSub(org.id, str(form, "member"));
  if (leagueSession && sub) await setAvailability(org.id, leagueSession.id, sub.id, str(form, "available") === "yes");
  redirect(`${BACK}#pool`);
}
