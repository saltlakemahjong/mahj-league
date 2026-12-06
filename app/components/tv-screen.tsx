// The TV screen itself, shared by the Admin's TV (/admin/tv/[id]) and the
// private no-login TV link (/tv/[token]). Before tables are posted (or with
// view "checkin") it shows the check-in QR. Once a round is on phones it shows
// the round timer, the standings and the tables.
import { notFound } from "next/navigation";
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
import { OrgHeader, ThemeStyle } from "@/lib/theme";
import { loadCurrentLeagueSession } from "@/lib/current-session";

type Org = { id: string; slug: string; name: string };

export async function TvScreen({ org, leagueSessionId: leagueSessionId, checkinOnly }: { org: Org; leagueSessionId: string; checkinOnly?: boolean }) {
  const theme = await getTheme(org.id);
  const live = checkinOnly ? null : await loadLive(org.id, leagueSessionId);
  if (live?.current?.status === "published") {
    const r = live.current;
    return (
      <div className="tv">
        <Live orgId={org.id} seconds={15} />
        <ThemeStyle theme={theme} />
        <OrgHeader name={org.name} subtitle={`${live.league.name} · ${L.league.sessionName(live.leagueSession.number)}`} theme={theme} />
        <main className="tv-live with-tables">
          <div className="tv-left">
            <RoundClock size="tv" timer={r.timer} minutes={live.minutes} serverNow={live.serverNow} label={L.seating.round(r.number)} />
            <StandingsBoard
              leagueSessionStandings={boardRows(live.leagueSessionStandings, live.leagueSessionMoves, live.shortNames)} waitingGames={live.waitingGames}
              season={boardRows(live.season, live.seasonMoves, live.shortNames)}
            />
          </div>
          <TvTables round={r.number} layout={r.layout} credited={r.credited} names={Object.fromEntries(live.names)} shortNames={Object.fromEntries(live.shortNames)} />
        </main>
      </div>
    );
  }
  return <TvCheckIn org={org} leagueSessionId={leagueSessionId} theme={theme} />;
}

async function TvCheckIn({ org, leagueSessionId: leagueSessionId, theme }: { org: Org; leagueSessionId: string; theme: Awaited<ReturnType<typeof getTheme>> }) {
  const t = await loadCurrentLeagueSession(org.id, leagueSessionId);
  if (!t) notFound();
  const url = await leagueUrl(org.slug);
  const svg = await QRCode.toString(url, { type: "svg", margin: 1, errorCorrectionLevel: "M" });
  const here = [...t.players, ...t.subs].filter((m) => t.att.get(m.id)?.status === "here").length;

  return (
    <div style={{ minHeight: "100vh", display: "flex", flexDirection: "column" }}>
      <AutoRefresh seconds={8} />
      <ThemeStyle theme={theme} />
      <OrgHeader name={org.name} subtitle={`${t.leagueSession.league.name} · ${L.league.sessionName(t.leagueSession.number)}`} theme={theme} />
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
