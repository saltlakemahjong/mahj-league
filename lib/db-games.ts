// Data layer for games, confirmations and the audit log.
// Same rules as lib/db.ts: secret key on the server, so EVERY query filters by
// organization_id explicitly. Tables: supabase/migrations/0003_scores_confirmations_audit.sql

import "server-only";
import { pingLive } from "./live-ping";
import { serviceDb } from "./supabase";
import {
  NMJL_DEFAULT, afterConfirmation, type AuditEntry, type Confirmation, type Game, type GameAnswers,
  type GameSeat, type GameStatus, type RoundRules, type ScoringRules,
} from "./games";
import type { Wind } from "./seating";
import { TIME_MODE_MAX_GAMES, type RoundEndMode } from "./season-plan";

export type GameRow = Game & {
  round_id: string; table_id: string; submitted_by: string | null; submitted_at: string; auto_confirm_at: string | null;
  confirmed_at: string | null; flagged_by: string | null; flag_note: string | null; confirmations: Confirmation[];
};
export type AuditRow = {
  id: string; actor_member_id: string | null; actor_role: "admin" | "team" | "player" | "system";
  entity_id: string; action: string; reason: string | null; before: Game | null; after: Game | null; created_at: string;
};

const db = () => serviceDb();
const now = () => new Date().toISOString();

function must<T>(res: { data: T; error: { message: string } | null }): T {
  if (res.error) throw new Error(`Database error: ${res.error.message}`);
  return res.data;
}

/** Scoring rules for a season. Missing values use the NMJL default.
 *  "Time limit" rounds have no games setting: tables play until time is called, up to 10 games. */
export const rulesFor = (season: { scoring?: Partial<ScoringRules> | null; round_end_mode?: RoundEndMode | null }): RoundRules => {
  const r = { ...NMJL_DEFAULT, ...(season.scoring ?? {}) };
  return season.round_end_mode === "time" ? { ...r, max_games: TIME_MODE_MAX_GAMES, until_time: true } : r;
};
export const autoConfirmMinutes = (season: { auto_confirm_minutes?: number | null }) => season.auto_confirm_minutes ?? 5;

type Row = {
  id: string; round_id: string; table_id: string; game_number: number; status: GameStatus; answers: GameAnswers;
  submitted_by: string | null; submitted_at: string; auto_confirm_at: string | null; confirmed_at: string | null;
  flagged_by: string | null; flag_note: string | null;
  rounds: { number: number };
  round_tables: { table_number: number };
  game_seats: { wind: Wind; credited_member_id: string; played_by_member_id: string; points: number }[];
  game_confirmations: { member_id: string; action: "confirm" | "flag"; note: string | null }[];
};
const ORDER: Wind[] = ["E", "S", "W", "N"];
const toGame = (r: Row): GameRow => ({
  id: r.id, round_id: r.round_id, table_id: r.table_id, round_number: r.rounds.number, table: r.round_tables.table_number, game_number: r.game_number,
  status: r.status, answers: r.answers, submitted_by: r.submitted_by, submitted_at: r.submitted_at,
  auto_confirm_at: r.auto_confirm_at, confirmed_at: r.confirmed_at, flagged_by: r.flagged_by, flag_note: r.flag_note,
  seats: [...r.game_seats].sort((a, b) => ORDER.indexOf(a.wind) - ORDER.indexOf(b.wind)).map((s) => ({
    wind: s.wind, credited: s.credited_member_id, played_by: s.played_by_member_id, points: s.points,
  })),
  confirmations: r.game_confirmations.map((c) => ({ member: c.member_id, action: c.action, note: c.note ?? undefined })),
});
// The table number shown on screen comes from the table record (games.table_id), not games.table_number.
const SELECT = "*, rounds(number), round_tables!games_table_id_fkey(table_number), game_seats(wind,credited_member_id,played_by_member_id,points), game_confirmations(member_id,action,note)";

/** Games in these rounds. Confirms any game whose auto-confirm time has passed first. */
export async function listGames(orgId: string, roundIds: string[]): Promise<GameRow[]> {
  if (!roundIds.length) return [];
  await autoConfirmDue(orgId, roundIds);
  const rows = must(await db().from("games").select(SELECT).eq("organization_id", orgId).in("round_id", roundIds)) as Row[];
  return rows.map(toGame).sort((a, b) => a.round_number - b.round_number || a.table - b.table || a.game_number - b.game_number);
}

export async function getGame(orgId: string, id: string): Promise<GameRow | null> {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  const row = must(await db().from("games").select(SELECT).eq("organization_id", orgId).eq("id", id).maybeSingle()) as Row | null;
  return row ? toGame(row) : null;
}

