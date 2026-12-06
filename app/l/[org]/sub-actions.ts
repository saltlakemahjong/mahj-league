"use server";

import { redirect } from "next/navigation";
import { getMember, getOrgBySlug } from "@/lib/db";
import { getLeagueSession, listRounds, seasonsForMember } from "@/lib/db-league";
import { createRequest, decideRequest, getRequest, listRequests, setAvailability } from "@/lib/db-subs";
import { getPlayer } from "@/lib/auth";
import { roundsLeft } from "@/lib/subs";

const str = (f: FormData, k: string) => String(f.get(k) ?? "").trim();

async function me(form: FormData) {
  const org = await getOrgBySlug(str(form, "org"));
  if (!org) redirect("/");
  const player = await getPlayer(org);
  if (!player) redirect(`/l/${org.slug}`);
  return { org, player, back: `/l/${org.slug}/sub` }; // the Sub tab
}

/** Player asks for a sub: a session (maybe this session from a later round), optionally naming a sub. */
export async function requestSubAction(form: FormData) {
  const { org, player, back } = await me(form);
  const [leagueSessionId, fromStr] = str(form, "leagueSession").split(":");
  const leagueSession = leagueSessionId ? await getLeagueSession(org.id, leagueSessionId) : null;
  if (!leagueSession) redirect(`${back}?subError=leagueSession#sub`);
  if (leagueSession.status === "closed") redirect(`${back}?subError=closed#sub`);
  if (!(await seasonsForMember(org.id, player.id)).includes(leagueSession.season_id)) redirect(`${back}?subError=leagueSession#sub`);
  const left = roundsLeft(leagueSession.season.rounds_per_session, (await listRounds(org.id, leagueSession.id)).length);
  const from = Number(fromStr) || 1;
  if (!left.includes(from)) redirect(`${back}?subError=closed#sub`);
  const open = await listRequests(org.id, { leagueSessionIds: [leagueSession.id], memberId: player.id, status: ["pending", "approved"] });
  if (open.length) redirect(`${back}?subError=dup#sub`);
  const pick = str(form, "sub");
  const pickOk = pick && (await getMember(org.id, pick))?.roles.includes("sub") && pick !== player.id;
  await createRequest(org.id, {
    session_id: leagueSession.id, member_id: player.id, from_round: from,
    requested_sub_id: pickOk ? pick : null, note: str(form, "note").slice(0, 300) || null,
  });
  redirect(`${back}?subSent=1#sub`);
}

export async function cancelSubRequestAction(form: FormData) {
  const { org, player, back } = await me(form);
  const req = await getRequest(org.id, str(form, "request"));
  if (req && req.member_id === player.id) await decideRequest(org.id, req.id, "cancelled", player.id);
  redirect(`${back}?subCancelled=1#sub`);
}

/** A sub marks a session "Can play" or "Can't". */
export async function myAvailabilityAction(form: FormData) {
  const { org, player, back } = await me(form);
  const full = await getMember(org.id, player.id);
  const leagueSession = await getLeagueSession(org.id, str(form, "session"));
  if (full?.roles.includes("sub") && leagueSession && leagueSession.status !== "closed") {
    await setAvailability(org.id, leagueSession.id, player.id, str(form, "available") === "yes");
  }
  redirect(`${back}#avail`);
}
