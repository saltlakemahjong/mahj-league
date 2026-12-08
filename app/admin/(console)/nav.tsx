"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import type { ReactNode } from "react";
import type { OpenLeagueSession } from "@/lib/admin-shell";
import { L } from "@/lib/labels";
import { can, type Permission, type StaffRole } from "@/lib/permissions";

const T = L.admin.thisSession;

/** Which open session the Admin is looking at: the one in the address, else the first open session. */
export function usePickedLeagueSession(leagueSessions: OpenLeagueSession[]): OpenLeagueSession | null {
  const path = usePathname();
  const inPath = path.match(/^\/admin\/sessions\/([^/]+)/)?.[1];
  return leagueSessions.find((n) => n.id === inPath) ?? leagueSessions[0] ?? null;
}

const svg = (d: ReactNode) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>{d}</svg>
);
export const ICONS = {
  checkin: svg(<><path d="M5 12l4 4 10-10" /><path d="M4 20h16" /></>),
  table: svg(<><rect x="4" y="4" width="16" height="16" rx="2" /><path d="M4 12h16M12 4v16" /></>),
  round: svg(<><circle cx="12" cy="13" r="8" /><path d="M12 9v4l2.5 2.5M9 2h6" /></>),
  sub: svg(<><circle cx="9" cy="8" r="3.5" /><path d="M3 20c0-3.3 2.7-6 6-6s6 2.7 6 6" /><path d="M17 8h5M19.5 5.5v5" /></>),
  score: svg(<><path d="M4 20h4L19 9l-4-4L4 16v4z" /><path d="M13 7l4 4" /></>),
  roster: svg(<><circle cx="9" cy="8" r="3.5" /><path d="M3 20c0-3.3 2.7-6 6-6s6 2.7 6 6" /><path d="M16 4.5a3.5 3.5 0 0 1 0 7M18 14.5c2 .8 3 2.8 3 5.5" /></>),
  leagues: svg(<><rect x="3" y="5" width="18" height="16" rx="2" /><path d="M3 10h18M8 3v4M16 3v4" /></>),
  qr: svg(<><rect x="3" y="3" width="7" height="7" rx="1" /><rect x="14" y="3" width="7" height="7" rx="1" /><rect x="3" y="14" width="7" height="7" rx="1" /><path d="M14 14h3v3h-3zM20 14v.01M14 20h.01M17 20h4v-3" /></>),
  settings: svg(<><circle cx="12" cy="12" r="3" /><path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M4.9 19.1L7 17M17 7l2.1-2.1" /></>),
  tv: svg(<><rect x="3" y="4" width="18" height="12" rx="1.5" /><path d="M8 20h8M12 16v4" /></>),
};

// Each item shows only to people allowed to use it (lib/permissions.ts). The pages and actions check again.
const CLUB: (Item & { need: Permission })[] = [
  { href: "/admin/roster", label: L.admin.nav.roster, icon: ICONS.roster, match: ["/admin/roster", "/admin/import"], need: "viewRoster" },
  { href: "/admin/leagues", label: L.admin.nav.leagues, icon: ICONS.leagues, match: ["/admin/leagues", "/admin/seasons", "/admin/sessions"], need: "viewLeagues" },
  { href: "/admin/subs", label: L.admin.nav.subs, icon: ICONS.sub, match: ["/admin/subs"], need: "subRequests" },
  { href: "/admin/qr", label: L.admin.nav.qr, icon: ICONS.qr, match: ["/admin/qr"], need: "viewQr" },
  { href: "/admin/settings", label: L.admin.nav.settings, icon: ICONS.settings, match: ["/admin/settings"], need: "clubSettings" },
];

type Item = { href: string; label: string; icon: ReactNode; match: string[]; count?: number };

/** Side menu: "This session" (while a session is open) above the club menu. */
export function AdminNav({ leagueSessions, role }: { leagueSessions: OpenLeagueSession[]; role: StaffRole }) {
  const path = usePathname();
  const params = useSearchParams();
  // ?session= (older links used ?night=, still read).
  const leagueSessionParam = params.get("session") ?? params.get("night");
  const leagueSession = usePickedLeagueSession(leagueSessions);
  const s = leagueSession ? `/admin/sessions/${leagueSession.id}` : "";
  const currentLeagueSessionItems: Item[] = leagueSession ? [
    { href: `${s}/check-in`, label: T.checkin, icon: ICONS.checkin, match: [`${s}/check-in`] },
    { href: `${s}/seating`, label: T.tables, icon: ICONS.table, match: [`${s}/seating`] },
    { href: `${s}/live`, label: T.round, icon: ICONS.round, match: [`${s}/live`] },
    { href: `/admin/subs?session=${leagueSession.id}`, label: T.subRequests, icon: ICONS.sub, match: leagueSessionParam === leagueSession.id ? ["/admin/subs"] : [], count: leagueSession.subRequests },
    { href: `${s}/scores`, label: T.corrections, icon: ICONS.score, match: [`${s}/scores`], count: leagueSession.disputes },
  ] : [];
  const on = (i: Item) => i.match.some((m) => path.startsWith(m));
  // Club "Subs" is the full page; this session's filtered view (?session=) belongs to "Sub requests".
  const clubOn = (i: Item) => on(i) && !(i.href === "/admin/subs" && leagueSessionParam);
  // One highlight only: a "This session" page wins over the matching club page (e.g. Subs).
  const currentLeagueSessionOn = currentLeagueSessionItems.find(on);

  const link = (i: Item, active: boolean) => (
    <Link key={i.href + i.label} href={i.href} className={active ? "on" : ""} aria-current={active ? "page" : undefined}>
      {i.icon}{i.label}
      {!!i.count && <span className="cnt" aria-label={`${i.count}`}>{i.count}</span>}
    </Link>
  );

  return (
    <nav className="side no-print" aria-label={L.admin.console}>
      {leagueSession && (
        <div className="side-group">
          <div className="side-head lbl">{T.menu}</div>
          {currentLeagueSessionItems.map((i) => link(i, i === currentLeagueSessionOn))}
        </div>
      )}
      <div className="side-group">
        {leagueSession && <div className="side-head lbl">{T.club}</div>}
        {CLUB.filter((i) => can(role, i.need)).map((i) => link(i, !currentLeagueSessionOn && clubOn(i)))}
      </div>
    </nav>
  );
}