/** Server clock decides: unflagged games confirm themselves after the league's wait. */
async function autoConfirmDue(orgId: string, roundIds: string[]) {
  const done = must(await db().from("games").update({ status: "confirmed", confirmed_at: now(), updated_at: now() })
    .eq("organization_id", orgId).in("round_id", roundIds).eq("status", "submitted").lt("auto_confirm_at", now())
    .select("id")) as { id: string }[];
  if (done.length) {
    must(await db().from("audit_log").insert(done.map((g) => ({
      organization_id: orgId, actor_role: "system", entity: "game", entity_id: g.id, action: "auto_confirmed",
    }))));
    await pingLive(orgId);
  }
}

const seatRows = (orgId: string, gameId: string, seats: GameSeat[]) => seats.map((s) => ({
  organization_id: orgId, game_id: gameId, wind: s.wind,
  credited_member_id: s.credited, played_by_member_id: s.played_by, points: s.points,
}));

/** The table record for a table number in a round. null if that round has no such table. */
export async function tableIdFor(orgId: string, roundId: string, table: number): Promise<string | null> {
  const row = must(await db().from("round_tables").select("id").eq("organization_id", orgId).eq("round_id", roundId)
    .eq("table_number", table).maybeSingle()) as { id: string } | null;
  return row?.id ?? null;
}

export async function insertGame(orgId: string, g: {
  round_id: string; table: number; game_number: number; answers: GameAnswers; seats: GameSeat[];
  by: string; autoMinutes: number;
  /** An Admin or Team member entered it for the table (East couldn't): saved as confirmed, with the reason. */
  admin?: { reason: string; role: "admin" | "team" };
}): Promise<string> {
  const tableId = await tableIdFor(orgId, g.round_id, g.table);
  if (!tableId) throw new Error(`There is no Table ${g.table} in this round.`);
  const row = must(await db().from("games").insert({
    organization_id: orgId, round_id: g.round_id, table_id: tableId, table_number: g.table, game_number: g.game_number,
    answers: g.answers, submitted_by: g.by,
    ...(g.admin
      ? { status: "confirmed", confirmed_at: now(), auto_confirm_at: null }
      : { auto_confirm_at: new Date(Date.now() + g.autoMinutes * 60_000).toISOString() }),
  }).select("id").single()) as { id: string };
  must(await db().from("game_seats").insert(seatRows(orgId, row.id, g.seats)));
  await addAudit(orgId, g.admin
    ? { actor: g.by, role: g.admin.role, gameId: row.id, action: "admin_entered", reason: g.admin.reason }
    : { actor: g.by, role: "player", gameId: row.id, action: "submitted" });
  return row.id;
}

/** The Admin confirms a game tablemates haven't confirmed yet. Only a game still waiting on them. */
export async function adminConfirmGame(orgId: string, adminId: string, g: GameRow, reason: string, role: "admin" | "team"): Promise<boolean> {
  const done = must(await db().from("games").update({ status: "confirmed", confirmed_at: now(), auto_confirm_at: null, updated_at: now() })
    .eq("organization_id", orgId).eq("id", g.id).eq("status", "submitted").select("id")) as { id: string }[];
  if (!done.length) return false;
  await addAudit(orgId, { actor: adminId, role, gameId: g.id, action: "admin_confirmed", reason });
  return true;
}

/** East fixes a flagged game: new answers, flags cleared, the table confirms again. */
export async function resubmitGame(orgId: string, before: GameRow, answers: GameAnswers, seats: GameSeat[], by: string, autoMinutes: number) {
  must(await db().from("games").update({
    answers, status: "submitted", flagged_by: null, flag_note: null, confirmed_at: null, updated_at: now(),
    auto_confirm_at: new Date(Date.now() + autoMinutes * 60_000).toISOString(),
  }).eq("organization_id", orgId).eq("id", before.id));
  await replaceSeats(orgId, before.id, seats);
  must(await db().from("game_confirmations").delete().eq("organization_id", orgId).eq("game_id", before.id));
  await addAudit(orgId, { actor: by, role: "player", gameId: before.id, action: "east_fixed", reason: before.flag_note });
}

async function replaceSeats(orgId: string, gameId: string, seats: GameSeat[]) {
  must(await db().from("game_seats").delete().eq("organization_id", orgId).eq("game_id", gameId));
  must(await db().from("game_seats").insert(seatRows(orgId, gameId, seats)));
}

