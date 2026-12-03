"use server";

import { redirect } from "next/navigation";
import { getMember, getOrgBySlug } from "@/lib/db";
import { getSession, listRounds, seasonsForMember } from "@/lib/db-league";
import { createRequest, decideRequest, getRequest, listRequests, setAvailability } from "@/lib/db-subs";
import { getPlayer } from "@/lib/session";
import { roundsLeft } from "@/lib/subs";

const str = (f: FormData, k: string) => String(f.get(k) ?? "").trim();

async function me(form: FormData) {
  const org = await getOrgBySlug(str(form, "org"));
  if (!org) redirect("/");
  const player = await getPlayer(org);
  if (!player) redirect(`/l/${org.slug}`);
  return { org, player, back: `/l/${org.slug}/sub` }; // the Sub tab
}

/** Player asks for a sub: a night (maybe tonight from a later round), optionally naming a sub. */
export async function requestSubAction(form: FormData) {
  const { org, player, back } = await me(form);
  const [sessionId, fromStr] = str(form, "night").split(":");
  const session = sessionId ? await getSession(org.id, sessionId) : null;
  if (!session) redirect(`${back}?subError=night#sub`);
  if (session.status === "closed") redirect(`${back}?subError=closed#sub`);
  if (!(await seasonsForMember(org.id, player.id)).includes(session.season_id)) redirect(`${back}?subError=night#sub`);
  const left = roundsLeft(session.season.rounds_per_session, (await listRounds(org.id, session.id)).length);
  const from = Number(fromStr) || 1;
  if (!left.includes(from)) redirect(`${back}?subError=closed#sub`);
  const open = await listRequests(org.id, { sessionIds: [session.id], memberId: player.id, status: ["pending", "approved"] });
  if (open.length) redirect(`${back}?subError=dup#sub`);
  const pick = str(form, "sub");
  const pickOk = pick && (await getMember(org.id, pick))?.roles.includes("sub") && pick !== player.id;
  await createRequest(org.id, {
    session_id: session.id, member_id: player.id, from_round: from,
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

/** A sub marks a night "Can play" or "Can't". */
export async function myAvailabilityAction(form: FormData) {
  const { org, player, back } = await me(form);
  const full = await getMember(org.id, player.id);
  const session = await getSession(org.id, str(form, "session"));
  if (full?.roles.includes("sub") && session && session.status !== "closed") {
    await setAvailability(org.id, session.id, player.id, str(form, "available") === "yes");
  }
  redirect(`${back}#avail`);
}
