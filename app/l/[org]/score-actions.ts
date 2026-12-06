"use server";

// Phone actions: East enters or fixes a score, tablemates confirm or flag, East sends a flag to the Admin.
import { redirect } from "next/navigation";
import { getOrgBySlug } from "@/lib/db";
import { getRound } from "@/lib/db-league";
import {
  autoConfirmMinutes, getGame, insertGame, listGames, recordConfirmation, resubmitGame, rulesFor, sendToAdmin,
} from "@/lib/db-games";
import { checkAnswers, nextGameNumber, seatedAt, seatsFromTable, withPoints, type GameAnswers } from "@/lib/games";
import { L } from "@/lib/labels";
import { getPlayer } from "@/lib/auth";
import { entryLocked } from "@/lib/timer";

const str = (f: FormData, k: string) => String(f.get(k) ?? "").trim();

async function me(form: FormData) {
  const org = await getOrgBySlug(str(form, "org"));
  if (!org) redirect("/");
  const player = await getPlayer(org);
  if (!player) redirect(`/l/${org.slug}`);
  return { org, player, home: `/l/${org.slug}/score` }; // the Score tab
}

function parseAnswers(raw: string): GameAnswers | null {
  try {
    const a = JSON.parse(raw);
    if (a?.outcome === "wall") return { outcome: "wall" };
    if (a?.outcome !== "mahjong") return null;
    return {
      outcome: "mahjong", winner: a.winner, hand_value: Number(a.hand_value), self_pick: !!a.self_pick,
      jokerless: ["yes", "no", "singles_pairs"].includes(a.jokerless) ? a.jokerless : "no",
      thrower: a.self_pick ? null : a.thrower ?? null, high_exposures: !a.self_pick && !!a.high_exposures,
    };
  } catch { return null; }
}

/** East (or any seated player, if East can't) submits a new game; East submits a fixed flagged one. Points are recomputed here. */
export async function submitGameAction(form: FormData) {
  const { org, player, home } = await me(form);
  const ctx = await getRound(org.id, str(form, "round"));
  if (!ctx || ctx.round.status !== "published" || ctx.leagueSession.status === "closed") redirect(home);
  const table = Number(str(form, "table"));
  const back = `${home}/${ctx.round.id}/${table}`;
  const tb = ctx.round.layout.find((t) => t.table === table);
  if (!seatedAt(ctx.round.layout, table, player.id)) redirect(`${back}?error=${encodeURIComponent(L.score.notSeated)}`);
  const answers = parseAnswers(str(form, "answers"));
  const rules = rulesFor(ctx.leagueSession.season);
  const fixing = str(form, "game") ? await getGame(org.id, str(form, "game")) : null;

  if (fixing) {
    if (tb?.seats.E !== player.id) redirect(`${back}?error=${encodeURIComponent(L.score.notEast)}`);
    if (fixing.round_id !== ctx.round.id || fixing.table !== table || fixing.status !== "review") redirect(home);
    const seats = fixing.seats.map(({ points: _p, ...s }) => s);
    const ok = answers && checkAnswers(answers, seats.map((s) => s.wind));
    if (!answers || !ok || !ok.ok) redirect(`${back}?game=${fixing.id}&error=${encodeURIComponent(ok && !ok.ok ? ok.error : "Try again.")}`);
    await resubmitGame(org.id, fixing, answers, withPoints(seats, answers, rules), player.id, autoConfirmMinutes(ctx.leagueSession.season));
    redirect(`${home}?scored=1`);
  }

  // Time called: the game in progress can't be entered (it scores 0).
  if (entryLocked(ctx.round.timer)) redirect(`${home}?locked=1`);
  const seats = seatsFromTable(ctx.round.layout, ctx.round.credited, table);
  const ok = answers && checkAnswers(answers, seats.map((s) => s.wind));
  if (!answers || !ok || !ok.ok) redirect(`${back}?error=${encodeURIComponent(ok && !ok.ok ? ok.error : "Try again.")}`);
  const games = await listGames(org.id, [ctx.round.id]);
  const n = nextGameNumber(games, table, rules);
  if (!n) redirect(`${back}?error=${encodeURIComponent(L.score.tableDone)}`);
  if (Number(str(form, "number")) !== n) redirect(back); // someone else already entered this game; show the next one
  await insertGame(org.id, {
    round_id: ctx.round.id, table, game_number: n, answers, seats: withPoints(seats, answers, rules),
    by: player.id, autoMinutes: autoConfirmMinutes(ctx.leagueSession.season),
  });
  redirect(`${home}?scored=1`);
}

/** A tablemate taps "Looks right" or flags it with a note. */
export async function confirmGameAction(form: FormData) {
  const { org, player, home } = await me(form);
  const g = await getGame(org.id, str(form, "game"));
  if (!g || g.status !== "submitted" || g.submitted_by === player.id) redirect(home);
  if (!g.seats.some((s) => s.played_by === player.id)) redirect(home);
  const flag = str(form, "action") === "flag";
  const note = str(form, "note").slice(0, 500);
  if (flag && !note) redirect(`${home}?flag=${g.id}`);
  await recordConfirmation(org.id, g, player.id, flag ? "flag" : "confirm", flag ? note : null);
  redirect(home);
}

/** East sends a flagged game to the Admin instead of fixing it. */
export async function sendToAdminAction(form: FormData) {
  const { org, player, home } = await me(form);
  const g = await getGame(org.id, str(form, "game"));
  if (!g || g.status !== "review" || g.seats.find((s) => s.wind === "E")?.played_by !== player.id) redirect(home);
  await sendToAdmin(org.id, g, player.id);
  redirect(home);
}
