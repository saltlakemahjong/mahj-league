import type { ReactNode } from "react";
import { notFound } from "next/navigation";
import { getOrgBySlug, getTheme } from "@/lib/db";
import { PlayersLocked } from "@/app/components/plan-notice";
import { clubAccess, getPlayer } from "@/lib/session";
import { OrgHeader, ThemeStyle } from "@/lib/theme";
import { PlayerNav } from "./player-nav";

/** Browser tab title and icon come from the club's own settings. */
export async function generateMetadata({ params }: { params: Promise<{ org: string }> }) {
  const org = await getOrgBySlug((await params).org);
  if (!org) return {};
  const theme = await getTheme(org.id);
  return { title: org.name, icons: theme?.favicon_url ? [theme.favicon_url] : undefined };
}

export default async function PlayerLayout({ children, params }: { children: ReactNode; params: Promise<{ org: string }> }) {
  const org = await getOrgBySlug((await params).org);
  if (!org) notFound();
  const theme = await getTheme(org.id);
  const locked = clubAccess(org).state === "locked";
  // getPlayer is null while locked, so the bar only shows to a signed-in player.
  const signedIn = !locked && !!(await getPlayer(org));
  return (
    <div className={`phone ${signedIn ? "has-tabbar" : ""}`}>
      <ThemeStyle theme={theme} />
      <OrgHeader name={org.name} email={org.contact_email} theme={theme} />
      {locked ? <PlayersLocked club={org.name} email={org.contact_email} /> : children}
      {signedIn && <PlayerNav org={org.slug} />}
    </div>
  );
}
