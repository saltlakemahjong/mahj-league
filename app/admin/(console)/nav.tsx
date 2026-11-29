"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { L } from "@/lib/labels";

const ITEMS = [
  { href: "/admin/roster", label: L.admin.nav.roster, match: ["/admin/roster", "/admin/import"] },
  { href: "/admin/leagues", label: L.admin.nav.leagues, match: ["/admin/leagues", "/admin/seasons", "/admin/sessions"] },
  { href: "/admin/subs", label: L.admin.nav.subs, match: ["/admin/subs"] },
  { href: "/admin/qr", label: L.admin.nav.qr, match: ["/admin/qr"] },
  { href: "/admin/settings", label: L.admin.nav.settings, match: ["/admin/settings"] },
];

export function AdminNav() {
  const path = usePathname();
  return (
    <nav className="side no-print">
      {ITEMS.map((i) => (
        <Link key={i.href} href={i.href} className={i.match.some((m) => path.startsWith(m)) ? "on" : ""}>
          {i.label}
        </Link>
      ))}
    </nav>
  );
}
