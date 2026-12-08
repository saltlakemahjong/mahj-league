import Link from "next/link";
import { listClubs } from "@/lib/db-platform";
import { fmtLongDate, todayIn } from "@/lib/format";
import { L } from "@/lib/labels";
import { accessFor } from "@/lib/plan";
import { createClubAction } from "./actions";

const P = L.platform;
const STATE: Record<string, string> = { open: L.plan.open, ending_soon: L.plan.endingSoon, locked: L.plan.locked };

export default async function PlatformHome({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const clubs = await listClubs();
  const sp = await searchParams;
  const error = sp.error ? P.errors[sp.error] ?? decodeURIComponent(sp.error) : null;

  return (
    <>
      <div className="row" style={{ alignItems: "center" }}>
        <h1 style={{ flex: 1 }}>{P.clubs}</h1>
        <Link className="btn secondary small" href="/platform/migrations">{P.migrationsLink}</Link>
      </div>
      {clubs.length === 0 ? <div className="notice">{P.noClubs}</div> : (
        <table className="list card" style={{ padding: 0 }}>
          <thead>
            <tr>{[P.club, P.plan, P.status, P.ends, P.leagues, P.players, ""].map((h, i) => <th key={i} style={{ textAlign: "left" }} className="sub">{h}</th>)}</tr>
          </thead>
          <tbody>
            {clubs.map((c) => {
              const a = accessFor(c, todayIn(c.timezone));
              return (
                <tr key={c.id}>
                  <td><Link className="name" href={`/platform/clubs/${c.id}`}>{c.name}</Link><div className="sub">/l/{c.slug}</div></td>
                  <td>{L.plan.names[a.plan]}</td>
                  <td><span className="pill" style={a.state === "locked" ? { background: "var(--c-alert)", color: "#fff" } : undefined}>{STATE[a.state]}</span>
                    {a.deletionDue && <div className="sub" style={{ color: "var(--c-alert)" }}>{L.plan.keptUntil} {fmtLongDate(a.keepUntil!)}</div>}</td>
                  <td>{a.endsOn ? fmtLongDate(a.endsOn) : L.plan.noEnd}</td>
                  <td>{c.leagues}</td>
                  <td>{c.players}</td>
                  <td style={{ textAlign: "right" }}><Link className="btn secondary small" href={`/platform/clubs/${c.id}`}>{P.open}</Link></td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}

      <form id="create" action={createClubAction} className="card stack" style={{ maxWidth: 720 }}>
        <h2>{P.createTitle}</h2>
        {error && <div className="error" role="alert">{error}</div>}
        <div className="row">
          <label style={{ flex: 1 }}>{P.clubName}<input name="name" required /></label>
          <label style={{ flex: 1 }}>{P.slug}<input name="slug" required pattern="[a-z0-9]+(-[a-z0-9]+)*" placeholder="my-club" /></label>
        </div>
        <div className="row">
          <label>{P.timezone}
            <select name="timezone" defaultValue="America/Denver">
              {["America/New_York", "America/Chicago", "America/Denver", "America/Phoenix", "America/Los_Angeles", "America/Anchorage", "Pacific/Honolulu"]
                .map((z) => <option key={z} value={z}>{z.replace("America/", "").replace("Pacific/", "").replace("_", " ")}</option>)}
            </select>
          </label>
          <label>{P.plan}
            <select name="plan" defaultValue="season_pass">
              <option value="season_pass">{L.plan.names.season_pass}</option>
              <option value="unlimited">{L.plan.names.unlimited}</option>
            </select>
          </label>
          <label>{P.endsOn}<input type="date" name="access_ends_on" /></label>
        </div>
        <h3>{P.firstAdmin}</h3>
        <div className="row">
          <label>{P.firstName}<input name="first_name" required /></label>
          <label>{P.lastName}<input name="last_name" /></label>
        </div>
        <div className="row">
          <label>{P.email}<input type="email" name="email" required autoComplete="off" /></label>
          <label>{P.password}<input type="text" name="password" required minLength={8} autoComplete="new-password" /></label>
        </div>
        <div><button className="btn">{P.create}</button></div>
      </form>
    </>
  );
}
