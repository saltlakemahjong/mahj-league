import Link from "next/link";
import { CopyMessage } from "@/app/components/copy-button";
import { AutoRefresh } from "@/app/components/auto-refresh";
import { listMembers, type MemberWithRoles } from "@/lib/db";
import { upcomingSessions, type SessionFull } from "@/lib/db-league";
import { listAssignments, listAvailability, listRequests, subsReady, type SubAssignment } from "@/lib/db-subs";
import { fmtDate } from "@/lib/format";
import { L } from "@/lib/labels";
import { leagueUrl } from "@/lib/league-url";
import { requirePage } from "@/lib/auth";
import { rankSubs } from "@/lib/subs";
import { fullName } from "@/lib/current-session";
import {
  adminAvailabilityAction, approveRequestAction, bookSubAction, cancelBookingAction, declineRequestAction,
} from "../../sub-actions";

const S = L.subs;
const selectStyle = { minHeight: 44, borderRadius: 10, font: "600 15px var(--f-body)", width: "100%" } as const;
const POOL_SESSIONS = 6; // columns in the availability grid

export default async function SubsPage({ searchParams }: {
  searchParams: Promise<{ error?: string; booked?: string; declined?: string; removed?: string; session?: string; /** older links */ night?: string }>;
}) {
  const { org } = await requirePage("subRequests");
  const sp = await searchParams;
  if (!(await subsReady(org.id))) {
    return (<><h1>{S.title}</h1><div className="error" role="alert">{S.needMigration}</div></>);
  }
  const leagueSessions = await upcomingSessions(org.id);
  const ids = leagueSessions.map((n) => n.id);
  const [members, allPending, allBookings, avail, url] = await Promise.all([
    listMembers(org.id), listRequests(org.id, { leagueSessionIds: ids, status: ["pending"] }),
    listAssignments(org.id, ids), listAvailability(org.id, ids), leagueUrl(org.slug),
  ]);
  // "Sub requests" in the This session menu: only this session's requests and bookings, no pool grid.
  const currentLeagueSession = leagueSessions.find((n) => n.id === (sp.session ?? sp.night)) ?? null;
  const pending = currentLeagueSession ? allPending.filter((r) => r.session_id === currentLeagueSession.id) : allPending;
  const bookings = currentLeagueSession ? allBookings.filter((b) => b.session_id === currentLeagueSession.id) : allBookings;
  const leagueSessionField = currentLeagueSession ? <input type="hidden" name="leagueSession" value={currentLeagueSession.id} /> : null;
  const byId = new Map(members.map((m) => [m.id, m]));
  const name = (id: string | null) => fullName(id ? byId.get(id) : undefined);
  const leagueSession = new Map(leagueSessions.map((n) => [n.id, n]));
  const leagueSessionLabel = (n: SessionFull) => S.leagueSession(n.league.name, n.number, fmtDate(n.date));
  const pool = members.filter((m) => m.is_active && m.roles.includes("sub"));
  const players = members.filter((m) => m.is_active && m.roles.includes("player"));
  const bookedOn = (leagueSessionId: string) => new Set(allBookings.filter((b) => b.session_id === leagueSessionId).map((b) => b.sub));
  const choices = (leagueSessionId: string, exclude: string) =>
    rankSubs(pool.filter((m) => m.id !== exclude).map((m) => ({ id: m.id, name: fullName(m) })),
      avail.get(leagueSessionId) ?? new Map(), bookedOn(leagueSessionId));
  const availNote = (a: "yes" | "no" | "none") => (a === "yes" ? S.available : a === "no" ? S.unavailable : S.noAnswer);

  return (
    <>
      <AutoRefresh seconds={20} />
      <div className="row" style={{ alignItems: "end" }}>
        <div style={{ flex: 1 }}>
          <h1>{currentLeagueSession ? L.admin.thisSession.subRequests : S.title}</h1>
          <p className="muted" style={{ margin: "4px 0 0", maxWidth: 760 }}>{currentLeagueSession ? S.thisSessionHelp(leagueSessionLabel(currentLeagueSession)) : S.help}</p>
        </div>
        {currentLeagueSession && <Link className="btn secondary" href="/admin/subs#pool">{S.wholePool}</Link>}
      </div>
      {sp.error && <div className="error" role="alert">{S.errors[sp.error] ?? S.errors.pick}</div>}
      {sp.declined && <div className="notice" role="status">{S.declinedDone}</div>}
      {sp.removed && <div className="notice" role="status">{S.removedDone}</div>}

      <div className="split">
        <div className="stack">
          {/* ---- Requests waiting ---- */}
          <h2>{S.pending} ({pending.length})</h2>
          {pending.length === 0 && <p className="muted" style={{ margin: 0 }}>{S.noPending}</p>}
          {pending.map((r) => {
            const n = leagueSession.get(r.session_id)!;
            const pick = r.requested_sub_id;
            const pickAvail = pick ? choices(r.session_id, r.member_id).find((c) => c.id === pick) : null;
            return (
              <div key={r.id} id={`req-${r.id}`} className="card stack">
                <div className="row" style={{ alignItems: "baseline" }}>
                  <h3 style={{ flex: 1, margin: 0 }}>{name(r.member_id)}</h3>
                  <span className="sub">{S.sent(new Date(r.created_at).toLocaleString(undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }))}</span>
                </div>
                <div className="sub">{leagueSessionLabel(n)} · {S.fromRound(r.from_round)}</div>
                {r.note && <div><strong>{S.note}:</strong> {r.note}</div>}
                {pick ? (
                  <div className="row" style={{ alignItems: "center" }}>
                    <div style={{ flex: 1 }}>
                      <div className="sub">{S.theirPick}</div>
                      <div className="name">{name(pick)} {byId.get(pick)?.phone && <span className="sub">· {byId.get(pick)?.phone}</span>}</div>
                      {pickAvail && <span className={`pill ${pickAvail.availability === "yes" ? "" : pickAvail.availability === "no" ? "warn" : "grey"}`}>
                        {pickAvail.booked ? S.alreadyBooked : availNote(pickAvail.availability)}</span>}
                    </div>
                    <form action={approveRequestAction}>
                      {leagueSessionField}
                      <input type="hidden" name="request" value={r.id} />
                      <button className="btn">{S.approve(byId.get(pick)?.first_name ?? "")}</button>
                    </form>
                  </div>
                ) : <p className="muted" style={{ margin: 0 }}>{S.noPick}</p>}
                <form action={approveRequestAction} className="row" style={{ alignItems: "end" }}>
                  {leagueSessionField}
                  <input type="hidden" name="request" value={r.id} />
                  <label style={{ flex: 1 }}>{pick ? S.assignInstead : S.pickSub}
                    <SubSelect subs={choices(r.session_id, r.member_id)} note={availNote} />
                  </label>
                  <button className="btn secondary">{S.assign}</button>
                </form>
                <form action={declineRequestAction}>
                  {leagueSessionField}
                  <input type="hidden" name="request" value={r.id} />
                  <button className="btn link">{S.decline}</button>
                </form>
              </div>
            );
          })}

          {/* ---- Booked subs, with the drafted messages ---- */}
          <h2 style={{ marginTop: 12 }}>{S.approved} ({bookings.length})</h2>
          <p className="muted" style={{ margin: 0, fontSize: 14 }}>{S.copyHelp}</p>
          {bookings.length === 0 && <p className="muted" style={{ margin: 0 }}>{S.noApproved}</p>}
          {bookings.map((b) => (
            <Booking key={b.id} b={b} n={leagueSession.get(b.session_id)!} byId={byId} url={url} club={org.name}
              open={sp.booked === `${b.player}:${b.session_id}`} leagueSessionLabel={leagueSessionLabel} leagueSessionId={currentLeagueSession?.id} />
          ))}
        </div>

        <div className="stack">
          {/* ---- Admin books a sub directly ---- */}
          <form action={bookSubAction} className="card stack">
            {leagueSessionField}
            <h2>{S.bookTitle}</h2>
            <p className="muted" style={{ margin: 0, fontSize: 14 }}>{S.bookHelp}</p>
            <label>{S.player}
              <select name="player" required style={selectStyle} defaultValue="">
                <option value="" disabled>{L.checkin.pick}</option>
                {players.map((m) => <option key={m.id} value={m.id}>{fullName(m)}</option>)}
              </select>
            </label>
            <label>{S.whichLeagueSession}
              <select name="session" required style={selectStyle} defaultValue={currentLeagueSession?.id ?? ""}>
                <option value="" disabled>{S.whichLeagueSession}…</option>
                {leagueSessions.map((n) => <option key={n.id} value={n.id}>{leagueSessionLabel(n)}</option>)}
              </select>
            </label>
            <label>{S.fromRoundLabel}
              <select name="from_round" style={selectStyle} defaultValue="1">
                <option value="1">{S.wholeLeagueSession}</option>
                {[2, 3, 4, 5, 6].map((r) => <option key={r} value={r}>{S.fromRoundN(r)}</option>)}
              </select>
            </label>
            <label>{S.pickSub}
              <select name="sub" required style={selectStyle} defaultValue="">
                <option value="" disabled>{S.pickSub}…</option>
                {pool.map((m) => <option key={m.id} value={m.id}>{fullName(m)}</option>)}
              </select>
            </label>
            <div><button className="btn">{S.book}</button></div>
          </form>
        </div>
      </div>

      {/* ---- Sub pool and who can play which session (full Subs page only) ---- */}
      {!currentLeagueSession && <div id="pool" className="stack">
        <h2>{S.pool} ({pool.length})</h2>
        <p className="muted" style={{ margin: 0, fontSize: 14 }}>{S.poolHelp}</p>
        {pool.length === 0 ? <p className="muted" style={{ margin: 0 }}>{S.noPool}</p> : (
          <div style={{ overflowX: "auto" }}>
            <table className="list">
              <thead>
                <tr>
                  <th>{L.roles.sub}</th>
                  {leagueSessions.slice(0, POOL_SESSIONS).map((n) => <th key={n.id}>{n.league.name}<br />{L.league.sessionName(n.number)} · {fmtDate(n.date)}</th>)}
                </tr>
              </thead>
              <tbody>
                {pool.map((m) => <PoolRow key={m.id} m={m} leagueSessions={leagueSessions.slice(0, POOL_SESSIONS)} avail={avail} bookings={bookings} name={name} />)}
              </tbody>
            </table>
          </div>
        )}
      </div>}
    </>
  );
}

