import Link from "next/link";
import { listGames, rulesFor, type GameRow } from "@/lib/db-games";
import type { Round, SessionFull } from "@/lib/db-league";
import { listRequests, type SubRequest } from "@/lib/db-subs";
import { gameCounter, TILE_STATES, tileState, type ScoringRules, type TileState } from "@/lib/games";
import { L } from "@/lib/labels";

const V = L.live;
/** Fixed chip color for each table state (same legend as the prototype). */
const PILL: Record<TileState, string> = { done: "ok", playing: "info", waiting: "wait", with_you: "warn", not_started: "grey" };

/** Round control: table status grid and the "Needs you" list. */
export async function RoundStatus({ orgId, leagueSession: leagueSession, round, rounds, names, called, started }: {
  orgId: string; leagueSession: SessionFull; round: Round; rounds: Round[]; names: Map<string, string>; called: boolean; started: boolean;
}) {
  let games: GameRow[] = [];
  try {
    games = await listGames(orgId, rounds.map((r) => r.id));
  } catch {
    return null; // scores aren't set up in the database yet
  }
  const requests = await listRequests(orgId, { leagueSessionIds: [leagueSession.id], status: ["pending"] });
  return <RoundStatusView leagueSessionId={leagueSession.id} games={games} requests={requests} rules={rulesFor(leagueSession.season)}
    round={round} names={names} called={called} started={started} />;
}

/** The view, no database (also used by /demo/round-control). */
export function RoundStatusView({ leagueSessionId: leagueSessionId, games, requests, rules, round, names, called, started = true }: {
  leagueSessionId: string; games: GameRow[]; requests: Pick<SubRequest, "id" | "member_id" | "from_round" | "requested_sub_id">[];
  rules: ScoringRules; round: Pick<Round, "id" | "number" | "layout">; names: Map<string, string>; called: boolean;
  /** false until the round timer is started: empty tables show "Not started". */
  started?: boolean;
}) {
  const name = (id: string | null) => (id ? names.get(id) ?? "?" : "?");
  const scores = `/admin/sessions/${leagueSessionId}/scores`;
  const thisRound = games.filter((g) => g.round_id === round.id);

  // ---- Needs you: disputes first, then games waiting on a confirm, then sub requests ----
  const disputes = games.filter((g) => g.status === "disputed");
  const waiting = games.filter((g) => g.status === "submitted");
  const waitingOn = (g: GameRow) => g.seats
    .filter((s) => s.played_by !== g.submitted_by && !g.confirmations.some((c) => c.member === s.played_by))
    .map((s) => name(s.played_by)).join(", ");

  return (
    <div className="grid2">
      <section className="stack" style={{ gap: 10 }}>
        <div className="row" style={{ justifyContent: "space-between", alignItems: "center", gap: 8 }}>
          <h2 style={{ margin: 0 }}>{V.tablesTitle(round.number)}</h2>
          <div className="status-legend" aria-label={V.legend}>
            {TILE_STATES.map((s) => <span key={s} className={`pill ${PILL[s]}`}>{V.tileState[s]}</span>)}
          </div>
        </div>
        <div className="table-grid">
          {round.layout.map((t) => {
            const at = thisRound.filter((g) => g.table === t.table);
            const { current, total } = gameCounter(at, t.table, rules);
            const done = current ? current - 1 : total;
            const state = tileState(at, !current, called, started);
            const problem = at.find((g) => g.status === "disputed") ?? at.find((g) => g.status === "review") ?? at.find((g) => g.status === "submitted");
            return (
              <Link key={t.table} href={problem ? `${scores}?game=${problem.id}` : scores} className={`table-tile ${state}`}>
                <span className="t-top">
                  <span className="t-num">{L.seating.table(t.table)}</span>
                  <span className="sub">{V.gamesDone(done, total)}</span>
                </span>
                <span className="bar" aria-hidden><i style={{ width: `${total ? (done / total) * 100 : 0}%` }} /></span>
                <span className={`pill ${PILL[state]}`}>
                  {state === "done" ? "✓ " : ""}{V.tileState[state]}
                </span>
              </Link>
            );
          })}
        </div>
      </section>

      <section className="stack" style={{ gap: 10 }}>
        <h2>{V.needsYou} {disputes.length + waiting.length + requests.length > 0 && <span className="pill warn">{disputes.length + waiting.length + requests.length}</span>}</h2>
        {disputes.length + waiting.length + requests.length === 0 ? <p className="muted" style={{ margin: 0 }}>{V.allClear}</p> : (
          <div className="needs-list">
            {disputes.map((g) => (
              <Link key={g.id} href={`${scores}?game=${g.id}`} className="needs-item dispute">
                <div style={{ flex: 1 }}>
                  <div className="name">{V.dispute(g.round_number, g.table, g.game_number)}</div>
                  {g.flag_note && <div className="sub">{V.flagSaid(name(g.flagged_by), g.flag_note)}</div>}
                </div>
                <span className="sub">{V.open}</span>
              </Link>
            ))}
            {waiting.map((g) => (
              <Link key={g.id} href={`${scores}?game=${g.id}`} className="needs-item waiting">
                <div style={{ flex: 1 }}>
                  <div className="name">{V.waitingConfirm(g.round_number, g.table, g.game_number)}</div>
                  <div className="sub">{V.waitingOn(waitingOn(g))}</div>
                </div>
                <span className="sub">{V.open}</span>
              </Link>
            ))}
            {requests.map((r) => (
              <Link key={r.id} href={`/admin/subs#req-${r.id}`} className="needs-item sub">
                <div style={{ flex: 1 }}>
                  <div className="name">{V.subRequest(name(r.member_id))}</div>
                  <div className="sub">{V.subFrom(r.from_round, r.requested_sub_id ? name(r.requested_sub_id) : null)}</div>
                </div>
                <span className="sub">{V.open}</span>
              </Link>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
