import Link from "next/link";
import { notFound } from "next/navigation";
import { Live } from "@/app/components/live";
import { getMember, getOrgBySlug } from "@/lib/db";
import { listSessions, openSessions, seasonsForMember, type Round } from "@/lib/db-league";
import { L } from "@/lib/labels";
import { loadLive } from "@/lib/live";
import { WINDS } from "@/lib/seating";
import { getPlayer } from "@/lib/auth";
import { StandingsView } from "./standings-view";

const S = L.standings;

/** Which table each player's score is at this round (a sub's seat counts for the player). */
function tableOf(round: Round | null) {
  const out = new Map<string, number>();
  for (const t of round?.layout ?? []) {
    for (const w of WINDS) {
      const id = t.seats[w];
      if (id) out.set(round!.credited[`${t.table}${w}`] ?? id, t.table);
    }
  }
  return out;
}

/** The session to show: an open one, else the latest session that has started. */
async function pickSession(orgId: string, memberId: string, isSub: boolean, wanted?: string) {
  const seasons = await seasonsForMember(orgId, memberId);
  const open = await openSessions(orgId, isSub ? undefined : seasons);
  if (open.length) return { id: (open.find((s) => s.id === wanted) ?? open[0]).id, choices: open };
  const past = (await Promise.all(seasons.map((id) => listSessions(orgId, id)))).flat()
    .filter((s) => s.status !== "scheduled").sort((a, b) => b.date.localeCompare(a.date));
  return past[0] ? { id: past[0].id, choices: [] } : null;
}

/** Phone: This session / Season standings, my rank card, full leaderboard with my row highlighted. */
export default async function PlayerStandings({ params, searchParams }: {
  params: Promise<{ org: string }>; searchParams: Promise<{ view?: string; s?: string }>;
}) {
  const org = await getOrgBySlug((await params).org);
  if (!org) notFound();
  const me = await getPlayer(org);
  if (!me) return <main><Link href={`/l/${org.slug}`} className="btn big">{L.player.signIn}</Link></main>;
  const sp = await searchParams;
  const season = sp.view === "season";
  const isSub = !!(await getMember(org.id, me.id))?.roles.includes("sub");
  const back = null; // the bottom bar replaces the back link

  const pick = await pickSession(org.id, me.id, isSub, sp.s);
  const live = pick ? await loadLive(org.id, pick.id) : null;
  if (!live) return <main>{back}<h1>{S.title}</h1><div className="notice">{S.noLeagueSession}</div></main>;

  return (
    <StandingsView
      liveSync={<Live orgId={org.id} seconds={15} />} back={back} season={season}
      heading={`${live.league.name} · ${L.league.sessionName(live.leagueSession.number)}`}
      me={{ id: me.id, name: `${me.first_name} ${me.last_name}`.trim() }} isSub={isSub}
      rows={season ? live.season : live.leagueSessionStandings} moves={season ? live.seasonMoves : live.leagueSessionMoves}
      names={live.names} tables={tableOf(live.current)} live={live.leagueSession.status !== "closed"} waitingGames={live.waitingGames}
      href={(view, s = pick!.id) => `?view=${view}&s=${s}`}
      choices={pick!.choices.map((c) => ({ id: c.id, name: c.league.name }))} current={pick!.id}
    />
  );
}
