import Link from "next/link";
import { notFound } from "next/navigation";
import QRCode from "qrcode";
import { AutoRefresh } from "@/app/components/auto-refresh";
import type { MemberWithRoles } from "@/lib/db";
import type { Attendance } from "@/lib/db-league";
import { fmtDate } from "@/lib/format";
import { L } from "@/lib/labels";
import { leagueUrl } from "@/lib/league-url";
import { getAdmin } from "@/lib/session";
import { defaultMethod, fullName, loadTonight } from "@/lib/tonight";
import { adminAttendance, adminUndo, buildRoundAction, checkInFromRoster, openCheckInAction, walkInAction } from "../../../../league-actions";

const STATUS_LABEL = { here: L.checkin.here, late: L.checkin.late, no_show: L.checkin.noShow, out: L.checkin.out } as const;

export default async function CheckInPage({ params, searchParams }: {
  params: Promise<{ id: string }>; searchParams: Promise<{ walkin?: string; error?: string }>;
}) {
  const { org } = (await getAdmin())!;
  const t = await loadTonight(org.id, (await params).id);
  if (!t) notFound();
  const sp = await searchParams;
  const url = await leagueUrl(org.slug);
  const svg = await QRCode.toString(url, { type: "svg", margin: 1, errorCorrectionLevel: "M" });
  const everyone = [...t.players, ...t.subs];
  const count = (s: Attendance["status"]) => everyone.filter((m) => t.att.get(m.id)?.status === s).length;
  const notYet = everyone.filter((m) => !t.att.get(m.id)).length;
  const others = t.members.filter((m) => m.is_active && !t.registered.has(m.id) && !m.roles.includes("sub") && m.roles.includes("player"));

  return (
    <>
      <AutoRefresh seconds={8} />
      <div className="row" style={{ alignItems: "center" }}>
        <div style={{ flex: 1 }}>
          <Link href={`/admin/seasons/${t.session.season_id}`} className="sub">← {t.session.league.name} · {t.session.season.name}</Link>
          <h1>{L.checkin.title} · {L.league.sessionName(t.session.number)}</h1>
          <p className="muted" style={{ margin: "4px 0 0" }}>{fmtDate(t.session.date)}</p>
          {t.session.status === "scheduled" && (
            <form action={openCheckInAction} className="row" style={{ alignItems: "center", marginTop: 8 }}>
              <input type="hidden" name="session" value={t.session.id} />
              <span className="notice" style={{ margin: 0 }}>{L.checkin.plannedHelp}</span>
              <button className="btn">{L.league.openCheckIn}</button>
            </form>
          )}
        </div>
        {t.rounds.length === 0 ? (
          <form action={buildRoundAction} className="stack" style={{ gap: 4, alignItems: "end" }}>
            <input type="hidden" name="session" value={t.session.id} />
            <input type="hidden" name="round" value="1" />
            <input type="hidden" name="method" value={defaultMethod(t, 1)} />
            <button className="btn">{L.checkin.startRound}</button>
            <span className="sub">{L.checkin.startRoundHelp}</span>
          </form>
        ) : <Link className="btn" href={`/admin/sessions/${t.session.id}/seating`}>{L.checkin.seatingLink}</Link>}
      </div>

      <div className="row" style={{ gap: 10 }}>
        <span className="pill" style={{ fontSize: 16 }}>{L.checkin.here}: {count("here")}</span>
        <span className="pill grey" style={{ fontSize: 16 }}>{L.checkin.late}: {count("late")}</span>
        <span className="pill grey" style={{ fontSize: 16 }}>{L.checkin.notYet}: {notYet}</span>
        <span className="pill warn" style={{ fontSize: 16 }}>{L.checkin.noShow} / {L.checkin.out}: {count("no_show") + count("out")}</span>
      </div>
      {sp.walkin && <div className="notice" role="status">{sp.walkin} is checked in.</div>}
      {sp.error === "name" && <div className="error" role="alert">First name is required.</div>}

      <div className="split">
        <div className="stack">
          <People title={L.checkin.players} people={t.players} t={t} />
          {t.subs.length > 0 && <People title={L.checkin.subs} people={t.subs} t={t} />}
        </div>

        <div className="stack">
          <div className="card stack" style={{ alignItems: "center", textAlign: "center" }}>
            <div className="qr-box" style={{ padding: 10 }} dangerouslySetInnerHTML={{ __html: svg }} role="img" aria-label={`QR code for ${url}`} />
            <p className="muted" style={{ margin: 0, fontSize: 14 }}>{L.checkin.qrHelp}</p>
            <Link className="btn secondary small" href={`/admin/tv/${t.session.id}?view=checkin`} target="_blank">{L.checkin.tv}</Link>
          </div>

          <form action={walkInAction} className="card stack">
            <input type="hidden" name="session" value={t.session.id} />
            <h2>{L.checkin.walkInTitle}</h2>
            <p className="muted" style={{ margin: 0, fontSize: 14 }}>{L.checkin.walkInHelp}</p>
            <label>{L.roster.firstName}<input name="first_name" required /></label>
            <label>{L.roster.lastName}<input name="last_name" /></label>
            <label>{L.roster.phone}<input type="tel" name="phone" /></label>
            <div className="row">
              <label style={{ flexDirection: "row", alignItems: "center", flex: "0 0 auto" }}><input type="radio" name="role" value="player" defaultChecked /> {L.roles.player}</label>
              <label style={{ flexDirection: "row", alignItems: "center", flex: "0 0 auto" }}><input type="radio" name="role" value="sub" /> {L.roles.sub}</label>
            </div>
            <button className="btn">{L.checkin.walkInAdd}</button>
          </form>

          {others.length > 0 && (
            <form action={checkInFromRoster} className="card stack">
              <input type="hidden" name="session" value={t.session.id} />
              <input type="hidden" name="as" value="player" />
              <label>{L.checkin.fromRoster}
                <select name="member" required style={{ minHeight: 48, borderRadius: 10, font: "600 16px var(--f-body)" }}>
                  <option value="">{L.checkin.pick}</option>
                  {others.map((m) => <option key={m.id} value={m.id}>{fullName(m)}</option>)}
                </select>
              </label>
              <button className="btn secondary">{L.checkin.checkIn}</button>
            </form>
          )}
        </div>
      </div>
    </>
  );
}

