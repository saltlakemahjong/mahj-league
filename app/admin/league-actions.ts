"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { addMembers, getMember, listMembers, type Role } from "@/lib/db";
import {
  allowThreePlayerForSession, archiveLeague, changeLeagueSessionDate, countLeaguesAndSeasons, setLeagueSessionRounds, skipLeagueSessionDate, createLeague, createSeason, createLeagueSession, deleteLeague, getLeague, getSeason, getLeagueSession, listRegistrations,
  listRounds, publishRound, registerMembers, rewriteRoundSeats, saveRound, savePlace, setAttendance, setSessionStatus, undoAttendance,
  updateSeason, type AttendanceStatus,
} from "@/lib/db-league";
import { defaultSettings, placeFromForm, settingsFromForm, settingsOf, type LeagueSessionPlace } from "@/lib/season-plan";
import { canAdd } from "@/lib/plan";
import { formatPhone } from "@/lib/roster-import";
import { L } from "@/lib/labels";
import { seatedIds, type Method } from "@/lib/seating";
import {
  addToTable, parseSeat, putInSub, removeFromSeat, swapSeats, type EditResult, type SeatRef,
} from "@/lib/seat-edits";
import { leagueHasGames, roundHasGames } from "@/lib/db-games";
import { requireCan } from "@/lib/auth";
import { auditRoleOf, type Permission } from "@/lib/permissions";
import { loadLive } from "@/lib/live";
import { rankingFrom } from "@/lib/standings";
import { levelRanks } from "@/lib/levels";
import { loadCurrentLeagueSession, noLevelSeated, seatRound, standIns } from "@/lib/current-session";

const str = (f: FormData, k: string) => String(f.get(k) ?? "").trim();
const STATUSES: AttendanceStatus[] = ["here", "late", "no_show", "out"];
const METHODS: Method[] = ["random", "seeded", "skill", "rotation", "ranked"];


// ---------- Leagues ----------
/** Creates a league, then goes straight to setting up its first season. */
export async function createLeagueAction(form: FormData) {
  const { org, access } = await requireCan("editLeagues");
  const name = str(form, "name");
  if (!name) redirect("/admin/leagues?error=name");
  if (!canAdd(access.plan, "leagues", (await countLeaguesAndSeasons(org.id)).leagues)) redirect("/admin/leagues?error=limit");
  const ev = await createLeague(org.id, name);
  redirect(`/admin/leagues/${ev.id}/seasons/new`);
}

// ---------- Seasons ----------
/** New season: settings from the form (maybe copied from an earlier season), its sessions, its players. */
export async function createSeasonAction(form: FormData) {
  const { org, access } = await requireCan("editLeagues");
  const league = await getLeague(org.id, str(form, "league"));
  if (!league) redirect("/admin/leagues");
  if (!canAdd(access.plan, "seasons", (await countLeaguesAndSeasons(org.id)).seasons)) redirect(`/admin/leagues/${league.id}`);
  const from = str(form, "from") ? await getSeason(org.id, str(form, "from")) : null;
  const back = `/admin/leagues/${league.id}/seasons/new${from ? `?from=${from.id}` : ""}`;
  const sep = from ? "&" : "?";
  const name = str(form, "name");
  if (!name) redirect(`${back}${sep}error=name`);
  const settings = settingsFromForm((k) => str(form, k), from ? settingsOf(from) : defaultSettings(""));
  if ("error" in settings) redirect(`${back}${sep}error=start_date`);
  const place = placeFromForm((k) => str(form, k));
  if ("error" in place) redirect(`${back}${sep}error=start_time`);
  const players = from && str(form, "players") === "same"
    ? await listRegistrations(org.id, from.id)
    : (await listMembers(org.id)).filter((m) => m.is_active && m.roles.includes("player")).map((m) => m.id);
  const season = await createSeason(org.id, league.id, name, settings, from?.id ?? null, players);
  const placed = await savePlaceIfSet(org.id, "seasons", season.id, place);
  redirect(`/admin/seasons/${season.id}${placed ? "" : "?error=migration"}`);
}

