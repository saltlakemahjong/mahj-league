import Link from "next/link";
import { notFound } from "next/navigation";
import { ScoreEntry } from "@/app/components/score-entry";
import { listGames, rulesFor } from "@/lib/db-games";
import { gameCounter } from "@/lib/games";
import { L } from "@/lib/labels";
import { WINDS } from "@/lib/seating";
import { getAdmin } from "@/lib/session";
import { fullName, loadTonight } from "@/lib/tonight";
import { adminEnterGameAction } from "../../../../../score-actions";

const C = L.corrections;

/** Admin laptop: enter a game for a table when East's phone isn't working. Step 1 pick table + reason, step 2 guided entry. */
export default async function AdminEnterPage({ params, searchParams }: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ round?: string; table?: string; reason_kind?: string; note?: string; error?: string }>;
}) {
  const { org } = (await getAdmin())!;
  const t = await loadTonight(org.id, (await params).id);
  if (!t) notFound();
  const sp = await searchParams;
  const back = `/admin/sessions/${t.session.id}/scores`;
  const posted = t.rounds.filter((r) => r.status === "published");
  const round = posted.find((r) => r.id === sp.round) ?? posted.at(-1);
  const rules = rulesFor(t.session.season);
  const games = round ? await listGames(org.id, [round.id]) : [];
  const table = round?.layout.find((tb) => tb.table === Number(sp.table));
  const reason = [sp.reason_kind, sp.note?.trim()].filter(Boolean).join(": ");
  const n = table ? gameCounter(games, table.table, rules).current : null;

  return (
    <>
      <div>
        <Link href={back} className="sub">← {C.title}</Link>
        <h1>{C.enterTitle} · {t.session.league.name} · {L.league.sessionName(t.session.number)}</h1>
        <p className="muted" style={{ margin: "4px 0 0" }}>{C.enterHelp}</p>
      </div>
      {sp.error && <div className="error" role="alert">{sp.error}</div>}
      {!round ? <div className="notice">{C.noTables}</div> : !table || !reason ? (
        <form className="card stack" style={{ maxWidth: 560 }}>
          {posted.length > 1 && (
            <label>Round
              <select name="round" defaultValue={round.id}>
                {posted.map((r) => <option key={r.id} value={r.id}>{L.seating.round(r.number)}</option>)}
              </select>
            </label>
          )}
          {posted.length === 1 && <input type="hidden" name="round" value={round.id} />}
          <label>{C.table}
            <select name="table" defaultValue={sp.table ?? ""} required>
              <option value="" disabled>Pick a table</option>
              {round.layout.map((tb) => {
                const c = gameCounter(games, tb.table, rules);
                const who = WINDS.filter((w) => tb.seats[w]).map((w) => `${w} ${fullName(t.byId.get(tb.seats[w]!))}`).join(" · ");
                return <option key={tb.table} value={tb.table} disabled={!c.current}>
                  {L.seating.table(tb.table)} · {c.current ? L.games.counter(c.current, c.total) : L.games.allPlayed(c.total)} · {who}
                </option>;
              })}
            </select>
          </label>
          <fieldset className="stack" style={{ gap: 6, border: 0, padding: 0, margin: 0 }}>
            <legend style={{ fontWeight: 800, marginBottom: 8 }}>{C.reason}</legend>
            <div className="reason-chips">
              {C.enterReasons.map((r, i) => <label key={r}><input type="radio" name="reason_kind" value={r} defaultChecked={i === 0} /> {r}</label>)}
            </div>
          </fieldset>
          <label>{C.note}<input name="note" maxLength={300} /></label>
          <div><button className="btn">{C.enterNext}</button></div>
        </form>
      ) : !n ? <div className="notice">{C.tableDone(table.table)}</div> : (
        <div style={{ maxWidth: 480 }}>
          <div className="notice" style={{ marginBottom: 12 }}>{C.reason.replace(/ \(.*\)/, "")}: {reason}</div>
          <ScoreEntry
            seats={WINDS.filter((w) => table.seats[w]).map((w) => ({ wind: w, name: fullName(t.byId.get(table.seats[w]!)) }))}
            rules={rules} table={table.table} gameNumber={n} confirmNote={C.enterNote}
            hidden={{ round: round.id, table: String(table.table), number: String(n), reason }}
            action={adminEnterGameAction}
          />
        </div>
      )}
    </>
  );
}
