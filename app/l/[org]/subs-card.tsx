import type { MemberWithRoles, Organization } from "@/lib/db";
import { listRounds, seasonsForMember, upcomingSessions, type SessionFull } from "@/lib/db-league";
import { listAssignments, listAvailability, listRequests, subsReady } from "@/lib/db-subs";
import { fmtDate } from "@/lib/format";
import { L } from "@/lib/labels";
import { roundsLeft } from "@/lib/subs";
import { fullName } from "@/lib/current-session";
import { cancelSubRequestAction, myAvailabilityAction, requestSubAction } from "./sub-actions";

const S = L.subs;
const P = L.subs.phone;
const selectStyle = { minHeight: 52, borderRadius: 12, font: "600 17px var(--f-body)", width: "100%" } as const;
const label = (n: SessionFull) => S.leagueSession(n.league.name, n.number, fmtDate(n.date));

/** Phone: players ask for a sub; subs mark the sessions they can play. */
export async function SubsCard({ org, me, members, flash }: {
  org: Organization; me: MemberWithRoles; members: MemberWithRoles[];
  flash: { sent?: boolean; cancelled?: boolean; error?: string };
}) {
  if (!(await subsReady(org.id))) return null;
  const isSub = me.roles.includes("sub");
  const isPlayer = me.roles.includes("player");
  const all = await upcomingSessions(org.id);
  const mySeasons = new Set(await seasonsForMember(org.id, me.id));
  const mine = all.filter((n) => mySeasons.has(n.season_id));
  const ids = all.map((n) => n.id);
  const [requests, bookings, avail] = await Promise.all([
    listRequests(org.id, { leagueSessionIds: ids, memberId: me.id }), listAssignments(org.id, ids), listAvailability(org.id, ids),
  ]);
  const byId = new Map(members.map((m) => [m.id, m]));
  const leagueSession = new Map(all.map((n) => [n.id, n]));
  const pool = members.filter((m) => m.is_active && m.roles.includes("sub") && m.id !== me.id);

  // ---- Player: my requests and bookings ----
  const myBookings = bookings.filter((b) => b.player === me.id);
  const shown = requests.filter((r) => r.status === "pending" || (r.status === "declined" && !myBookings.some((b) => b.session_id === r.session_id)));
  const busy = new Set([...myBookings.map((b) => b.session_id), ...requests.filter((r) => r.status === "pending").map((r) => r.session_id)]);
  const options = (await Promise.all(mine.filter((n) => !busy.has(n.id)).map(async (n) => {
    const built = n.status === "scheduled" ? 0 : (await listRounds(org.id, n.id)).length;
    const left = roundsLeft(n.season.rounds_per_session, built);
    if (!left.length) return [];
    if (built === 0) return [{ value: `${n.id}:1`, text: label(n) }];
    return left.map((r) => ({ value: `${n.id}:${r}`, text: `${P.thisSessionRest(r)} · ${n.league.name}` }));
  }))).flat();

  // ---- Sub: sessions I'm booked for ----
  const subbing = bookings.filter((b) => b.sub === me.id);

  return (
    <>
      {isPlayer && mine.length > 0 && (
        <div id="sub" className="card stack">
          <h2>{P.title}</h2>
          {flash.sent && <div className="notice" role="status">✓ {P.sent}</div>}
          {flash.cancelled && <div className="notice" role="status">{P.cancelled}</div>}
          {flash.error && <div className="error" role="alert">{P.errors[flash.error] ?? P.errors.leagueSession}</div>}

          {myBookings.map((b) => (
            <div key={b.id} className="notice" style={{ margin: 0 }}>
              <div className="sub">{label(leagueSession.get(b.session_id)!)} · {S.fromRound(b.from_round)}</div>
              <div><strong>✓ {P.approved}.</strong> {P.yourSub}: <strong>{fullName(byId.get(b.sub))}</strong> {byId.get(b.sub)?.phone ?? ""}</div>
            </div>
          ))}
          {shown.map((r) => (
            <div key={r.id} className="stack" style={{ gap: 6, border: "1px solid var(--c-line)", borderRadius: 12, padding: 12 }}>
              <div className="sub">{label(leagueSession.get(r.session_id)!)} · {S.fromRound(r.from_round)}</div>
              {r.status === "pending" ? <>
                <span className="pill grey" style={{ alignSelf: "flex-start" }}>{P.waiting}</span>
                {r.requested_sub_id && <div>{P.yourPick}: <strong>{fullName(byId.get(r.requested_sub_id))}</strong> {byId.get(r.requested_sub_id)?.phone ?? ""}</div>}
                <form action={cancelSubRequestAction}>
                  <input type="hidden" name="org" value={org.slug} />
                  <input type="hidden" name="request" value={r.id} />
                  <button className="btn link">{P.cancel}</button>
                </form>
              </> : <div className="error" style={{ margin: 0 }}>{P.declined}</div>}
            </div>
          ))}

          {options.length === 0 ? <p className="muted" style={{ margin: 0 }}>{P.none}</p> : (
            <form action={requestSubAction} className="stack">
              <input type="hidden" name="org" value={org.slug} />
              <p className="muted" style={{ margin: 0 }}>{P.help}</p>
              <label>{P.leagueSession}
                <select name="leagueSession" required style={selectStyle} defaultValue="">
                  <option value="" disabled>{P.leagueSession}</option>
                  {options.map((o) => <option key={o.value} value={o.value}>{o.text}</option>)}
                </select>
              </label>
              <label>{P.pick}
                <select name="sub" style={selectStyle} defaultValue="">
                  <option value="">{P.anyone}</option>
                  {pool.map((m) => <option key={m.id} value={m.id}>{fullName(m)}</option>)}
                </select>
              </label>
              <span className="sub">{P.pickHelp}</span>
              <label>{P.note}<input name="note" maxLength={300} /></label>
              <button className="btn big">{P.send}</button>
            </form>
          )}
        </div>
      )}

      {isSub && (
        <div id="avail" className="card stack">
          <h2>{P.availTitle}</h2>
          <p className="muted" style={{ margin: 0 }}>{P.availHelp}</p>
          {all.length === 0 && <p className="muted" style={{ margin: 0 }}>{P.noLeagueSessions}</p>}
          {all.filter((n) => !mySeasons.has(n.season_id)).map((n) => {
            const booked = subbing.find((b) => b.session_id === n.id);
            const a = avail.get(n.id)?.get(me.id);
            return (
              <div key={n.id} className="stack" style={{ gap: 6, borderTop: "1px solid var(--c-line)", paddingTop: 10 }}>
                <div className="name">{label(n)}</div>
                {booked ? <div className="notice" style={{ margin: 0 }}>✓ {P.youAreSub(fullName(byId.get(booked.player)))}{booked.from_round > 1 ? ` · ${S.fromRound(booked.from_round)}` : ""}</div> : (
                  <form action={myAvailabilityAction} className="choices">
                    <input type="hidden" name="org" value={org.slug} />
                    <input type="hidden" name="session" value={n.id} />
                    <button className={`choice ${a === true ? "on" : ""}`} name="available" value="yes" aria-pressed={a === true}>{S.setYes}</button>
                    <button className={`choice ${a === false ? "on" : ""}`} name="available" value="no" aria-pressed={a === false}>{S.setNo}</button>
                  </form>
                )}
              </div>
            );
          })}
        </div>
      )}
    </>
  );
}
