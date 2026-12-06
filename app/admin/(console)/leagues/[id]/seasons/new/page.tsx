import Link from "next/link";
import { notFound } from "next/navigation";
import { countLeaguesAndSeasons, getLeague, getSeason, listAllSeasons } from "@/lib/db-league";
import { canAdd } from "@/lib/plan";
import { todayIn } from "@/lib/format";
import { L } from "@/lib/labels";
import { copySettings, defaultSettings, nextStartAfter } from "@/lib/season-plan";
import { requirePage } from "@/lib/auth";
import { createSeasonAction } from "../../../../../league-actions";
import { SeasonFields } from "../../../season-fields";

const S = L.season;

export default async function NewSeasonPage({ params, searchParams }: {
  params: Promise<{ id: string }>; searchParams: Promise<{ from?: string; error?: string }>;
}) {
  const { org, access } = await requirePage("editLeagues");
  const league = await getLeague(org.id, (await params).id);
  if (!league) notFound();
  if (!canAdd(access.plan, "seasons", (await countLeaguesAndSeasons(org.id)).seasons)) {
    return (
      <>
        <Link href={`/admin/leagues/${league.id}`} className="sub">← {league.name}</Link>
        <div className="notice" style={{ maxWidth: 560 }}>{L.plan.limitSeason}</div>
      </>
    );
  }
  const sp = await searchParams;
  const all = await listAllSeasons(org.id);
  // Default: copy this league's latest season, if it has one.
  const fromId = sp.from ?? all.find((x) => x.event_id === league.id)?.id ?? "";
  const from = fromId ? await getSeason(org.id, fromId) : null;
  const settings = from ? copySettings(from, nextStartAfter(from)) : defaultSettings(todayIn(org.timezone));

  return (
    <>
      <div>
        <Link href={`/admin/leagues/${league.id}`} className="sub">← {league.name}</Link>
        <h1>{S.newFor(league.name)}</h1>
      </div>

      {all.length > 0 && (
        <form method="get" className="card row" style={{ alignItems: "end", maxWidth: 720 }}>
          <label style={{ flex: 1 }}>{S.copyFrom}
            <select name="from" defaultValue={from?.id ?? ""}>
              <option value="">{S.copyNone}</option>
              {all.map((x) => <option key={x.id} value={x.id}>{x.league.name} · {x.name}</option>)}
            </select>
          </label>
          <button className="btn secondary">{S.copyLoad}</button>
        </form>
      )}
      {from && <div className="notice" role="status">{S.copied(`${from.league.name} · ${from.name}`)}</div>}
      {sp.error === "name" && <div className="error" role="alert">{S.nameError}</div>}
      {sp.error === "start_date" && <div className="error" role="alert">{S.startDateError}</div>}
      {sp.error === "start_time" && <div className="error" role="alert">{S.startTimeError}</div>}

      <form action={createSeasonAction} className="card stack" style={{ maxWidth: 720 }}>
        <input type="hidden" name="league" value={league.id} />
        <input type="hidden" name="from" value={from?.id ?? ""} />
        <label>{S.name}<input name="name" required placeholder={S.namePlaceholder} /></label>
        <SeasonFields s={settings} place={from ?? undefined} />
        <p className="muted" style={{ margin: 0, fontSize: 14 }}>{S.datesAfterCreate}</p>
        <fieldset className="stack" style={{ border: 0, padding: 0, margin: 0, gap: 4 }}>
          <legend><h3 style={{ margin: "0 0 6px" }}>{S.players}</h3></legend>
          {from && (
            <label style={{ flexDirection: "row", alignItems: "center" }}>
              <input type="radio" name="players" value="same" defaultChecked /> {S.playersSame(`${from.league.name} · ${from.name}`)}
            </label>
          )}
          <label style={{ flexDirection: "row", alignItems: "center" }}>
            <input type="radio" name="players" value="all" defaultChecked={!from} /> {S.playersAll}
          </label>
          <span className="sub">{S.playersHelp}</span>
        </fieldset>
        <div><button className="btn">{S.create}</button></div>
      </form>
    </>
  );
}
