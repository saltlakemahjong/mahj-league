import type { ReactNode } from "react";
import { redirect } from "next/navigation";
import { getTheme } from "@/lib/db";
import { L } from "@/lib/labels";
import { getAdmin } from "@/lib/session";
import { EndingBanner, LockedScreen } from "@/app/components/plan-notice";
import { OrgHeader, ThemeStyle } from "@/lib/theme";
import { adminSignOut } from "../actions";
import { AdminNav } from "./nav";

/** Browser tab title and icon come from the club's own settings. */
export async function generateMetadata() {
  const admin = await getAdmin();
  if (!admin) return {};
  const theme = await getTheme(admin.org.id);
  return { title: `${admin.org.name} · ${L.admin.console}`, icons: theme?.favicon_url ? [theme.favicon_url] : undefined };
}

export default async function ConsoleLayout({ children }: { children: ReactNode }) {
  const admin = await getAdmin();
  if (!admin) redirect("/admin/login");
  const theme = await getTheme(admin.org.id);
  return (
    <>
      <ThemeStyle theme={theme} />
      <OrgHeader name={admin.org.name} subtitle={L.admin.console} theme={theme} compact>
        <form action={adminSignOut} className="no-print header-actions">
          <span className="sub">{L.admin.signedInAs} {admin.member.email}</span>
          <button className="btn secondary small">{L.admin.signOut}</button>
        </form>
      </OrgHeader>
      {admin.access.state === "locked" ? (
        // Locked: no viewing (CLAUDE.md "Plans and access"). Only the notice and Sign out.
        <LockedScreen access={admin.access} />
      ) : (
        <>
          <EndingBanner access={admin.access} />
          <div className="console">
            <AdminNav />
            <div className="content">{children}</div>
          </div>
        </>
      )}
    </>
  );
}
