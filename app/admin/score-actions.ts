"use server";

// Admin corrections. Every change needs a reason and is written to the audit log.
import { redirect } from "next/navigation";
import { getRound, listRegistrations } from "@/lib/db-league";
import { getGame, listGames, rulesFor, saveCorrection } from "@/lib/db-games";
import { correctGame, type Correction, type GameAnswers } from "@/lib/games";
import { L } from "@/lib/labels";
import type { Wind } from "@/lib/seating";
import { requireOpenAdmin } from "@/lib/session";

const str = (f: FormData, k: string) => String(f.get(k) ?? "").trim();

export async function correctGameAction(form: FormData) {
  const admin = await requireOpenAdmin(); // signed in, club not locked
  const { org, member } = admin;
  const game = await getGame(org.id, str(form, "game"));
  const ctx = game && await getRound(org.id, game.round_id);
  if (!game || !ctx) redirect("/admin/leagues");
  const back = `/admin/sessions/${ctx.session.id}/scores?game=${game.id}`;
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

  const [roundGames, regs] = await Promise.all([listGames(org.id, [ctx.round.id]), listRegistrations(org.id, ctx.session.season_id)]);
  const r = correctGame(game, c, {
    rules: rulesFor(ctx.session.season), layout: ctx.round.layout, credited: ctx.round.credited,
    roundGames, registered: new Set(regs),
  });
  if (!r.ok) fail(r.error);
  else await saveCorrection(org.id, member.id, r.audit);
  redirect(`${back}&saved=1`);
}
