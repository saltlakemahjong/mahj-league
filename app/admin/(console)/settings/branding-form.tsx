"use client";

// Branding: color pickers, font lists, top bar style, logo/icon upload,
// with a live phone + TV preview and a readability check as you change things.
import { useState, type CSSProperties } from "react";
import { contrastWarnings, isHex } from "@/lib/contrast";
import { L } from "@/lib/labels";
import { saveBrandingAction } from "../../settings-actions";

const S = L.settings;
const COLORS = ["primary", "secondary", "accent", "background", "text", "alert"] as const;
type Color = (typeof COLORS)[number];

export type BrandingValues = Record<Color, string> & {
  heading_font: string; body_font: string; header_style: "plain" | "striped"; logo_url: string | null; favicon_url: string | null;
};

const initials = (s: string) => s.split(/\s+/).filter((w) => /^[A-Z]/.test(w)).slice(0, 3).map((w) => w[0]).join("");

export function BrandingForm({ initial, fonts, clubName, contactEmail }: {
  initial: BrandingValues; fonts: string[]; clubName: string; contactEmail: string | null;
}) {
  const [v, setV] = useState(initial);
  const [logo, setLogo] = useState<string | null>(initial.logo_url);
  const set = (k: keyof BrandingValues, val: string) => setV((x) => ({ ...x, [k]: val }));
  const warnings = contrastWarnings(v);
  const safe = (k: Color) => (isHex(v[k]) ? v[k] : initial[k]);

  const vars = {
    "--c-primary": safe("primary"), "--c-secondary": safe("secondary"), "--c-accent": safe("accent"),
    "--c-bg": safe("background"), "--c-text": safe("text"), "--c-alert": safe("alert"),
    "--f-heading": `'${v.heading_font}', Georgia, serif`, "--f-body": `'${v.body_font}', system-ui, sans-serif`,
  } as CSSProperties;

  const header = (compact = false) => (
    <div className={`org-header ${v.header_style === "striped" ? "striped" : ""}`}>
      <div className="org-header-inner" style={{ padding: compact ? "8px 12px" : "10px 14px", gap: 10 }}>
        {logo ? <img src={logo} alt="" className="logo" style={{ width: 36, height: 36 }} />
          : <div className="logo logo-placeholder" style={{ width: 36, height: 36, fontSize: 11 }}>{initials(clubName)}</div>}
        <div>
          <div className="org-name" style={{ fontSize: 15 }}>{clubName}</div>
          {contactEmail && <div className="sub" style={{ fontSize: 11 }}>{contactEmail}</div>}
        </div>
      </div>
      {v.header_style === "striped" && <div className="scallop" style={{ height: 10 }} />}
    </div>
  );

  return (
    <div className="grid2" style={{ alignItems: "start" }}>
      <form action={saveBrandingAction} className="stack">
        <div className="row">
          {COLORS.map((k) => (
            <label key={k} style={{ minWidth: 150 }}>{S.colors[k]}
              <span className="row" style={{ gap: 6, alignItems: "center" }}>
                <input type="color" value={safe(k)} onChange={(e) => set(k, e.target.value.toUpperCase())} aria-label={S.colors[k]}
                  style={{ width: 44, height: 44, padding: 0, border: "1px solid var(--c-line)", borderRadius: 8 }} />
                <input name={k} value={v[k]} onChange={(e) => set(k, e.target.value)} maxLength={7} style={{ width: 100 }} />
              </span>
            </label>
          ))}
        </div>

        <div role="status" className={warnings.length ? "error" : "notice"}>
          {warnings.length === 0 ? S.contrastOk : (
            <>
              <b>{S.contrastWarn}</b>
              <ul style={{ margin: "6px 0 0", paddingLeft: 18 }}>
                {warnings.map((w) => <li key={w.where}>{w.where}: {S.contrastRatio(w.ratio)}</li>)}
              </ul>
            </>
          )}
        </div>

        <div className="row">
          <label>{S.headingFont}
            <select name="heading_font" value={v.heading_font} onChange={(e) => set("heading_font", e.target.value)}>
              {fonts.map((f) => <option key={f} value={f}>{f}</option>)}
            </select>
          </label>
          <label>{S.bodyFont}
            <select name="body_font" value={v.body_font} onChange={(e) => set("body_font", e.target.value)}>
              {fonts.map((f) => <option key={f} value={f}>{f}</option>)}
            </select>
          </label>
        </div>

        <fieldset className="stack" style={{ border: 0, padding: 0, margin: 0, gap: 4 }}>
          <legend style={{ fontWeight: 700, fontSize: 14, marginBottom: 6 }}>{S.headerStyle}</legend>
          {(["plain", "striped"] as const).map((h) => (
            <label key={h} style={{ flexDirection: "row", alignItems: "center" }}>
              <input type="radio" name="header_style" value={h} checked={v.header_style === h} onChange={() => set("header_style", h)} />
              {h === "plain" ? S.headerPlain : S.headerStriped}
            </label>
          ))}
        </fieldset>

        <label>{S.logo}
          <input type="file" name="logo" accept="image/png,image/jpeg,image/webp"
            onChange={(e) => { const f = e.target.files?.[0]; if (f) setLogo(URL.createObjectURL(f)); }} />
          <span className="sub">{initial.logo_url ? S.imageHelp : `${S.noLogo} ${S.imageHelp}`}</span>
        </label>
        {initial.logo_url && (
          <label style={{ flexDirection: "row", alignItems: "center", fontWeight: 600 }}>
            <input type="checkbox" name="remove_logo" onChange={(e) => setLogo(e.target.checked ? null : initial.logo_url)} /> {S.removeLogo}
          </label>
        )}
        <label>{S.favicon}
          <input type="file" name="favicon" accept="image/png,image/jpeg,image/webp" />
        </label>
        {initial.favicon_url && (
          <label style={{ flexDirection: "row", alignItems: "center", fontWeight: 600 }}>
            <input type="checkbox" name="remove_favicon" /> {S.removeFavicon}
          </label>
        )}

        <div className="row" style={{ alignItems: "center" }}>
          <button className="btn">{S.saveBranding}</button>
          <button className="btn link" name="reset" value="yes">{S.resetDefaults}</button>
        </div>
      </form>

      <div className="stack" style={vars} aria-label={S.preview}>
        <b>{S.preview}</b>
        <div className="row" style={{ alignItems: "start", gap: 16 }}>
          <div style={{ flex: "0 0 220px" }}>
            <div className="sub" style={{ marginBottom: 4 }}>{S.previewPhone}</div>
            <div style={{ border: "8px solid #111", borderRadius: 28, overflow: "hidden", background: "var(--c-bg)", color: "var(--c-text)", fontFamily: "var(--f-body)", minHeight: 380 }}>
              {header()}
              <div className="stack" style={{ padding: 12, gap: 10 }}>
                <h2 style={{ fontSize: 18 }}>{L.standings.thisSession}</h2>
                <div className="card" style={{ padding: 10 }}>
                  <div className="org-sub" style={{ fontSize: 10 }}>Round 1 · Your table</div>
                  <div style={{ fontWeight: 800 }}>Table 3 · East</div>
                  <a href="#preview" onClick={(e) => e.preventDefault()} style={{ fontSize: 13 }}>See standings</a>
                </div>
                <span className="btn" style={{ minHeight: 40, fontSize: 14 }}>I&apos;m here</span>
                <span className="btn danger" style={{ minHeight: 34, fontSize: 13 }}>Flag a score</span>
              </div>
            </div>
          </div>
          <div style={{ flex: 1, minWidth: 220 }}>
            <div className="sub" style={{ marginBottom: 4 }}>{S.previewTv}</div>
            <div style={{ border: "6px solid #111", borderRadius: 6, overflow: "hidden", background: "var(--c-bg)", color: "var(--c-text)", fontFamily: "var(--f-body)", aspectRatio: "16 / 9" }}>
              {header(true)}
              <div className="band" style={{ padding: "4px 12px 8px" }}><h1 style={{ fontSize: 16 }}>{L.standings.sessionTop}</h1></div>
              <div style={{ padding: "6px 12px", fontSize: 12 }}>
                {["Joan W.", "Kara B.", "Priya S."].map((n, i) => (
                  <div key={n} className="row" style={{ justifyContent: "space-between", borderBottom: "1px solid var(--c-line)", padding: "3px 0" }}>
                    <span><b style={{ color: "var(--c-primary)" }}>{i + 1}</b> {n}</span><b>{70 - i * 15}</b>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
