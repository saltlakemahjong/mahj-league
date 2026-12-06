import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { ScoreEntry } from "@/app/components/score-entry";
import { getOrgBySlug, listMembers } from "@/lib/db";
import { getRound } from "@/lib/db-league";
import { getGame, listGames, rulesFor } from "@/lib/db-games";
import { nextGameNumber, seatedAt } from "@/lib/games";
import { L } from "@/lib/labels";
import { WINDS } from "@/lib/seating";
import { getPlayer } from "@/lib/auth";
import { entryLocked } from "@/lib/timer";
import { submitGameAction } from "../../../score-actions";

/** Phone: guided score entry for a table. East enters; any seated player can if East can't. East fixes flags. */
export default async function ScorePage({ params, searchParams }: {
  params: Promise<{ org: string; round: string; table: string }>; searchParams: Promise<{ game?: string; error?: string }>;
}) {
  const p = await params;
  const org = await getOrgBySlug(p.org);
  if (!org) notFound();
  const home = `/l/${org.slug}`;
  const player = await getPlayer(org);
  if (!player) redirect(home);
  const ctx = await getRound(org.id, p.round);
  const table = Number(p.table);
  const tb = ctx?.round.layout.find((t) => t.table === table);
  if (!ctx || !tb || ctx.round.status !== "published" || ctx.leagueSession.status === "closed") redirect(home);
  const sp = await searchParams;
  const back = <Link href={`${home}/score`} className="sub">← {L.player.tabs.score}</Link>;
  if (!seatedAt(ctx.round.layout, table, player.id)) return <main>{back}<div className="notice">{L.score.notSeated}</div></main>;

  const rules = rulesFor(ctx.leagueSession.season);
  const fixing = sp.game ? await getGame(org.id, sp.game) : null;
  if (fixing && tb.seats.E !== player.id) return <main>{back}<div className="notice">{L.score.notEast}</div></main>;
  if (fixing && (fixing.status !== "review" || fixing.round_id !== ctx.round.id || fixing.table !== table)) redirect(home);
  const n = fixing?.game_number ?? nextGameNumber(await listGames(org.id, [ctx.round.id]), table, rules);
  const names = new Map((await listMembers(org.id)).map((m) => [m.id, `${m.first_name} ${m.last_name}`.trim()]));
  const seats = fixing
    ? fixing.seats.map((s) => ({ wind: s.wind, name: names.get(s.played_by) ?? "?", isMe: s.played_by === player.id }))
    : WINDS.filter((w) => tb.seats[w]).map((w) => ({ wind: w, name: names.get(tb.seats[w]!) ?? "?", isMe: tb.seats[w] === player.id }));

  return (
    <main>
      {back}
      {sp.error && <div className="error" role="alert">{sp.error}</div>}
      {fixing?.flag_note && <div className="notice"><b>{L.games.flaggedBy(names.get(fixing.flagged_by ?? "") ?? "?")}:</b> “{fixing.flag_note}”</div>}
      {!fixing && entryLocked(ctx.round.timer) ? <div className="notice">{L.timer.locked}</div>
        : !n ? <div className="notice">{L.score.tableDone}</div> : (
        <ScoreEntry
          seats={seats} rules={rules} table={table} gameNumber={n} initial={fixing?.answers} resubmit={!!fixing}
          hidden={{ org: org.slug, round: ctx.round.id, table: String(table), number: String(n), ...(fixing ? { game: fixing.id } : {}) }}
          action={submitGameAction}
        />
      )}
    </main>
  );
}