function People({ title, people, t }: { title: string; people: MemberWithRoles[]; t: NonNullable<Awaited<ReturnType<typeof loadTonight>>> }) {
  const sorted = [...people].sort((a, b) => fullName(a).localeCompare(fullName(b)));
  return (
    <table className="list">
      <thead><tr><th colSpan={3}>{title} ({people.length})</th></tr></thead>
      <tbody>
        {sorted.map((m) => {
          const a = t.att.get(m.id);
          return (
            <tr key={m.id}>
              <td>
                <div className="name">{fullName(m)}</div>
                <div className="sub">
                  {a?.is_walk_in && <span className="pill" style={{ marginRight: 6 }}>{L.checkin.walkInPill}</span>}
                  {a?.updated_via === "phone" && L.checkin.phonePill}
                  {t.bookings.filter((b) => b.sub === m.id).map((b) => <span key={b.id} className="pill" style={{ marginLeft: 6 }}>{L.subs.subFor(fullName(t.byId.get(b.player)))}</span>)}
                  {t.bookings.filter((b) => b.player === m.id).map((b) => <span key={b.id} className="pill grey" style={{ marginLeft: 6 }}>{L.subs.subComing(fullName(t.byId.get(b.sub)))}{b.from_round > 1 ? ` · ${L.subs.fromRoundN(b.from_round)}` : ""}</span>)}
                </div>
              </td>
              <td>
                {a ? <span className={`pill ${a.status === "here" ? "" : a.status === "late" ? "grey" : "warn"}`}>{STATUS_LABEL[a.status]}</span>
                  : <span className="pill grey">{L.checkin.notYet}</span>}
              </td>
              <td style={{ textAlign: "right", whiteSpace: "nowrap" }}>
                <form action={adminAttendance} style={{ display: "inline-flex", gap: 6 }}>
                  <input type="hidden" name="session" value={t.session.id} />
                  <input type="hidden" name="member" value={m.id} />
                  {a?.status !== "here" && <button className="btn small" name="status" value="here">{L.checkin.checkIn}</button>}
                  {!a && <button className="btn secondary small" name="status" value="no_show">{L.checkin.noShow}</button>}
                  {a?.status === "here" && <button className="btn secondary small" name="status" value="out">{L.checkin.out}</button>}
                  {a && <button className="btn link" formAction={adminUndo}>{L.checkin.undo}</button>}
                </form>
              </td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}
