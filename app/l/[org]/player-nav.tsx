"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { L } from "@/lib/labels";

const T = L.player.tabs;
const svg = { width: 24, height: 24, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 2, strokeLinecap: "round", strokeLinejoin: "round", "aria-hidden": true } as const;

const ICONS = {
  table: <svg {...svg}><rect x="4" y="4" width="16" height="16" rx="2" /><path d="M4 12h16M12 4v16" /></svg>,
  score: <svg {...svg}><path d="M4 20h4L19 9l-4-4L4 16v4z" /><path d="M13 7l4 4" /></svg>,
  standings: <svg {...svg}><path d="M5 20V11M12 20V4M19 20v-6" /></svg>,
  sub: <svg {...svg}><circle cx="9" cy="8" r="3.5" /><path d="M3 20c0-3.3 2.7-6 6-6s6 2.7 6 6" /><path d="M17 8h5M19.5 5.5v5" /></svg>,
  profile: <svg {...svg}><circle cx="12" cy="8" r="4" /><path d="M4 21c0-4.4 3.6-8 8-8s8 3.6 8 8" /></svg>,
};

/** Phone bottom bar: My Table, Score, Standings, Sub, Profile. */
export function PlayerNav({ org }: { org: string }) {
  const path = usePathname();
  const base = `/l/${org}`;
  const items = [
    { key: "table", href: base, on: path === base },
    { key: "score", href: `${base}/score`, on: path.startsWith(`${base}/score`) },
    { key: "standings", href: `${base}/standings`, on: path.startsWith(`${base}/standings`) },
    { key: "sub", href: `${base}/sub`, on: path.startsWith(`${base}/sub`) },
    { key: "profile", href: `${base}/profile`, on: path.startsWith(`${base}/profile`) },
  ] as const;
  // The name picker and PIN screens have no bar.
  if (path.startsWith(`${base}/pin`)) return null;
  return (
    <nav className="tabbar" aria-label="Main">
      {items.map((i) => (
        <Link key={i.key} href={i.href} className={i.on ? "on" : ""} aria-current={i.on ? "page" : undefined}>
          {ICONS[i.key]}{T[i.key]}
        </Link>
      ))}
    </nav>
  );
}
