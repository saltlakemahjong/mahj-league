import type { OrgTheme } from "./db";

// Approved font list (name -> Google Fonts family spec).
export const FONTS: Record<string, string> = {
  Fraunces: "Fraunces:opsz,wght@9..144,600;9..144,700",
  Montserrat: "Montserrat:ital,wght@0,500;0,600;0,700;0,800;1,800",
  Inter: "Inter:wght@400;500;600;700;800",
  Lora: "Lora:wght@500;600;700",
  "Playfair Display": "Playfair+Display:wght@600;700",
  "Source Sans 3": "Source+Sans+3:wght@400;600;700;800",
};

/** Product default theme (neutral; SLMC's look comes from its own org settings). */
export const DEFAULT_THEME: Omit<OrgTheme, "organization_id"> = {
  primary: "#2F5D62", secondary: "#3F4D6E", accent: "#1F2933", background: "#F8F8F6",
  text: "#1F2933", alert: "#9B2C2C", heading_font: "Inter", body_font: "Inter", logo_url: null, header_style: "plain",
};

/** Emits CSS variables so one setting re-skins every screen. */
export function ThemeStyle({ theme }: { theme: Omit<OrgTheme, "organization_id"> | null }) {
  const t = theme ?? DEFAULT_THEME;
  const families = [...new Set([t.heading_font, t.body_font])].map((f) => FONTS[f]).filter(Boolean);
  const href = `https://fonts.googleapis.com/css2?${families.map((f) => `family=${f}`).join("&")}&display=swap`;
  const css = `:root{--c-primary:${t.primary};--c-secondary:${t.secondary};--c-accent:${t.accent};--c-bg:${t.background};--c-text:${t.text};--c-alert:${t.alert};--f-heading:'${t.heading_font}',Georgia,serif;--f-body:'${t.body_font}',system-ui,sans-serif;}`;
  return (
    <>
      {families.length > 0 && <link rel="stylesheet" href={href} precedence="default" />}
      <style href={`theme-${t.primary}`} precedence="high">{css}</style>
    </>
  );
}

export function OrgHeader({ name, subtitle, email, theme, compact, children }: {
  name: string; subtitle?: string; email?: string | null; theme: OrgTheme | null; compact?: boolean; children?: React.ReactNode;
}) {
  const striped = (theme ?? DEFAULT_THEME).header_style === "striped";
  const logo = theme?.logo_url;
  return (
    <header className={`org-header ${striped ? "striped" : ""} ${compact ? "compact" : ""}`}>
      <div className="org-header-inner">
        {logo ? <img src={logo} alt="" className="logo" /> : <div className="logo logo-placeholder" aria-hidden>{initials(name)}</div>}
        <div>
          <div className="org-name">{name}</div>
          {subtitle && <div className="org-sub">{subtitle}</div>}
          {email && <a className="sub" href={`mailto:${email}`}>{email}</a>}
        </div>
        {children}
      </div>
      {striped && <div className="scallop" />}
    </header>
  );
}

const initials = (s: string) => s.split(/\s+/).filter((w) => /^[A-Z]/.test(w)).slice(0, 3).map((w) => w[0]).join("");
