import Link from "next/link";
import { notFound } from "next/navigation";
import { countLeaguesAndSeasons, getLeague, listRegistrations, listSeasons } from "@/lib/db-league";
import { canAdd } from "@/lib/plan";
import { fmtDate } from "@/lib/format";
import { L } from "@/lib/labels";
import { requirePage } from "@/lib/auth";
import { can } from "@/lib/permissions";
import { leagueHasGames } from "@/lib/db-games";
import { removeLeagueAction } from "../../../league-actions";

const S = L.season;

export default async function LeaguePage({ params, searchParams }: {
  params: Promise<{ id: string }>; searchParams: Promise<{ error?: string }>;
}) {
  const { org, access, role } = await requirePage("viewLeagues");
  const canEdit = can(role, "editLeagues"); // Team members see leagues read-only
  const canAddSeason = canAdd(access.plan, "seasons", (await countLeaguesAndSeasons(org.id)).seasons);
  const league = await getLeague(org.id, (await params).id);
  if (!league) notFound();
  const seasons = await listSeasons(org.id, league.id);
  const counts = await Promise.all(seasons.map((s) => listRegistrations(org.id, s.id).then((r) => r.length)));
  const sp = await searchParams;
  const hasScores = await leagueHasGames(org.id, league.id);
  const R = L.league.remove;

  return (
    <>
      <div>
        <Link href="/admin/leagues" className="sub">← {L.league.title}</Link>
        <h1>{league.name}</h1>
      </div>

      <div className="card stack" style={{ maxWidth: 720 }}>
        <div className="row" style={{ alignItems: "center" }}>
          <h2 style={{ flex: 1, margin: 0 }}>{L.league.seasons}</h2>
          {canEdit && canAddSeason && <Link className="btn" href={`/admin/leagues/${league.id}/seasons/new`}>{S.newTitle}</Link>}
        </div>
        {canEdit && !canAddSeason && <div className="notice">{L.plan.limitSeason}</div>}
        {seasons.length === 0 && <p className="muted" style={{ margin: 0 }}>{L.league.noSeasons}</p>}
        {[...seasons].reverse().map((s) => (
          <div key={s.id} className="row" style={{ alignItems: "center" }}>
            <div style={{ flex: 1 }}>
              <Link className="name" href={`/admin/seasons/${s.id}`}>{s.name}</Link>
              <div className="sub">
                {fmtDate(s.start_date)} · {S.summary(s.nights_count, S.frequencies[s.frequency], s.rounds_per_session)} · {counts[seasons.indexOf(s)]} {L.league.players}
              </div>
            </div>
            <Link className="btn secondary small" href={`/admin/seasons/${s.id}`}>{L.league.sessions}</Link>
          </div>
        ))}
      </div>

      {canEdit && (
      <form action={removeLeagueAction} className="card stack" style={{ maxWidth: 560, borderColor: "var(--c-alert)" }}>
        <input type="hidden" name="id" value={league.id} />
        <input type="hidden" name="kind" value={hasScores ? "archive" : "delete"} />
        <h2>{hasScores ? R.archiveTitle : R.deleteTitle}</h2>
        <p className="muted" style={{ margin: 0, fontSize: 14 }}>{hasScores ? R.archiveHelp : R.deleteHelp}</p>
        {sp.error === "confirm" && <div className="error" role="alert">{R.tickFirst}</div>}
        {sp.error === "scores" && <div className="error" role="alert">{R.hasScores}</div>}
        <label style={{ flexDirection: "row", alignItems: "center", fontWeight: 700 }}><input type="checkbox" name="confirm" value="yes" /> {R.confirm}</label>
        <div><button className="btn danger">{hasScores ? R.archive : R.delete}</button></div>
      </form>
      )}
    </>
  );
}
