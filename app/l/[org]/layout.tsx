import type { ReactNode } from "react";
import { notFound } from "next/navigation";
import { getOrgBySlug, getTheme } from "@/lib/db";
import { OrgHeader, ThemeStyle } from "@/lib/theme";

export default async function PlayerLayout({ children, params }: { children: ReactNode; params: Promise<{ org: string }> }) {
  const org = await getOrgBySlug((await params).org);
  if (!org) notFound();
  const theme = await getTheme(org.id);
  return (
    <div className="phone">
      <ThemeStyle theme={theme} />
      <OrgHeader name={org.name} theme={theme} />
      {children}
    </div>
  );
}
