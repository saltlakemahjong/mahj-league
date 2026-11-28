import { headers } from "next/headers";
import QRCode from "qrcode";
import { L } from "@/lib/labels";
import { getAdmin } from "@/lib/session";
import { PrintButton } from "./print-button";

export default async function QrPage() {
  const admin = (await getAdmin())!;
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "localhost:3000";
  const proto = h.get("x-forwarded-proto") ?? (host.startsWith("localhost") ? "http" : "https");
  const url = `${proto}://${host}/l/${admin.org.slug}`;
  const svg = await QRCode.toString(url, { type: "svg", margin: 1, errorCorrectionLevel: "M" });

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
    </>
  );
}