export async function saveSeasonAction(form: FormData) {
  const { org } = await requireCan("editLeagues");
  const season = await getSeason(org.id, str(form, "id"));
  if (!season) redirect("/admin/leagues");
  const back = `/admin/seasons/${season.id}`;
  const settings = settingsFromForm((k) => str(form, k), settingsOf(season));
  if ("error" in settings) redirect(`${back}?error=start_date`);
  const place = placeFromForm((k) => str(form, k));
  if ("error" in place) redirect(`${back}?error=start_time`);
  const kept = await updateSeason(org.id, season.id, str(form, "name") || season.name, settings);
  const placed = await savePlaceIfSet(org.id, "seasons", season.id, place);
  redirect(`${back}?saved=1${kept.length ? `&kept=${kept.join(",")}` : ""}${placed ? "" : "&error=migration"}`);
}

/** Saves a start time / location. Before migration 0011 that only fails if something was filled in. */
async function savePlaceIfSet(orgId: string, table: "seasons" | "sessions", id: string, place: LeagueSessionPlace): Promise<boolean> {
  const ok = await savePlace(orgId, table, id, place);
  return ok || (!place.start_time && !place.location);
}

/** One session's own start time and location (blank = use the season's). */
export async function saveLeagueSessionPlaceAction(form: FormData) {
  const { org } = await requireCan("editLeagues");
  const leagueSession = await getLeagueSession(org.id, str(form, "session"));
  if (!leagueSession) redirect("/admin/leagues");
  const back = `/admin/seasons/${leagueSession.season_id}`;
  const place = placeFromForm((k) => str(form, k));
  if ("error" in place) redirect(`${back}?error=start_time&session=${leagueSession.id}`);
  const ok = await savePlaceIfSet(org.id, "sessions", leagueSession.id, place);
  redirect(`${back}?${ok ? "session_saved" : "error=migration&session"}=${leagueSession.id}`);
}

/** Opens a planned session for check-in (phones can then tap "I'm here"). */
export async function openCheckInAction(form: FormData) {
  const { org } = await requireCan("openSession");
  const leagueSession = await getLeagueSession(org.id, str(form, "session"));
  if (!leagueSession) redirect("/admin/leagues");
  if (leagueSession.status === "scheduled") await setSessionStatus(org.id, leagueSession.id, "check_in");
  redirect(`/admin/sessions/${leagueSession.id}/check-in`);
}

/** Delete a league with no scores, or archive (hide) one that has scores. */
export async function removeLeagueAction(form: FormData) {
  const { org } = await requireCan("editLeagues");
  const league = await getLeague(org.id, str(form, "id"));
  if (!league) redirect("/admin/leagues");
  const back = `/admin/leagues/${league.id}`;
  if (form.get("confirm") !== "yes") redirect(`${back}?error=confirm`);
  if (str(form, "kind") === "archive") {
    await archiveLeague(org.id, league.id);
  } else {
    if (await leagueHasGames(org.id, league.id)) redirect(`${back}?error=scores`);
    await deleteLeague(org.id, league.id);
  }
  redirect(`/admin/leagues?removed=${encodeURIComponent(league.name)}`);
}

/** An extra session (e.g. a make-up session), added at the end of the season and opened now. */
export async function openSessionAction(form: FormData) {
  const { org } = await requireCan("editLeagues");
  const season = await getSeason(org.id, str(form, "season"));
  if (!season) redirect("/admin/leagues");
  const date = /^\d{4}-\d{2}-\d{2}$/.test(str(form, "date")) ? str(form, "date") : new Date().toISOString().slice(0, 10);
  const s = await createLeagueSession(org.id, season, date);
  redirect(`/admin/sessions/${s.id}/check-in`);
}

