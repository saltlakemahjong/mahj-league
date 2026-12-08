// Private TV link: /tv/<token>. Shows the TV screen with no login, so any laptop
// or smart TV can show it. View only. The token is the club's (lib/db-tv.ts);
// an Admin can make a new one, which stops this one working.
// It picks the current session by itself (lib/tv.ts), so the same link works every week.
import Link from "next/link";
import { AutoRefresh } from "@/app/components/auto-refresh";
import { Live } from "@/app/components/live";
import { TvScreen } from "@/app/components/tv-screen";
import { getTheme } from "@/lib/db";
import { openSessions } from "@/lib/db-league";
import { getOrgByTvToken } from "@/lib/db-tv";
import { fmtDate } from "@/lib/format";
import { L } from "@/lib/labels";
import { clubAccess } from "@/lib/auth";
import { OrgHeader, ThemeStyle } from "@/lib/theme";
import { chooseLeagueSession } from "@/lib/tv";

const T = L.tvLink;

// Keep the secret link out of search engines and out of other sites' logs.
export const metadata = { robots: { index: false, follow: false }, referrer: "no-referrer" as const };
export const dynamic = "force-dynamic";

export default async function PrivateTv({ params, searchParams }: {
  params: Promise<{ token: string }>; searchParams: Promise<{ session?: string; /** older TV links */ night?: string }>;
}) {
  const org = await getOrgByTvToken((await params).token);
  if (!org) return <Message title={T.wrong} help={T.wrongHelp} />;
  if (clubAccess(org).state === "locked") return <Message title={T.paused} />;

  const sp = await searchParams;
  const choice = chooseLeagueSession(await openSessions(org.id), sp.session ?? sp.night);
  if (choice.kind === "show") return <TvScreen org={org} leagueSessionId={choice.leagueSession.id} />;

  const theme = await getTheme(org.id);
  return (
    <div style={{ minHeight: "100vh", display: "flex", flexDirection: "column" }}>
      <Live orgId={org.id} seconds={20} />
      <AutoRefresh seconds={30} />
      <ThemeStyle theme={theme} />
      <OrgHeader name={org.name} theme={theme} />
      <main style={{ flex: 1, display: "grid", placeItems: "center", textAlign: "center", padding: 32 }}>
        {choice.kind === "pick" ? (
          <div className="stack" style={{ alignItems: "center", gap: 24 }}>
            <h1 style={{ fontSize: 48 }}>{T.pick}</h1>
            {choice.leagueSessions.map((n) => (
              <Link key={n.id} href={`?session=${n.id}`} className="btn" style={{ fontSize: 32, padding: "20px 40px" }}>
                {n.league.name} · {L.league.sessionName(n.number)} · {fmtDate(n.date)}
              </Link>
            ))}
          </div>
        ) : (
          <div className="stack" style={{ alignItems: "center", gap: 16 }}>
            <h1 style={{ fontSize: 48 }}>{T.waiting}</h1>
            <p style={{ fontSize: 24 }} className="muted">{T.waitingHelp}</p>
          </div>
        )}
      </main>
    </div>
  );
}

function Message({ title, help }: { title: string; help?: string }) {
  return (
    <main style={{ minHeight: "100vh", display: "grid", placeItems: "center", textAlign: "center", padding: 32 }}>
      <div className="stack" style={{ alignItems: "center", gap: 16 }}>
        <h1 style={{ fontSize: 44 }}>{title}</h1>
        {help && <p style={{ fontSize: 22 }} className="muted">{help}</p>}
      </div>
    </main>
  );
}
