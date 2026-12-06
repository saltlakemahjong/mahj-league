"use server";

// Admin and Team member corrections. Every change needs a reason and is written to the audit log.
import { redirect } from "next/navigation";
import { getRound, listRegistrations } from "@/lib/db-league";
import { adminConfirmGame, getGame, insertGame, listGames, rulesFor, saveCorrection } from "@/lib/db-games";
import { checkAnswers, correctGame, nextGameNumber, seatsFromTable, withPoints, type Correction, type GameAnswers } from "@/lib/games";
import { L } from "@/lib/labels";
import type { Wind } from "@/lib/seating";
import { requireCan } from "@/lib/auth";
import { auditRoleOf } from "@/lib/permissions";

const str = (f: FormData, k: string) => String(f.get(k) ?? "").trim();

export async function correctGameAction(form: FormData) {
  const { org, member, role } = await requireCan("scoreCorrections"); // signed in, allowed, club not locked
  const game = await getGame(org.id, str(form, "game"));
  const ctx = game && await getRound(org.id, game.round_id);
  if (!game || !ctx) redirect("/admin/leagues");
  const back = `/admin/sessions/${ctx.leagueSession.id}/scores?game=${game.id}`;
  const fail = (msg: string) => redirect(`${back}&error=${encodeURIComponent(msg)}`);

  const reason = [str(form, "reason_kind"), str(form, "note")].filter(Boolean).join(": ");
  if (!reason) fail(L.corrections.needReason);

  const c: Correction = { reason };
  if (str(form, "kind") !== "keep") {
    try { c.answers = JSON.parse(str(form, "answers")) as GameAnswers; } catch { fail("Try again."); }
    const table = Number(str(form, "table"));
    if (table) c.table = table;
    const playedBy: Partial<Record<Wind, string>> = {};
    for (const w of ["E", "S", "W", "N"] as Wind[]) if (str(form, `played_${w}`)) playedBy[w] = str(form, `played_${w}`);
    c.playedBy = playedBy;
    c.status = str(form, "status") === "voided" ? "voided" : "confirmed";
  }

  const [roundGames, regs] = await Promise.all([listGames(org.id, [ctx.round.id]), listRegistrations(org.id, ctx.leagueSession.season_id)]);
  const r = correctGame(game, c, {
    rules: rulesFor(ctx.leagueSession.season), layout: ctx.round.layout, credited: ctx.round.credited,
    roundGames, registered: new Set(regs),
  });
  if (!r.ok) fail(r.error);
  else await saveCorrection(org.id, member.id, game.round_id, r.audit, auditRoleOf(role));
  redirect(`${back}&saved=1`);
}

const reasonFrom = (form: FormData) => [str(form, "reason_kind"), str(form, "note")].filter(Boolean).join(": ").slice(0, 500);

/** Admin confirms a game the tablemates haven't confirmed (e.g. a phone died). Reason required. */
export async function adminConfirmAction(form: FormData) {
  const { org, member, role } = await requireCan("scoreCorrections");
  const game = await getGame(org.id, str(form, "game"));
  const ctx = game && await getRound(org.id, game.round_id);
  if (!game || !ctx) redirect("/admin/leagues");
  const back = `/admin/sessions/${ctx.leagueSession.id}/scores?game=${game.id}`;
  const reason = reasonFrom(form);
  if (!reason) redirect(`${back}&error=${encodeURIComponent(L.corrections.needReason)}`);
  await adminConfirmGame(org.id, member.id, game, reason, auditRoleOf(role));
  redirect(`${back}&confirmed=1`);
}

/** Admin enters a game for a table when East can't. Saved as confirmed, reason in the audit log. */
export async function adminEnterGameAction(form: FormData) {
  const { org, member, role } = await requireCan("scoreCorrections");
  const ctx = await getRound(org.id, str(form, "round"));
  if (!ctx || ctx.round.status !== "published") redirect("/admin/leagues");
  const table = Number(str(form, "table"));
  const base = `/admin/sessions/${ctx.leagueSession.id}/scores`;
  const back = `${base}/enter?round=${ctx.round.id}&table=${table}`;
  const fail = (msg: string) => redirect(`${back}&error=${encodeURIComponent(msg)}`);
  const reason = str(form, "reason").slice(0, 500);
  if (!reason) fail(L.corrections.needReason);
  let answers: GameAnswers | null = null;
  try { answers = JSON.parse(str(form, "answers")) as GameAnswers; } catch { fail("Try again."); }
  const seats = seatsFromTable(ctx.round.layout, ctx.round.credited, table);
  if (!seats.length) fail("Try again.");
  const ok = checkAnswers(answers!, seats.map((s) => s.wind));
  if (!ok.ok) fail(ok.error);
  const rules = rulesFor(ctx.leagueSession.season);
  const n = nextGameNumber(await listGames(org.id, [ctx.round.id]), table, rules);
  if (!n) fail(L.corrections.tableDone(table));
  if (Number(str(form, "number")) !== n) redirect(back); // the table entered it meanwhile; show the next one
  const id = await insertGame(org.id, {
    round_id: ctx.round.id, table, game_number: n!, answers: answers!, seats: withPoints(seats, answers!, rules),
    by: member.id, autoMinutes: 0, admin: { reason, role: auditRoleOf(role) },
  });
  redirect(`${base}?game=${id}&entered=1`);
}
