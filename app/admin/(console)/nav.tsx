"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import type { ReactNode } from "react";
import type { OpenNight } from "@/lib/admin-shell";
import { L } from "@/lib/labels";

const T = L.admin.tonight;

/** Which open night the Admin is looking at: the one in the address, else the first open night. */
export function usePickedNight(nights: OpenNight[]): OpenNight | null {
  const path = usePathname();
  const inPath = path.match(/^\/admin\/sessions\/([^/]+)/)?.[1];
  return nights.find((n) => n.id === inPath) ?? nights[0] ?? null;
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

const CLUB = [
  { href: "/admin/roster", label: L.admin.nav.roster, icon: ICONS.roster, match: ["/admin/roster", "/admin/import"] },
  { href: "/admin/leagues", label: L.admin.nav.leagues, icon: ICONS.leagues, match: ["/admin/leagues", "/admin/seasons", "/admin/sessions"] },
  { href: "/admin/subs", label: L.admin.nav.subs, icon: ICONS.sub, match: ["/admin/subs"] },
  { href: "/admin/qr", label: L.admin.nav.qr, icon: ICONS.qr, match: ["/admin/qr"] },
  { href: "/admin/settings", label: L.admin.nav.settings, icon: ICONS.settings, match: ["/admin/settings"] },
];

type Item = { href: string; label: string; icon: ReactNode; match: string[]; count?: number };

/** Side menu: "Tonight" (while a night is open) above the club menu. */
export function AdminNav({ nights }: { nights: OpenNight[] }) {
  const path = usePathname();
  const nightParam = useSearchParams().get("night");
  const night = usePickedNight(nights);
  const s = night ? `/admin/sessions/${night.id}` : "";
  const tonight: Item[] = night ? [
    { href: `${s}/check-in`, label: T.checkin, icon: ICONS.checkin, match: [`${s}/check-in`] },
    { href: `${s}/seating`, label: T.tables, icon: ICONS.table, match: [`${s}/seating`] },
    { href: `${s}/live`, label: T.round, icon: ICONS.round, match: [`${s}/live`] },
    { href: `/admin/subs?night=${night.id}`, label: T.subRequests, icon: ICONS.sub, match: nightParam === night.id ? ["/admin/subs"] : [], count: night.subRequests },
    { href: `${s}/scores`, label: T.corrections, icon: ICONS.score, match: [`${s}/scores`], count: night.disputes },
  ] : [];
  const on = (i: Item) => i.match.some((m) => path.startsWith(m));
  // Club "Subs" is the full page; tonight's filtered view (?night=) belongs to "Sub requests".
  const clubOn = (i: Item) => on(i) && !(i.href === "/admin/subs" && nightParam);
  // One highlight only: a Tonight page wins over the matching club page (e.g. Subs).
  const tonightOn = tonight.find(on);

  const link = (i: Item, active: boolean) => (
    <Link key={i.href + i.label} href={i.href} className={active ? "on" : ""} aria-current={active ? "page" : undefined}>
      {i.icon}{i.label}
      {!!i.count && <span className="cnt" aria-label={`${i.count}`}>{i.count}</span>}
    </Link>
  );

  return (
    <nav className="side no-print" aria-label={L.admin.console}>
      {night && (
        <div className="side-group">
          <div className="side-head lbl">{T.menu}</div>
          {tonight.map((i) => link(i, i === tonightOn))}
        </div>
      )}
      <div className="side-group">
        {night && <div className="side-head lbl">{T.club}</div>}
        {CLUB.map((i) => link(i, !tonightOn && clubOn(i)))}
      </div>
    </nav>
  );
}