function SubSelect({ subs, note }: { subs: ReturnType<typeof rankSubs<{ id: string; name: string }>>; note: (a: "yes" | "no" | "none") => string }) {
  return (
    <select name="sub" required style={selectStyle} defaultValue="">
      <option value="" disabled>{S.pickSub}…</option>
      {subs.map((s) => (
        <option key={s.id} value={s.id} disabled={s.booked}>{s.name} ({s.booked ? S.alreadyBooked : note(s.availability)})</option>
      ))}
    </select>
  );
}

function Booking({ b, n, byId, url, club, open, leagueSessionLabel: leagueSessionLabel, leagueSessionId: leagueSessionId }: {
  b: SubAssignment; n: SessionFull; byId: Map<string, MemberWithRoles>; url: string; club: string; open: boolean;
  leagueSessionLabel: (n: SessionFull) => string; leagueSessionId?: string;
}) {
  const player = byId.get(b.player), sub = byId.get(b.sub);
  const event = `${n.league.name}, ${L.league.sessionName(n.number)}`;
  const date = fmtDate(n.date);
  return (
    <div className="card stack" style={open ? { outline: "3px solid var(--c-primary)" } : undefined}>
      {open && <div className="notice" role="status">✓ {S.approvedDone(fullName(sub), fullName(player))}</div>}
      <div className="row" style={{ alignItems: "center" }}>
        <div style={{ flex: 1 }}>
          <div className="name">{fullName(sub)} → {S.subFor(fullName(player))}</div>
          <div className="sub">{[leagueSessionLabel(n), S.fromRound(b.from_round), sub?.phone].filter(Boolean).join(" · ")}</div>
        </div>
        <form action={cancelBookingAction}>
          {leagueSessionId && <input type="hidden" name="leagueSession" value={leagueSessionId} />}
          <input type="hidden" name="id" value={b.id} />
          <button className="btn link">{S.removeBooking}</button>
        </form>
      </div>
      <details open={open}>
        <summary style={{ cursor: "pointer", fontWeight: 700 }}>{S.copy}: {S.messageToSub(sub?.first_name ?? "")} / {S.messageToPlayer(player?.first_name ?? "")}</summary>
        <div className="stack" style={{ marginTop: 10 }}>
          <CopyMessage label={S.messageToSub(sub?.first_name ?? "")} text={S.draftSub({
            sub: sub?.first_name ?? "", player: fullName(player), event, date, from: b.from_round, url, club,
          })} />
          <CopyMessage label={S.messageToPlayer(player?.first_name ?? "")} text={S.draftPlayer({
            sub: fullName(sub), player: player?.first_name ?? "", event, date, from: b.from_round, club,
          })} />
        </div>
      </details>
    </div>
  );
}

