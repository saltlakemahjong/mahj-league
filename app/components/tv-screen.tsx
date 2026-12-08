// The TV screen itself, shared by the Admin's TV (/admin/tv/[id]) and the
// private no-login TV link (/tv/[token]). Ported from the prototype's Display screen.
//
// Laid out at 1920×1080 and scaled to fit (tv-stage.tsx):
//   header: logo, "[League] · [Season]", "Session X · [date]", "Round X of Y", timer box
//   body (club's secondary color): standings on the left (session / season top 10),
//     this round's tables on the right, or the check-in QR before tables are posted
//   footer: what "T-" means.
// Every color and font comes from the club's theme. A player's level is never shown here.
import { notFound } from "next/navigation";
import QRCode from "qrcode";
import { AutoRefresh } from "@/app/components/auto-refresh";
import { Live } from "@/app/components/live";
import { RoundClock } from "@/app/components/round-clock";
import { StandingsBoard } from "@/app/components/standings-board";
import { TvStage } from "@/app/components/tv-stage";
import { TvTables } from "@/app/components/tv-tables";
import { boardRows, loadLive } from "@/lib/live";
import { getTheme } from "@/lib/db";
import { roundsFor } from "@/lib/db-league";
import { fmtDate } from "@/lib/format";
import { L } from "@/lib/labels";
import { leagueUrl } from "@/lib/league-url";
import { DEFAULT_THEME, ThemeStyle } from "@/lib/theme";
import { loadCurrentLeagueSession } from "@/lib/current-session";
import type { TimerState } from "@/lib/timer";

type Org = { id: string; slug: string; name: string };
const T = L.tv;
// Longest full name that fits on one line (at the TV's 1920×1080 layout).
const BOARD_MAX = 24;
const TABLE_MAX = 14; // table cards use 30px names (up to 9 tables)
const NOT_STARTED: TimerState = { started_at: null, paused_at: null, paused_seconds: 0, extra_minutes: 0, time_called_at: null };

export async function TvScreen({ org, leagueSessionId, checkinOnly }: { org: Org; leagueSessionId: string; checkinOnly?: boolean }) {
  const [theme, live] = await Promise.all([getTheme(org.id), loadLive(org.id, leagueSessionId)]);
  if (!live) notFound();
  const s = live.leagueSession;
  const r = live.current;
  const posted = !checkinOnly && r?.status === "published";
  const striped = (theme ?? DEFAULT_THEME).header_style === "striped";
  // Full names, unless one is too long for its line: then first name + last initial ("Alicia M.").
  const fit = (max: number) => new Map([...live.names].map(([id, n]) => [id, n.length > max ? (live.shortNames.get(id) ?? n) : n]));

  return (
    <>
      <Live orgId={org.id} seconds={15} />
      {!posted && <AutoRefresh seconds={8} />}
      <ThemeStyle theme={theme} />
      <TvStage>
        <header className={`tv-head${striped ? " striped" : ""}`}>
          {theme?.logo_url
            ? <img src={theme.logo_url} alt="" className="tv-logo" />
            : <div className="tv-logo logo-placeholder" aria-hidden>{initials(org.name)}</div>}
          <div className="tv-head-text">
            <div className="tv-head-sub">{s.league.name} · {s.season.name}</div>
            <h1 className="tv-head-title">{L.league.sessionName(s.number)} · {fmtDate(s.date)}</h1>
          </div>
          <div className="tv-round">
            <div className="tv-caps">{T.round}</div>
            <div className="tv-round-num">{r?.number ?? 1}<span>{T.of(roundsFor(s))}</span></div>
          </div>
          <div className="tv-timer">
            <RoundClock size="tv" timer={r?.timer ?? NOT_STARTED} minutes={live.minutes} serverNow={live.serverNow} />
          </div>
        </header>
        {striped && <div className="scallop tv-scallop" />}

        <main className="tv-body">
          <StandingsBoard
            leagueSessionStandings={boardRows(live.leagueSessionStandings, live.leagueSessionMoves, fit(BOARD_MAX))}
            season={boardRows(live.season, live.seasonMoves, fit(BOARD_MAX))}
            waitingGames={live.waitingGames}
          />
          {posted
            ? <TvTables round={r.number} layout={r.layout} credited={r.credited} names={Object.fromEntries(fit(TABLE_MAX))} shortNames={Object.fromEntries(live.shortNames)} />
            : <TvCheckIn org={org} leagueSessionId={leagueSessionId} />}
        </main>

        {/* Footer strip: the standings put the "T- means tied" note here when someone shown is tied. */}
        <footer className="tv-foot" />
      </TvStage>
    </>
  );
}

/** Right half before tables are posted: the check-in QR, large. */
async function TvCheckIn({ org, leagueSessionId }: { org: Org; leagueSessionId: string }) {
  const t = await loadCurrentLeagueSession(org.id, leagueSessionId);
  if (!t) notFound();
  const url = await leagueUrl(org.slug);
  const svg = await QRCode.toString(url, { type: "svg", margin: 1, errorCorrectionLevel: "M" });
  const here = t.players.filter((m) => t.att.get(m.id)?.status === "here").length;
  const total = t.players.length;

  return (
    <section className="tv-checkin" aria-label={T.scan}>
      <div className="tv-qr" dangerouslySetInnerHTML={{ __html: svg.replace("<svg", '<svg style="width:100%;height:100%;display:block"') }} role="img" aria-label={`QR code for ${url}`} />
      <div className="tv-checkin-text">
        <div className="tv-scan">{T.scan}</div>
        <div className="tv-scan-help">{T.scanHelp}</div>
        <div className="tv-count">{here}<span>{T.of(total)}</span></div>
        <div className="tv-scan-help">{T.checkedIn}</div>
        <div className="tv-bar"><i style={{ width: `${total ? (here / total) * 100 : 0}%` }} /></div>
      </div>
    </section>
  );
}

const initials = (s: string) => s.split(/\s+/).filter((w) => /^[A-Z]/.test(w)).slice(0, 3).map((w) => w[0]).join("");
