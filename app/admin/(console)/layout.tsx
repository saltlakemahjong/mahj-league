import type { ReactNode } from "react";
import { redirect } from "next/navigation";
import { getTheme } from "@/lib/db";
import { L } from "@/lib/labels";
import { getAdmin } from "@/lib/session";
import { EndingBanner, LockedScreen } from "@/app/components/plan-notice";
import { OrgHeader, ThemeStyle } from "@/lib/theme";
import { adminSignOut } from "../actions";
import { exitViewAsAction } from "../../platform/actions";
import Link from "next/link";
import { getPlatformOwner } from "@/lib/session";
import { AdminNav } from "./nav";
import { Suspense } from "react";
import { ReadOnlyNotice } from "@/app/components/read-only-notice";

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
  const isOwner = !admin.viewAs && !!(await getPlatformOwner());
  return (
    <>
      <ThemeStyle theme={theme} />
      <OrgHeader name={admin.org.name} subtitle={L.admin.console} theme={theme} compact>
        <form action={adminSignOut} className="no-print header-actions">
          {isOwner && !admin.viewAs && <Link className="btn link" href="/platform">{L.admin.platformLink}</Link>}
          <span className="sub">{L.admin.signedInAs} {admin.member.email}</span>
          <button className="btn secondary small">{L.admin.signOut}</button>
        </form>
      </OrgHeader>
      {admin.viewAs && (
        // Platform Owner support view: exactly what this club's Admins see, read-only.
        <form action={exitViewAsAction} className="row no-print" role="status"
          style={{ alignItems: "center", padding: "10px 28px", background: "#1F2933", color: "#fff", fontWeight: 700 }}>
          <span style={{ flex: 1 }}>{L.platform.viewingAs(admin.org.name)}</span>
          <button className="btn secondary small">{L.platform.exitViewAs}</button>
        </form>
      )}
      {admin.viewAs && <Suspense><ReadOnlyNotice text={L.platform.readOnlyBlocked} /></Suspense>}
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
