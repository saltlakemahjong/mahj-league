import QRCode from "qrcode";
import { CopyLink } from "@/app/components/copy-link";
import { getTvToken } from "@/lib/db-tv";
import { L } from "@/lib/labels";
import { leagueUrl, siteUrl } from "@/lib/league-url";
import { requirePage } from "@/lib/auth";
import { can } from "@/lib/permissions";
import { resetTvLinkAction } from "../../tv-actions";
import { PrintButton } from "./print-button";

const T = L.tvLink;

export default async function QrPage({ searchParams }: { searchParams: Promise<{ tv_done?: string; tv_error?: string }> }) {
  const admin = await requirePage("viewQr");
  const sp = await searchParams;
  const url = await leagueUrl(admin.org.slug);
  const svg = await QRCode.toString(url, { type: "svg", margin: 1, errorCorrectionLevel: "M" });
  // View as club is read-only, so it never makes a link.
  const token = await getTvToken(admin.org.id, !admin.viewAs);
  const tvUrl = token ? await siteUrl(`/tv/${token}`) : null;

  return (
    <>
      <div className="no-print">
        <h1>{L.admin.nav.qr}</h1>
        <p className="muted" style={{ margin: "4px 0 0" }}>
          Put this on the TV or print it for each table. Players scan it, tap their name and choose a PIN. Their phone stays signed in all season.
        </p>
      </div>
      <div className="stack" style={{ alignItems: "center", textAlign: "center" }}>
        <h2 style={{ fontSize: 30 }}>{admin.org.name}</h2>
        <div className="qr-box" dangerouslySetInnerHTML={{ __html: svg }} aria-label={`QR code for ${url}`} role="img" />
        <div style={{ fontWeight: 800, fontSize: 18 }}>Scan to sign in</div>
        <a href={url} style={{ fontWeight: 700 }}>{url}</a>
        <PrintButton />
      </div>

      <section id="tv" className="card stack no-print" style={{ marginTop: 32 }}>
        <h2>{T.title}</h2>
        <p className="muted" style={{ margin: 0 }}>{T.help}</p>
        {sp.tv_done && <div className="notice" role="status">{sp.tv_done}</div>}
        {(sp.tv_error || (!tvUrl && !admin.viewAs)) && <div className="error" role="alert">{T.notReady}</div>}
        {tvUrl && (
          <>
            <CopyLink url={tvUrl} label={T.copy} copiedLabel={T.copied} />
            <div className="row" style={{ alignItems: "center" }}>
              <a className="btn" href={tvUrl} target="_blank" rel="noreferrer">{T.open} ↗</a>
              {!admin.viewAs && can(admin.role, "resetTvLink") && (
                <details style={{ marginLeft: "auto" }}>
                  <summary className="btn secondary small">{T.reset}</summary>
                  <form action={resetTvLinkAction} className="stack" style={{ marginTop: 8, maxWidth: 360 }}>
                    <p className="muted" style={{ margin: 0 }}>{T.resetHelp}</p>
                    <button className="btn danger small">{T.reset}</button>
                  </form>
                </details>
              )}
            </div>
          </>
        )}
      </section>
    </>
  );
}
