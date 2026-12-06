import { SessionContext } from "@/app/admin/(console)/session-context";
import Link from "next/link";
import { notFound } from "next/navigation";
import { AutoRefresh } from "@/app/components/auto-refresh";
import { roundsFor } from "@/lib/db-league";
import { L } from "@/lib/labels";
import { WINDS, seatedIds, type Method } from "@/lib/seating";
import { requirePage } from "@/lib/auth";
import { defaultMethod, fullName, hereIds, loadCurrentLeagueSession, noLevelSeated, roundWarnings } from "@/lib/current-session";
import { buildRoundAction, publishRoundAction, setSessionRoundsAction } from "../../../../league-actions";
import { SeatEditor } from "./seat-editor";
import { MethodPicker } from "./method-picker";
import { levelRanks, mixedTables } from "@/lib/levels";
import { Bench } from "./bench";
import { ThreePlayerConfirm } from "./three-player-confirm";

export default async function SeatingPage({ params, searchParams }: {
  params: Promise<{ id: string }>; searchParams: Promise<{ round?: string; error?: string; done?: string; changed?: string; method?: string; nolevel?: string }>;
}) {
  const { org } = await requirePage("tables");
  const t = await loadCurrentLeagueSession(org.id, (await params).id);
  if (!t) notFound();
  const sp = await searchParams;
  const total = Math.max(roundsFor(t.leagueSession), t.rounds.length);
  const RO = L.seating.roundsOverride;
  const n = Math.min(Math.max(1, Number(sp.round) || (t.rounds.at(-1)?.number ?? 1)), total);
  const round = t.rounds.find((r) => r.number === n);
  const canBuild = n === 1 || t.rounds.some((r) => r.number === n - 1);
  const here = hereIds(t);
  const name = (id: string) => fullName(t.byId.get(id));
  const isSub = (id: string) => !t.registered.has(id);
  const warn = round ? roundWarnings(t, round) : null;
  const methods: Method[] = n === 1 ? ["random", "seeded", "skill"] : ["rotation", "ranked", "random"];
  // Levels are shown here (Admin screen) for "By skill level" rounds only. Never on phones or the TV.
  const levelName = new Map(t.levels.map((l) => [l.id, l.name]));
  const levelOf = (id: string) => { const lv = t.byId.get(id)?.level_id; return (lv && levelName.get(lv)) || L.roster.noLevel; };
  const showLevels = round?.seating_method === "skill";
  // Mixed is worked out from who is sitting at each table now (after swaps, subs, late arrivals).
  const mixed = showLevels && round ? mixedTables(round.layout, levelRanks(t.members, t.levels)) : new Set<number>();
  // Reopening a built round shows the method it used. A new round uses the league's setting
  // (Rotation unless changed in League settings). Round 1 never offers Rotation.
  const saved = round?.seating_method;
  const fallback = defaultMethod(t, n);
  const asked = sp.method as Method | undefined; // sent back here to confirm "Build anyway"
  const method: Method = asked && methods.includes(asked) ? asked
    : saved && methods.includes(saved) ? saved : methods.includes(fallback) ? fallback : methods[0];
  // People with no level who'd be seated (players, then subs), seated last "By skill level".
  const noLevel = n === 1 ? noLevelSeated(t, n).map((p) => (p.sub ? `${name(p.id)} ${L.seating.subTag}` : name(p.id))) : [];
  const changed = sp.changed === "1" && round?.status !== "published";
  // Sub-pool members not at a table this round (Bench and "Change seats" both use this).
  const benchSubs = round ? t.subs.filter((m) => !seatedIds(round.layout).includes(m.id)).map((m) => ({
    id: m.id, name: fullName(m), note: t.att.get(m.id)?.status === "here" ? undefined : L.seating.edit.notHere,
  })) : [];

  return (
    <>
      <AutoRefresh seconds={15} />
      <div className="row" style={{ alignItems: "center" }}>
        <div style={{ flex: 1 }}>
          <h1>{L.seating.title}</h1>
          <SessionContext leagueSession={t.leagueSession} />
          <p className="muted" style={{ margin: "4px 0 0" }}>
            {here.players.length} {L.league.players} {L.checkin.here.toLowerCase()} · {here.subs.length} {L.checkin.subs.toLowerCase()} {L.checkin.here.toLowerCase()}
          </p>
        </div>
        <Link className="btn secondary" href={`/admin/sessions/${t.leagueSession.id}/scores`}>{L.corrections.title}</Link>
        <Link className="btn" href={`/admin/sessions/${t.leagueSession.id}/live`}>{L.live.nav} →</Link>
      </div>

      <nav className="row" aria-label="Rounds">
        {Array.from({ length: total }, (_, i) => i + 1).map((k) => (
          <Link key={k} href={`?round=${k}`} className={`btn small ${k === n ? "dark" : "secondary"}`}>
            {L.seating.round(k)}{t.rounds.some((r) => r.number === k) ? "" : " ·  —"}
          </Link>
        ))}
      </nav>

      {/* Rounds for this session only (League settings: rounds per session, with a per-session override). */}
      <form action={setSessionRoundsAction} className="row" style={{ alignItems: "end", gap: 8 }}>
        <input type="hidden" name="session" value={t.leagueSession.id} />
        <input type="hidden" name="round" value={n} />
        <label style={{ flex: "0 1 170px" }}>{RO.label}
          <input type="number" name="rounds" defaultValue={roundsFor(t.leagueSession)} min={Math.max(1, t.rounds.length)} max={6} required style={{ maxWidth: 120 }} />
        </label>
        <button className="btn small secondary">{RO.save}</button>
        {t.leagueSession.rounds_per_session != null && t.leagueSession.rounds_per_session !== t.leagueSession.season.rounds_per_session && (
          <button className="btn small secondary" name="reset" value="1" formNoValidate>{RO.reset(t.leagueSession.season.rounds_per_session)}</button>
        )}
        <span className="sub" style={{ flex: "1 1 220px", alignSelf: "center" }}>{RO.help(t.leagueSession.season.rounds_per_session)}</span>
      </form>

      {sp.error && <div className="error" role="alert">{sp.error}</div>}
      {round?.status === "draft" && <div className="notice" role="status">{L.seating.nextPublish}</div>}
      {sp.done && <div className="notice" role="status">
        {sp.done === "three" ? L.seating.threePlayer.done : sp.done === "rounds" ? L.seating.roundsOverride.saved(total) : L.seating.edit.done}
      </div>}
      {changed && round && (
        <form action={publishRoundAction} className="notice row" role="status" style={{ alignItems: "center" }}>
          <input type="hidden" name="session" value={t.leagueSession.id} />
          <input type="hidden" name="round_id" value={round.id} />
          <span style={{ flex: 1, fontWeight: 600 }}>{L.seating.changed}</span>
          <button className="btn">{L.seating.post}</button>
        </form>
      )}

      {canBuild && (
        <form action={buildRoundAction} className="card row" style={{ alignItems: "end" }}>
          <input type="hidden" name="session" value={t.leagueSession.id} />
          <input type="hidden" name="round" value={n} />
          {round && <input type="hidden" name="round_id" value={round.id} />}
          <MethodPicker key={`${n}-${method}`} methods={methods} initial={method} noLevel={noLevel} warnNow={sp.nolevel === "1"}
            buildLabel={round ? L.seating.regenerate : L.seating.build(n)} secondary={!!round} />
          {!round && <span className="sub" style={{ flex: "1 1 220px", alignSelf: "center" }}>{L.seating.buildHelp}</span>}
          {n === 1 && <span className="sub" style={{ flex: "1 1 220px", alignSelf: "center" }}>{L.seating.rotationLater}</span>}
          {round && (
            <span className="row" style={{ marginLeft: "auto", alignItems: "center", gap: 8 }}>
              {round.status === "published"
                ? <span className="pill">{L.seating.posted}</span>
                : <>
                    <span className="pill grey">{L.seating.notPosted}</span>
                    <button className="btn" formAction={publishRoundAction}>{L.seating.publish}</button>
                  </>}
            </span>
          )}
        </form>
      )}
      {!canBuild && <div className="notice">Build {L.seating.round(n - 1)} first.</div>}

      {round && warn && (warn.absent.length > 0 || warn.unseated.length > 0) && (
        <div className="error" role="alert">
          {warn.absent.length > 0 && <div>{L.seating.absent} {warn.absent.map(name).join(", ")}</div>}
          {warn.unseated.length > 0 && <div>{L.seating.unseated} {warn.unseated.map(name).join(", ")}</div>}
          <div style={{ fontWeight: 600 }}>{L.seating.regenHint}</div>
        </div>
      )}

      {round && warn && warn.threeTables.length > 0 && (
        <ThreePlayerConfirm leagueSessionId={t.leagueSession.id} round={round.number} tables={warn.threeTables} back="seating" />
      )}

      {round ? (
        <>
          <div className="row" style={{ gap: 8 }}>
            <span className="pill grey">{L.seating.methods[round.seating_method]}</span>
            {round.status === "draft" && <span className="pill grey">{L.seating.draft}</span>}
            {round.notes.map((note) => <span key={note} className="pill">{note}</span>)}
            {mixed.size > 0 && <span className="pill">{L.seating.mixedCount(mixed.size)}</span>}
            {t.leagueSession.three_player_ok && !t.leagueSession.season.allow_three_player && <span className="pill grey">{L.seating.threePlayer.approved}</span>}
            {warn && warn.unseatedSubs.length > 0 && <span className="pill grey">{L.seating.subsBench}: {warn.unseatedSubs.map(name).join(", ")}</span>}
          </div>
          <Bench
            leagueSessionId={t.leagueSession.id} roundId={round.id}
            tables={round.layout.map((tb) => ({
              table: tb.table, size: tb.size, mixed: mixed.has(tb.table),
              seats: WINDS.filter((w) => tb.seats[w]).map((w) => {
                const credit = round.credited[`${tb.table}${w}`];
                return { wind: w, key: `${tb.table}${w}`, name: name(tb.seats[w]!), sub: isSub(tb.seats[w]!), note: credit ? L.seating.forPlayer(name(credit)) : undefined,
                  level: showLevels ? levelOf(tb.seats[w]!) : undefined };
              }),
            }))}
            waiting={(warn?.unseated ?? []).map((id) => ({ id, name: name(id) }))}
            subs={benchSubs}
          />
          <SeatEditor
            leagueSessionId={t.leagueSession.id} roundId={round.id} layout={round.layout} name={name}
            subs={benchSubs}
            waiting={[...(warn?.unseated ?? []), ...(warn?.unseatedSubs ?? [])].map((id) => ({ id, name: name(id) }))}
          />
        </>
      ) : canBuild && <div className="notice">{n === 1 ? L.seating.empty : L.seating.emptyLater(n)}</div>}
    </>
  );
}