/** A tablemate confirms or flags. Returns the game's new status. */
export async function recordConfirmation(orgId: string, g: GameRow, memberId: string, action: "confirm" | "flag", note: string | null) {
  must(await db().from("game_confirmations").upsert({
    organization_id: orgId, game_id: g.id, member_id: memberId, action, note,
  }, { onConflict: "game_id,member_id" }));
  const all = [...g.confirmations.filter((c) => c.member !== memberId), { member: memberId, action, note: note ?? undefined }];
  const status = afterConfirmation(g, g.submitted_by ?? "", all);
  const patch: Record<string, unknown> = { status, updated_at: now() };
  if (status === "confirmed") patch.confirmed_at = now();
  if (action === "flag") { patch.flagged_by = memberId; patch.flag_note = note; patch.auto_confirm_at = null; }
  must(await db().from("games").update(patch).eq("organization_id", orgId).eq("id", g.id).eq("status", "submitted"));
  await addAudit(orgId, { actor: memberId, role: "player", gameId: g.id, action: action === "flag" ? "flagged" : "confirmed", reason: note });
  return status;
}

/** East sends a flagged game on to the Admin. */
export async function sendToAdmin(orgId: string, g: GameRow, by: string) {
  must(await db().from("games").update({ status: "disputed", updated_at: now() })
    .eq("organization_id", orgId).eq("id", g.id).eq("status", "review"));
  await addAudit(orgId, { actor: by, role: "player", gameId: g.id, action: "sent_to_admin" });
}

/** Saves an Admin correction (see correctGame in lib/games.ts) and writes the audit entry. */
export async function saveCorrection(orgId: string, adminId: string, roundId: string, audit: AuditEntry, role: "admin" | "team") {
  const a = audit.after;
  // Moving to another table points the game at that table's record (same round).
  const tableId = await tableIdFor(orgId, roundId, a.table);
  if (!tableId) throw new Error(`There is no Table ${a.table} in this round.`);
  must(await db().from("games").update({
    table_id: tableId, table_number: a.table, game_number: a.game_number, status: a.status, answers: a.answers, updated_at: now(),
    confirmed_at: a.status === "confirmed" ? now() : null, auto_confirm_at: null,
  }).eq("organization_id", orgId).eq("id", a.id));
  await replaceSeats(orgId, a.id, a.seats);
  await addAudit(orgId, {
    actor: adminId, role, gameId: a.id, action: audit.action, reason: audit.reason, before: audit.before, after: { ...a, table_id: tableId } as Game,
  });
}

export async function addAudit(orgId: string, e: {
  actor: string | null; role: AuditRow["actor_role"]; gameId: string; action: string;
  reason?: string | null; before?: Game; after?: Game;
}) {
  must(await db().from("audit_log").insert({
    organization_id: orgId, actor_member_id: e.actor, actor_role: e.role, entity: "game", entity_id: e.gameId,
    action: e.action, reason: e.reason ?? null, before: e.before ?? null, after: e.after ?? null,
  }));
  await pingLive(orgId); // every game change ends here, so every screen updates
}

export async function listAudit(orgId: string, gameIds: string[]): Promise<AuditRow[]> {
  if (!gameIds.length) return [];
  return must(await db().from("audit_log").select("id,actor_member_id,actor_role,entity_id,action,reason,before,after,created_at")
    .eq("organization_id", orgId).eq("entity", "game").in("entity_id", gameIds).order("created_at", { ascending: false })) as AuditRow[];
}

/** True if this person has any game on record (so they can't be deleted from the roster). */
export async function hasGameHistory(orgId: string, memberId: string): Promise<boolean> {
  const { count, error } = await db().from("game_seats").select("id", { count: "exact", head: true })
    .eq("organization_id", orgId).or(`credited_member_id.eq.${memberId},played_by_member_id.eq.${memberId}`);
  if (error) {
    // Before the scores migration is run there is no history to protect.
    if (/game_seats/.test(error.message)) return false;
    throw new Error(`Database error: ${error.message}`);
  }
  if ((count ?? 0) > 0) return true;
  // Also anyone named in the audit log (it can't be changed, so their record must stay).
  const audit = await db().from("audit_log").select("id", { count: "exact", head: true })
    .eq("organization_id", orgId).eq("actor_member_id", memberId);
  if (audit.error) throw new Error(`Database error: ${audit.error.message}`);
  return (audit.count ?? 0) > 0;
}

/** True if a round has any games (Regenerate would wipe them, so it's blocked). */
export async function roundHasGames(orgId: string, roundId: string): Promise<boolean> {
  const { count, error } = await db().from("games").select("id", { count: "exact", head: true })
    .eq("organization_id", orgId).eq("round_id", roundId);
  if (error) {
    if (/games/.test(error.message)) return false;
    throw new Error(`Database error: ${error.message}`);
  }
  return (count ?? 0) > 0;
}

/** True if any session of this league has a game entered. */
export async function leagueHasGames(orgId: string, eventId: string): Promise<boolean> {
  const { count, error } = await db().from("games").select("id, rounds!inner(sessions!rounds_session_id_fkey!inner(event_id))", { count: "exact", head: true })
    .eq("organization_id", orgId).eq("rounds.sessions.event_id", eventId);
  if (error) throw new Error(`Database error: ${error.message}`);
  return (count ?? 0) > 0;
}
