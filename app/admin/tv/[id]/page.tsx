// Full-screen check-in screen for the TV (opened from the Admin laptop).
import { notFound, redirect } from "next/navigation";
import QRCode from "qrcode";
import { AutoRefresh } from "@/app/components/auto-refresh";
import { getTheme } from "@/lib/db";
import { L } from "@/lib/labels";
import { leagueUrl } from "@/lib/league-url";
import { getAdmin } from "@/lib/session";
import { OrgHeader, ThemeStyle } from "@/lib/theme";
import { loadTonight } from "@/lib/tonight";

export default async function TvCheckIn({ params }: { params: Promise<{ id: string }> }) {
  const admin = await getAdmin();
  if (!admin) redirect("/admin/login");
  const t = await loadTonight(admin.org.id, (await params).id);
  if (!t) notFound();
  const theme = await getTheme(admin.org.id);
  const url = await leagueUrl(admin.org.slug);
  const svg = await QRCode.toString(url, { type: "svg", margin: 1, errorCorrectionLevel: "M" });
  const here = [...t.players, ...t.subs].filter((m) => t.att.get(m.id)?.status === "here").length;

  return (
    <div style={{ minHeight: "100vh", display: "flex", flexDirection: "column" }}>
      <AutoRefresh seconds={8} />
      <ThemeStyle theme={theme} />
      <OrgHeader name={admin.org.name} subtitle={`${t.session.league.name} · ${L.league.sessionName(t.session.number)}`} theme={theme} />
      <main style={{ flex: 1, display: "grid", placeItems: "center", textAlign: "center", padding: 32 }}>
        <div className="stack" style={{ alignItems: "center", gap: 24 }}>
          <h1 style={{ fontSize: 56 }}>{L.playerCheckin.imHere}?</h1>
          <div className="qr-box" dangerouslySetInnerHTML={{ __html: svg.replace("<svg", '<svg style="width:46vh;height:46vh"') }} role="img" aria-label={`QR code for ${url}`} />
          <div style={{ fontSize: 28, fontWeight: 800 }}>Scan, sign in, tap &ldquo;{L.playerCheckin.imHere}&rdquo;</div>
          <div style={{ fontSize: 22, color: "var(--c-primary)", fontWeight: 800 }}>{here} {L.checkin.here.toLowerCase()}</div>
        </div>
      </main>
    </div>
  );
}