// ---------- Check-in ----------
/** requireCan(p), then this session (sent back to Leagues if it doesn't exist). */
async function requireCanFor(form: FormData, p: Permission) {
  const admin = await requireCan(p);
  const leagueSession = await getLeagueSession(admin.org.id, str(form, "session"));
  if (!leagueSession) redirect("/admin/leagues");
  return { ...admin, leagueSession: leagueSession, back: `/admin/sessions/${leagueSession.id}/check-in` };
}

export async function adminAttendance(form: FormData) {
  const { org, member, leagueSession: leagueSession, back } = await requireCanFor(form, "checkIn");
  const status = str(form, "status") as AttendanceStatus;
  if (!STATUSES.includes(status)) redirect(back);
  await setAttendance(org.id, leagueSession.id, str(form, "member"), status, { via: "admin", memberId: member.id });
  revalidatePath(back);
}

export async function adminUndo(form: FormData) {
  const { org, leagueSession: leagueSession, back } = await requireCanFor(form, "checkIn");
  await undoAttendance(org.id, leagueSession.id, str(form, "member"));
  revalidatePath(back);
}

export async function walkInAction(form: FormData) {
  const { org, member, leagueSession: leagueSession, back } = await requireCanFor(form, "checkIn");
  const first = str(form, "first_name");
  if (!first) redirect(`${back}?error=name`);
  const role: Role = str(form, "role") === "sub" ? "sub" : "player";
  const [id] = await addMembers(org.id, [{
    first_name: first, last_name: str(form, "last_name"), email: null, phone: str(form, "phone") ? formatPhone(str(form, "phone")) : null,
  }], role);
  if (role === "player") await registerMembers(org.id, leagueSession.season_id, [id]);
  await setAttendance(org.id, leagueSession.id, id, "here", { via: "admin", memberId: member.id, walkIn: true });
  redirect(`${back}?walkin=${encodeURIComponent(first)}`);
}

/** Someone already on the roster but not in this season. */
export async function checkInFromRoster(form: FormData) {
  const { org, member, leagueSession: leagueSession, back } = await requireCanFor(form, "checkIn");
  const m = await getMember(org.id, str(form, "member"));
  if (!m) redirect(back);
  if (str(form, "as") === "player") await registerMembers(org.id, leagueSession.season_id, [m.id]);
  await setAttendance(org.id, leagueSession.id, m.id, "here", { via: "admin", memberId: member.id, walkIn: true });
  redirect(`${back}?walkin=${encodeURIComponent(m.first_name)}`);
}

