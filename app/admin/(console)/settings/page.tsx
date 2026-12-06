import { PlanSummary } from "@/app/components/plan-notice";
import { getTheme } from "@/lib/db";
import { listAdmins } from "@/lib/db-club";
import { L } from "@/lib/labels";
import { requirePage } from "@/lib/auth";
import { canManageLogin, canResetPasswordOf } from "@/lib/permissions";
import { DEFAULT_THEME, FONTS } from "@/lib/theme";
import { addAdminAction, removeAdminAction, resetLoginPasswordAction, saveDetailsAction } from "../../settings-actions";
import { BrandingForm } from "./branding-form";
import { LevelsCard } from "./levels-card";
import { levelCounts, listLevels } from "@/lib/db-levels";

const S = L.settings;

const ERRORS: Record<string, string> = {
  name: S.nameRequired, email: S.badEmail, color: S.badColor, type: S.badImage, size: S.bigImage,
  taken: S.emailTaken, password: S.shortPassword, missing: S.missingFields, self: S.cantRemoveSelf, owner: S.cantRemoveOwner,
  notallowed: S.notAllowedLogin, missing_login: S.noLogin, reset_self: S.cantResetSelf,
};
const errorText = (e?: string) => (e ? ERRORS[e] ?? e : null);

export default async function SettingsPage({ searchParams }: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const { org, member, access, role } = await requirePage("clubSettings");
  const canAddAdmins = canManageLogin(role, "admin"); // only the Owner
  const sp = await searchParams;
  const [theme, admins, levels, counts] = await Promise.all([getTheme(org.id), listAdmins(org.id), listLevels(org.id), levelCounts(org.id)]);
  const t = { ...DEFAULT_THEME, ...(theme ?? {}) };
  const fonts = Object.keys(FONTS);
  // Load every approved font so the preview can show any of them.
  const fontHref = `https://fonts.googleapis.com/css2?${Object.values(FONTS).map((f) => `family=${f}`).join("&")}&display=swap`;
  const added = sp.admins?.startsWith("added:") ? sp.admins.slice(6) : null;
  const passwordFor = sp.admins?.startsWith("password:") ? sp.admins.slice(9) : null;

  return (
    <>
      <link rel="stylesheet" href={fontHref} precedence="default" />
      <h1>{S.title}</h1>

      <section id="details" className="card stack" style={{ maxWidth: 720 }}>
        <h2>{S.details}</h2>
        {sp.details && <div className="notice" role="status">{S.detailsSaved}</div>}
        {errorText(sp.details_error) && <div className="error" role="alert">{errorText(sp.details_error)}</div>}
        <form action={saveDetailsAction} className="stack">
          <label>{S.clubName}<input name="name" defaultValue={org.name} required /></label>
          <label>{S.contactEmail}
            <input type="email" name="contact_email" defaultValue={org.contact_email ?? ""} placeholder="hello@yourclub.com" />
            <span className="sub">{S.contactEmailHelp}</span>
          </label>
          <div><button className="btn">{S.saveDetails}</button></div>
        </form>
      </section>

      <section id="branding" className="card stack">
        <h2>{S.branding}</h2>
        <p className="muted" style={{ margin: 0, fontSize: 14 }}>{S.brandingHelp}</p>
        {sp.branding && <div className="notice" role="status">{S.brandingSaved}</div>}
        {errorText(sp.branding_error) && <div className="error" role="alert">{errorText(sp.branding_error)}</div>}
        <BrandingForm
          initial={{
            primary: t.primary, secondary: t.secondary, accent: t.accent, background: t.background, text: t.text, alert: t.alert,
            heading_font: t.heading_font, body_font: t.body_font, header_style: t.header_style,
            logo_url: t.logo_url, favicon_url: t.favicon_url ?? null,
          }}
          fonts={fonts} clubName={org.name} contactEmail={org.contact_email ?? null}
        />
      </section>

      <LevelsCard levels={levels} counts={counts} sp={sp} />

      <section id="admins" className="card stack" style={{ maxWidth: 720 }}>
        <h2>{S.admins}</h2>
        <p className="muted" style={{ margin: 0, fontSize: 14 }}>{S.adminsHelp}</p>
        {added && <div className="notice" role="status">{S.added(added)}</div>}
        {passwordFor && <div className="notice" role="status">{S.passwordReset(passwordFor)}</div>}
        {sp.admins === "removed" && <div className="notice" role="status">{S.removed}</div>}
        {errorText(sp.admins_error) && <div className="error" role="alert">{errorText(sp.admins_error)}</div>}
        <table className="list rows-on-phone">
          <tbody>
            {admins.map((a) => (
              <tr key={a.id}>
                <td className="name">{a.first_name} {a.last_name}{a.id === member.id && <span className="pill" style={{ marginLeft: 8 }}>{S.you}</span>}</td>
                <td className="sub">{a.email}</td>
                <td className="sub">{a.roles.includes("owner") ? S.owner : a.roles.includes("admin") ? S.admin : S.team}</td>
                <td>
                  {canResetPasswordOf({ memberId: member.id, role }, a) && (
                    <form action={resetLoginPasswordAction} className="row" style={{ gap: 6 }}>
                      <input type="hidden" name="member" value={a.id} />
                      <input type="text" name="password" placeholder={S.newPassword} minLength={8} required autoComplete="new-password"
                        aria-label={`${S.newPassword} for ${a.first_name}`} style={{ width: 170 }} />
                      <button className="btn secondary small">{S.setPassword}</button>
                    </form>
                  )}
                </td>
                <td style={{ textAlign: "right" }}>
                  {a.id !== member.id && !a.roles.includes("owner") && canManageLogin(role, a.roles.includes("admin") ? "admin" : "team") && (
                    <form action={removeAdminAction}>
                      <input type="hidden" name="member" value={a.id} />
                      <button className="btn secondary small" aria-label={`${S.remove} ${a.first_name}`}>{S.remove}</button>
                    </form>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        <form action={addAdminAction} className="stack" style={{ borderTop: "1px solid var(--c-line)", paddingTop: 16 }}>
          <h3>{S.addAdmin}</h3>
          <div className="row">
            <label>{S.firstName}<input name="first_name" required /></label>
            <label>{S.lastName}<input name="last_name" /></label>
          </div>
          <div className="row">
            <label>{S.email}<input type="email" name="email" required autoComplete="off" /></label>
            <label>{S.password}<input type="text" name="password" required minLength={8} autoComplete="new-password" /></label>
          </div>
          <span className="sub">{S.passwordHelp}</span>
          <fieldset style={{ border: 0, padding: 0, margin: 0 }} className="stack">
            <legend style={{ fontWeight: 700, fontSize: 14, marginBottom: 6 }}>{S.roleChoice}</legend>
            <label style={{ flexDirection: "row", alignItems: "center" }}>
              <input type="radio" name="role" value="team" defaultChecked /> {S.roleTeamHelp}
            </label>
            {canAddAdmins && (
              <label style={{ flexDirection: "row", alignItems: "center" }}>
                <input type="radio" name="role" value="admin" /> {S.roleAdminHelp}
              </label>
            )}
          </fieldset>
          {!canAddAdmins && <span className="sub">{S.ownerOnlyAdmins}</span>}
          <div><button className="btn">{S.add}</button></div>
        </form>
      </section>

      <section className="card stack" style={{ maxWidth: 720 }}>
        <h2>{S.plan}</h2>
        <PlanSummary access={access} />
      </section>
    </>
  );
}
