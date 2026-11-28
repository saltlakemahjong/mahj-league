import Link from "next/link";
import { isLocked, listMembers, type MemberWithRoles } from "@/lib/db";
import { L } from "@/lib/labels";
import { getAdmin } from "@/lib/session";
import { addPlayer, previewImport, resetPin } from "../../actions";

type SP = { q?: string; error?: string; msg?: string; added?: string; saved?: string; deleted?: string; pinReset?: string; imported?: string; updated?: string };

export default async function RosterPage({ searchParams }: { searchParams: Promise<SP> }) {
  const admin = (await getAdmin())!;
  const sp = await searchParams;
  const q = (sp.q ?? "").toLowerCase();
  const all = await listMembers(admin.org.id);
  const shown = q
    ? all.filter((m) => `${m.first_name} ${m.last_name} ${m.email ?? ""} ${m.phone ?? ""}`.toLowerCase().includes(q))
    : all;

  return (
    <>
      <div>
        <h1>{L.roster.title}</h1>
        <p className="muted" style={{ margin: "4px 0 0" }}>{all.length} people · players sign in with the QR code and a 4-digit PIN.</p>
      </div>

      <Flash sp={sp} />

      <div className="grid2">
        <form action={addPlayer} className="card stack">
          <h2>{L.roster.addTitle}</h2>
          <div className="row">
            <label>{L.roster.firstName}<input name="first_name" required /></label>
            <label>{L.roster.lastName}<input name="last_name" /></label>
          </div>
          <div className="row">
            <label>{L.roster.phone}<input type="tel" name="phone" /></label>
            <label>{L.roster.email}<input type="email" name="email" /></label>
          </div>
          <div className="row" style={{ alignItems: "center" }}>
            <label style={{ flexDirection: "row", alignItems: "center", flex: "0 0 auto" }}>
              <input type="radio" name="role" value="player" defaultChecked /> {L.roles.player}
            </label>
            <label style={{ flexDirection: "row", alignItems: "center", flex: "0 0 auto" }}>
              <input type="radio" name="role" value="sub" /> {L.roles.sub}
            </label>
            <button className="btn" style={{ marginLeft: "auto" }}>{L.roster.add}</button>
          </div>
        </form>

        <form action={previewImport} className="card stack">
          <h2>{L.roster.importTitle}</h2>
          <p className="muted" style={{ margin: 0, fontSize: 15 }}>{L.roster.importHelp}</p>
          <input type="file" name="file" accept=".csv,text/csv" required aria-label="Acuity CSV file" />
          <div><button className="btn">{L.roster.importButton}</button></div>
        </form>
      </div>

      <form className="row" role="search">
        <label style={{ flex: "0 1 360px" }}>{L.roster.search}<input type="search" name="q" defaultValue={sp.q} placeholder="Name, email or phone" /></label>
      </form>

      {all.length === 0 ? (
        <div className="notice">{L.roster.empty}</div>
      ) : (
        <table className="list">
          <thead>
            <tr><th>Name</th><th>{L.roster.role}</th><th>{L.roster.pin}</th><th></th></tr>
          </thead>
          <tbody>
            {shown.map((m) => (
              <tr key={m.id}>
                <td>
                  <div className="name">{m.first_name} {m.last_name}</div>
                  <div className="sub">{[m.phone, m.email].filter(Boolean).join(" · ") || "No contact info"}</div>
                </td>
                <td>{m.roles.map((r) => <span key={r} className="pill" style={{ marginRight: 6 }}>{L.roles[r]}</span>)}</td>
                <td><PinStatus m={m} /></td>
                <td style={{ textAlign: "right", whiteSpace: "nowrap" }}>
                  {m.pin_hash || isLocked(m) ? (
                    <form action={resetPin} style={{ display: "inline" }}>
                      <input type="hidden" name="id" value={m.id} />
                      <button className="btn link">{L.roster.resetPin}</button>
                    </form>
                  ) : null}
                  <Link className="btn secondary small" href={`/admin/roster/${m.id}`}>{L.roster.edit}</Link>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </>
  );
}

function PinStatus({ m }: { m: MemberWithRoles }) {
  if (m.auth_user_id && !m.roles.includes("player")) return <span className="pill grey">Email login</span>;
  if (isLocked(m)) return <span className="pill warn">{L.roster.pinLocked}</span>;
  return m.pin_hash ? <span className="pill">{L.roster.pinSet}</span> : <span className="pill grey">{L.roster.pinNotSet}</span>;
}

function Flash({ sp }: { sp: SP }) {
  if (sp.error === "csv") return <div className="error" role="alert">{sp.msg}</div>;
  if (sp.error === "nofile") return <div className="error" role="alert">Choose a CSV file first.</div>;
  if (sp.error === "big") return <div className="error" role="alert">That file is too big (2 MB max).</div>;
  if (sp.error === "name") return <div className="error" role="alert">First name is required.</div>;
  const msg =
    sp.added ? `Added ${sp.added} to the roster.` :
    sp.saved ? "Changes saved." :
    sp.deleted ? "Player deleted." :
    sp.pinReset ? "PIN reset. They'll choose a new one next time they scan the QR code." :
    sp.imported !== undefined ? `${L.importPreview.done}: ${sp.imported} added, ${sp.updated ?? 0} updated.` : null;
  return msg ? <div className="notice" role="status">{msg}</div> : null;
}