// ---------- Seating ----------
export async function buildRoundAction(form: FormData) {
  const { org, leagueSession: leagueSession } = await requireCanFor(form, "tables");
  const back = `/admin/sessions/${leagueSession.id}/seating`;
  const number = Math.max(1, Number(str(form, "round")) || 1);
  const method = str(form, "method") as Method;
  if (!METHODS.includes(method)) redirect(back);
  // Rotation needs a previous round, so Round 1 can't use it.
  if (number === 1 && method === "rotation") redirect(`${back}?round=1&error=${encodeURIComponent(L.seating.noRotationRound1)}`);
  // By skill level is for Round 1 only.
  if (number > 1 && method === "skill") redirect(`${back}?round=${number}&error=${encodeURIComponent(L.seating.skillRound1Only)}`);
  const t = (await loadCurrentLeagueSession(org.id, leagueSession.id))!;
  // Checked-in players with no level: ask first, unless the Admin chose "Build anyway".
  if (method === "skill" && str(form, "anyway") !== "1" && noLevelSeated(t, number).length) {
    redirect(`${back}?round=${number}&method=skill&nolevel=1`);
  }
  const existing = t.rounds.find((r) => r.number === number);
  // Regenerate replaces the round, so new tables start unposted. If the old ones were posted, say so.
  const wasPosted = existing?.status === "published";
  if (existing && await roundHasGames(org.id, existing.id)) {
    redirect(`${back}?round=${number}&error=${encodeURIComponent(L.seating.hasGames)}`);
  }
  // Ranked uses this session's standings (season if this session has none yet); seeded uses the season.
  let ranking: string[] = [];
  if (method === "ranked" || method === "seeded") {
    const live = await loadLive(org.id, leagueSession.id);
    const leagueSessionStandings = method === "ranked" && live ? rankingFrom(live.leagueSessionStandings) : [];
    ranking = leagueSessionStandings.length ? leagueSessionStandings : live ? rankingFrom(live.season) : [];
  }
  const result = seatRound(t, number, method, ranking);
  if (!result.ok) redirect(`${back}?round=${number}&error=${encodeURIComponent(result.error)}`);
  const notes = [...result.notes];
  if ((method === "ranked" || method === "seeded") && !ranking.length) notes.push(L.seating.noScores);
  if (method === "skill") {
    const ranks = levelRanks(t.members, t.levels);
    if (!seatedIds(result.layout).some((id) => ranks.has(id))) notes.push(L.seating.noLevels);
  }
  // A sub who took over someone's seat keeps scoring for that player for the rest of the session.
  const subFor = new Map<string, string>();
  for (const r of t.rounds.filter((x) => x.number < number)) {
    for (const tb of r.layout) for (const [w, id] of Object.entries(tb.seats)) {
      const credit = r.credited[`${tb.table}${w}`];
      if (id && credit) subFor.set(id, credit);
    }
  }
  // A booked sub (Subs page) scores for the player they're booked for.
  for (const [player, sub] of standIns(t, number)) subFor.set(sub, player);
  const credited: Record<string, string> = {};
  for (const tb of result.layout) for (const [w, id] of Object.entries(tb.seats)) {
    // Only while that player isn't playing themselves this round.
    if (id && subFor.has(id) && !seatedIds(result.layout).includes(subFor.get(id)!)) credited[`${tb.table}${w}`] = subFor.get(id)!;
  }
  await saveRound(org.id, leagueSession.id, number, method, result.layout, notes, credited);
  if (leagueSession.status === "check_in") await setSessionStatus(org.id, leagueSession.id, "live");
  redirect(`${back}?round=${number}${wasPosted ? "&changed=1" : ""}`);
}

export async function publishRoundAction(form: FormData) {
  const { org, leagueSession: leagueSession } = await requireCanFor(form, "tables");
  const round = (await listRounds(org.id, leagueSession.id)).find((r) => r.id === str(form, "round_id"));
  if (round) await publishRound(org.id, round.id);
  redirect(`/admin/sessions/${leagueSession.id}/seating?round=${round?.number ?? 1}`);
}

export async function seatEditAction(form: FormData) {
  const { org, member, leagueSession: leagueSession } = await requireCanFor(form, "tables");
  const round = (await listRounds(org.id, leagueSession.id)).find((r) => r.id === str(form, "round_id"));
  if (!round) redirect(`/admin/sessions/${leagueSession.id}/seating`);
  const back = `/admin/sessions/${leagueSession.id}/seating?round=${round.number}`;
  const state = { layout: round.layout, credited: round.credited };
  const kind = str(form, "kind");
  const a = parseSeat(str(form, "a")), b = parseSeat(str(form, "b"));
  const markOut = form.get("mark_out") === "on";
  const by = { via: "admin" as const, memberId: member.id };
  const personAt = (s: SeatRef) => round.layout.find((t) => t.table === s.table)?.seats[s.wind];

  let result: EditResult;
  let leaving: string | undefined;
  if (kind === "swap" && a && b) result = swapSeats(state, a, b);
  else if (kind === "sub" && a) { leaving = personAt(a); result = putInSub(state, a, str(form, "member")); }
  else if (kind === "remove" && a) { leaving = personAt(a); result = removeFromSeat(state, a); }
  else if (kind === "add") result = addToTable(state, Number(str(form, "table")), str(form, "member"));
  else result = { ok: false, error: "Pick the seats first." };
  if (!result.ok) redirect(`${back}&error=${encodeURIComponent(result.error)}`);

  await rewriteRoundSeats(org.id, round.id, result.seats.layout, result.seats.credited);
  if (kind === "sub") await setAttendance(org.id, leagueSession.id, str(form, "member"), "here", by);
  if (leaving && markOut) await setAttendance(org.id, leagueSession.id, leaving, "out", by);
  redirect(`${back}&done=1`);
}