function PoolRow({ m, leagueSessions: leagueSessions, avail, bookings, name }: {
  m: MemberWithRoles; leagueSessions: SessionFull[]; avail: Map<string, Map<string, boolean>>; bookings: SubAssignment[];
  name: (id: string | null) => string;
}) {
  return (
    <tr>
      <td><div className="name">{fullName(m)}</div><div className="sub">{m.phone ?? ""}</div></td>
      {leagueSessions.map((n) => {
        const booked = bookings.find((b) => b.session_id === n.id && b.sub === m.id);
        const a = avail.get(n.id)?.get(m.id);
        return (
          <td key={n.id}>
            {booked ? <span className="pill">{S.subFor(name(booked.player))}</span> : (
              <form action={adminAvailabilityAction} style={{ display: "inline-flex", gap: 4, alignItems: "center" }}>
                <input type="hidden" name="session" value={n.id} />
                <input type="hidden" name="member" value={m.id} />
                <span className={`pill ${a === true ? "" : a === false ? "warn" : "grey"}`}>
                  {a === true ? S.availability.yes : a === false ? S.availability.no : S.availability.none}
                </span>
                <button className="btn link" name="available" value={a === true ? "no" : "yes"} style={{ fontSize: 13 }}>
                  {a === true ? S.setNo : S.setYes}
                </button>
              </form>
            )}
          </td>
        );
      })}
    </tr>
  );
}
