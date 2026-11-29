// Full-screen TV screen (opened from the Admin laptop).
// Before tables are posted (or with ?view=checkin) it shows the check-in QR.
// Once a round is on phones it shows the round timer and the standings.
import { notFound, redirect } from "next/navigation";
import QRCode from "qrcode";
import { AutoRefresh } from "@/app/components/auto-refresh";
import { Live } from "@/app/components/live";
import { RoundClock } from "@/app/components/round-clock";
import { StandingsBoard } from "@/app/components/standings-board";
import { TvTables } from "@/app/components/tv-tables";
import { boardRows, loadLive } from "@/lib/live";
import { getTheme } from "@/lib/db";
import { L } from "@/lib/labels";
import { leagueUrl } from "@/lib/league-url";
import { getAdmin } from "@/lib/session";
import { OrgHeader, ThemeStyle } from "@/lib/theme";
import { loadTonight } from "@/lib/tonight";

export default async function TvScreen({ params, searchParams }: {
  params: Promise<{ id: string }>; searchParams: Promise<{ view?: string }>;
}) {
  const admin = await getAdmin();
  if (!admin) redirect("/admin/login");
  if (admin.access.state === "locked") redirect("/admin"); // locked club: no viewing
  const id = (await params).id;
  const theme = await getTheme(admin.org.id);
  const live = (await searchParams).view === "checkin" ? null : await loadLive(admin.org.id, id);
  if (live?.current?.status === "published") {
    const r = live.current;
    return (
      <div className="tv">
        <Live orgId={admin.org.id} seconds={15} />
        <ThemeStyle theme={theme} />
        <OrgHeader name={admin.org.name} subtitle={`${live.league.name} · ${L.league.sessionName(live.session.number)}`} theme={theme} />
        <main className="tv-live with-tables">
          <div className="tv-left">
            <RoundClock size="tv" timer={r.timer} minutes={live.minutes} serverNow={live.serverNow} label={L.seating.round(r.number)} />
            <StandingsBoard
              tonight={boardRows(live.tonight, live.tonightMoves, live.shortNames)} waitingGames={live.waitingGames}
              season={boardRows(live.season, live.seasonMoves, live.shortNames)}
            />
          </div>
          <TvTables round={r.number} layout={r.layout} credited={r.credited} names={Object.fromEntries(live.names)} shortNames={Object.fromEntries(live.shortNames)} />
        </main>
      </div>
    );
  }
  return <TvCheckIn orgId={admin.org.id} slug={admin.org.slug} orgName={admin.org.name} sessionId={id} theme={theme} />;
}

async function TvCheckIn({ orgId, slug, orgName, sessionId, theme }: {
  orgId: string; slug: string; orgName: string; sessionId: string; theme: Awaited<ReturnType<typeof getTheme>>;
}) {
  const t = await loadTonight(orgId, sessionId);
  if (!t) notFound();
  const url = await leagueUrl(slug);
  const svg = await QRCode.toString(url, { type: "svg", margin: 1, errorCorrectionLevel: "M" });
  const here = [...t.players, ...t.subs].filter((m) => t.att.get(m.id)?.status === "here").length;

  return (
    <div style={{ minHeight: "100vh", display: "flex", flexDirection: "column" }}>
      <AutoRefresh seconds={8} />
      <ThemeStyle theme={theme} />
      <OrgHeader name={orgName} subtitle={`${t.session.league.name} · ${L.league.sessionName(t.session.number)}`} theme={theme} />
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
