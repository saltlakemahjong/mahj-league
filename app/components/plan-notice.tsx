// Plan notices for the club's Admins and players: what the plan includes,
// the "ending soon" banner, and the locked screen. Wording lives in lib/labels.ts.
import { fmtLongDate } from "@/lib/format";
import { L } from "@/lib/labels";
import type { Access } from "@/lib/plan";
import Link from "next/link";
import { HideForToday } from "./hide-for-today";

/** Cookie set by "Hide for today" on the Season Pass bar. */
export const PLAN_BAR_COOKIE = "plan_bar_hidden";

const P = L.plan;
const support = () => process.env.PLATFORM_SUPPORT_EMAIL || null;
const Contact = () => {
  const email = support();
  return <p style={{ margin: 0 }}>{email ? <>{P.contact} <a href={`mailto:${email}`}>{email}</a>.</> : P.contactNoEmail}</p>;
};

/** Club settings: the plan, what it includes, and its dates. */
export function PlanSummary({ access }: { access: Access }) {
  const state = access.state === "locked" ? P.locked : access.state === "ending_soon" ? P.endingSoon : P.open;
  return (
    <div className="stack">
      <div className="row" style={{ alignItems: "baseline", gap: 12 }}>
        <span style={{ font: "700 22px/1.1 var(--f-heading)" }}>{P.names[access.plan]}</span>
        <span className="pill">{state}</span>
      </div>
      <ul style={{ margin: 0, paddingLeft: 20 }}>{P.includes[access.plan].map((i) => <li key={i}>{i}</li>)}</ul>
      <table className="list" style={{ maxWidth: 420 }}>
        <tbody>
          <tr><td className="sub">{P.accessEnds}</td><td className="name">{access.endsOn ? fmtLongDate(access.endsOn) : P.noEnd}</td></tr>
          {access.keepUntil && <tr><td className="sub">{P.keptUntil}</td><td className="name">{fmtLongDate(access.keepUntil)}</td></tr>}
        </tbody>
      </table>
      {access.endsOn && access.keepUntil && (
        <p className="muted" style={{ margin: 0, fontSize: 14 }}>{P.whatHappens(fmtLongDate(access.endsOn), fmtLongDate(access.keepUntil))}</p>
      )}
      {access.plan === "season_pass" && <Contact />}
    </div>
  );
}

/** Slim one-line bar on Admin pages from 60 days before a Season Pass ends (red from 30 days).
 *  "Hide for today" sets a cookie that runs out at midnight; the layout skips the bar while it's set. */
export function EndingBanner({ access, hidden }: { access: Access; hidden?: boolean }) {
  if (hidden || !access.warning || !access.endsOn || !access.keepUntil) return null;
  const urgent = access.warning === 30;
  return (
    <div className={`plan-bar no-print${urgent ? " urgent" : ""}`} role={urgent ? "alert" : "status"}>
      <span className="plan-bar-text">{P.bar(access.daysLeft ?? 0, fmtLongDate(access.endsOn), fmtLongDate(access.keepUntil))}</span>
      <Link href="/admin/settings">{P.barMore}</Link>
      <HideForToday cookie={PLAN_BAR_COOKIE} label={P.barHide} />
    </div>
  );
}

/** Shown to Admins instead of the console while the club is locked. */
export function LockedScreen({ access }: { access: Access }) {
  return (
    <div className="card stack" style={{ maxWidth: 640, margin: "40px auto", borderColor: "var(--c-alert)" }} role="alert">
      <h1>{P.lockedTitle}</h1>
      <p style={{ margin: 0 }}>
        {access.reason !== "ended" || !access.endsOn || !access.keepUntil ? P.lockedPaused
          : access.deletionDue ? P.lockedEndedLong(fmtLongDate(access.endsOn))
          : P.lockedEnded(fmtLongDate(access.endsOn), fmtLongDate(access.keepUntil))}
      </p>
      {access.deletionDue && access.keepUntil && <p className="error" style={{ margin: 0 }}>{P.deletionDue(fmtLongDate(access.keepUntil))}</p>}
      <Contact />
    </div>
  );
}

/** Shown on players' phones (and the TV) while the club is locked. */
export function PlayersLocked({ club, email }: { club: string; email?: string | null }) {
  return (
    <main>
      <div className="notice" role="status">
        <p style={{ margin: 0 }}>{P.playersLocked(club)}</p>
        {email && <p style={{ margin: "8px 0 0" }}>{P.playersAsk} <a href={`mailto:${email}`}>{email}</a>.</p>}
      </div>
    </main>
  );
}