// ---------- 3-player tables (when they're off for the season) ----------
/** "Use a 3-player table this session": saved for this session only, written to the audit log. */
export async function allowThreePlayerAction(form: FormData) {
  const { org, member, role } = await requireCan("tables");
  const leagueSession = await getLeagueSession(org.id, str(form, "session"));
  if (!leagueSession) redirect("/admin/leagues");
  await allowThreePlayerForSession(org.id, leagueSession.id, member.id, L.seating.threePlayer.auditReason, auditRoleOf(role));
  const page = str(form, "back") === "live" ? "live" : "seating";
  const round = Number(str(form, "round")) || 1;
  // Seating shows its own "done" text for done=three; Round control shows the message itself.
  redirect(`/admin/sessions/${leagueSession.id}/${page}?round=${round}&done=${page === "live" ? encodeURIComponent(L.seating.threePlayer.done) : "three"}`);
}

// ---------- Session dates (change or skip) ----------
/** Changes one session's date. The page then lists subs who'd said they could play on the old date. */
export async function changeSessionDateAction(form: FormData) {
  const { org } = await requireCan("editLeagues");
  const leagueSession = await getLeagueSession(org.id, str(form, "session"));
  if (!leagueSession) redirect("/admin/leagues");
  const back = `/admin/seasons/${leagueSession.season_id}`;
  const r = await changeLeagueSessionDate(org.id, leagueSession.season_id, leagueSession.id, str(form, "date"));
  if (!r.ok) redirect(`${back}?date_error=${r.error}&session=${leagueSession.id}`);
  redirect(`${back}?date_saved=${leagueSession.id}&old=${r.oldDate}${r.subs.length ? `&subs=${r.subs.join(",")}` : ""}`);
}

/** Skips one date before the season starts. A session is added at the end so the count stays the same. */
export async function skipSessionDateAction(form: FormData) {
  const { org } = await requireCan("editLeagues");
  const leagueSession = await getLeagueSession(org.id, str(form, "session"));
  if (!leagueSession) redirect("/admin/leagues");
  const back = `/admin/seasons/${leagueSession.season_id}`;
  const r = await skipLeagueSessionDate(org.id, leagueSession.season, leagueSession.id);
  if (!r.ok) redirect(`${back}?date_error=${r.error}&session=${leagueSession.id}`);
  redirect(`${back}?skipped=${r.date}${r.subs.length ? `&subs=${r.subs.join(",")}` : ""}`);
}

/** Rounds for one session only. Blank or "reset" = use the league's number. */
export async function setSessionRoundsAction(form: FormData) {
  const { org } = await requireCan("tables");
  const leagueSession = await getLeagueSession(org.id, str(form, "session"));
  if (!leagueSession) redirect("/admin/leagues");
  const back = `/admin/sessions/${leagueSession.id}/seating?round=${Number(str(form, "round")) || 1}`;
  const built = (await listRounds(org.id, leagueSession.id)).length;
  const reset = str(form, "reset") === "1";
  const n = reset ? leagueSession.season.rounds_per_session : Math.round(Number(str(form, "rounds")));
  if (!Number.isFinite(n) || n < 1 || n > 6) redirect(back);
  if (n < built) redirect(`${back}&error=${encodeURIComponent(L.seating.roundsOverride.tooFew(built))}`);
  await setLeagueSessionRounds(org.id, leagueSession.id, reset || n === leagueSession.season.rounds_per_session ? null : n);
  redirect(`${back}&done=rounds`);
}
