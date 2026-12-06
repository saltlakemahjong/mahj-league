import Link from "next/link";
import { notFound } from "next/navigation";
import { PlanSummary } from "@/app/components/plan-notice";
import { getTheme } from "@/lib/db";
import { listAdmins } from "@/lib/db-club";
import { getOrgById, listPlatformAudit } from "@/lib/db-platform";
import { L } from "@/lib/labels";
import { clubAccess } from "@/lib/auth";
import {
  changeEmailAction, extendPlanAction, lockAction, resetBrandingAction, resetPasswordAction, savePlanAction, viewAsAction,
} from "../../actions";

const P = L.platform;
const Hidden = ({ id }: { id: string }) => <input type="hidden" name="club" value={id} />;

export default async function ClubPage({ params, searchParams }: {
  params: Promise<{ id: string }>; searchParams: Promise<{ done?: string; error?: string }>;
}) {
  const org = await getOrgById((await params).id);
  if (!org) notFound();
  const [theme, admins, audit] = await Promise.all([getTheme(org.id), listAdmins(org.id), listPlatformAudit(org.id)]);
  const access = clubAccess(org);
  const sp = await searchParams;
  const error = sp.error ? (sp.error === "confirm" ? P.tickFirst : P.errors[sp.error] ?? decodeURIComponent(sp.error)) : null;
  const done = sp.done ?? "";
  const swatches = theme ? [theme.primary, theme.secondary, theme.accent, theme.background, theme.text, theme.alert] : [];

  return (
    <>
      <Link href="/platform" className="sub">{P.backToClubs}</Link>
      <div className="row" style={{ alignItems: "center" }}>
        <div style={{ flex: 1 }}>
          <h1>{org.name}</h1>
          <div className="sub">/l/{org.slug} · {org.contact_email ?? "—"}</div>
        </div>
        <form action={viewAsAction}><Hidden id={org.id} /><button className="btn">{P.viewAs}</button></form>
      </div>
      {done === "created" && <div className="notice" role="status">{P.created(org.name)}</div>}
      {error && <div className="error" role="alert">{error}</div>}

      <div className="grid2" style={{ alignItems: "start" }}>
        <section id="plan" className="card stack">
          <h2>{P.planTitle}</h2>
          {done === "plan" && <div className="notice" role="status">{P.planSaved}</div>}
          <PlanSummary access={access} />
          <form action={extendPlanAction} className="row" style={{ alignItems: "center" }}>
            <Hidden id={org.id} />
            {[30, 90].map((d) => <button key={d} className="btn secondary small" name="days" value={d}>{P.extend(d)}</button>)}
            <span className="sub">{P.extendHelp}</span>
          </form>
          <form action={savePlanAction} className="row" style={{ alignItems: "end", borderTop: "1px solid var(--c-line)", paddingTop: 12 }}>
            <Hidden id={org.id} />
            <label>{P.plan}
              <select name="plan" defaultValue={access.plan}>
                <option value="season_pass">{L.plan.names.season_pass}</option>
                <option value="unlimited">{L.plan.names.unlimited}</option>
              </select>
            </label>
            <label>{P.endsOn}<input type="date" name="access_ends_on" defaultValue={org.access_ends_on ?? ""} /></label>
            <button className="btn">{P.planSave}</button>
          </form>
          <form action={lockAction} className="row" style={{ alignItems: "center" }}>
            <Hidden id={org.id} />
            {org.plan_status === "locked"
              ? <button className="btn" name="to" value="active">{P.unlock}</button>
              : <button className="btn danger" name="to" value="locked">{P.lock}</button>}
            <span className="sub">{P.lockHelp}</span>
          </form>
        </section>

        <section id="branding" className="card stack">
          <h2>{P.brandingTitle}</h2>
          {done === "branding" && <div className="notice" role="status">{P.brandingReset}</div>}
          <div className="row" style={{ alignItems: "center", gap: 6 }}>
            {theme?.logo_url && <img src={theme.logo_url} alt="" className="logo" style={{ width: 40, height: 40 }} />}
            {swatches.map((c, i) => <span key={i} title={c} style={{ width: 28, height: 28, borderRadius: 6, background: c, border: "1px solid var(--c-line)" }} />)}
            <span className="sub">{theme ? `${theme.heading_font} / ${theme.body_font} · ${theme.header_style}` : "—"}</span>
          </div>
          <p className="muted" style={{ margin: 0, fontSize: 14 }}>{P.brandingHelp}</p>
          <form action={resetBrandingAction} className="stack">
            <Hidden id={org.id} />
            <label style={{ flexDirection: "row", alignItems: "center", fontWeight: 700 }}><input type="checkbox" name="confirm" value="yes" /> {P.confirm}</label>
            <div><button className="btn danger">{P.resetBranding}</button></div>
          </form>
        </section>
      </div>

      <section id="admins" className="card stack">
        <h2>{P.adminsTitle}</h2>
        {done.startsWith("password:") && <div className="notice" role="status">{P.passwordReset(done.slice(9))}</div>}
        {done === "email" && <div className="notice" role="status">{P.emailChanged}</div>}
        <table className="list">
          <tbody>
            {admins.map((a) => (
              <tr key={a.id}>
                <td className="name">{a.first_name} {a.last_name}<div className="sub">{a.roles.includes("owner") ? L.settings.owner : a.roles.includes("admin") ? L.settings.admin : L.settings.team}</div></td>
                <td className="sub">{a.email}</td>
                <td>
                  <form action={resetPasswordAction} className="row" style={{ gap: 6 }}>
                    <Hidden id={org.id} /><input type="hidden" name="member" value={a.id} />
                    <input name="password" placeholder={P.newPassword} minLength={8} required autoComplete="new-password" aria-label={`${P.newPassword} for ${a.first_name}`} style={{ width: 170 }} />
                    <button className="btn secondary small">{P.setPassword}</button>
                  </form>
                </td>
                <td>
                  <form action={changeEmailAction} className="row" style={{ gap: 6 }}>
                    <Hidden id={org.id} /><input type="hidden" name="member" value={a.id} />
                    <input type="email" name="email" placeholder={P.newEmail} required aria-label={`${P.newEmail} for ${a.first_name}`} style={{ width: 200 }} />
                    <button className="btn secondary small">{P.setEmail}</button>
                  </form>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      <section className="card stack">
        <h2>{P.auditTitle}</h2>
        {audit.length === 0 ? <p className="muted" style={{ margin: 0 }}>{P.noAudit}</p> : (
          <table className="list">
            <tbody>
              {audit.map((e) => (
                <tr key={e.id}>
                  <td className="sub">{new Date(e.created_at).toLocaleString()}</td>
                  <td className="name">{P.actions[e.action] ?? e.action}</td>
                  <td className="sub">{e.actor_email}</td>
                  <td className="sub" style={{ fontSize: 12 }}>{Object.keys(e.details).length ? JSON.stringify(e.details) : ""}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
    </>
  );
}
