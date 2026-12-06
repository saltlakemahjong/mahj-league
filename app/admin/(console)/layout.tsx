import type { ReactNode } from "react";
import { redirect } from "next/navigation";
import { getTheme } from "@/lib/db";
import { L } from "@/lib/labels";
import { getAdmin } from "@/lib/auth";
import { can } from "@/lib/permissions";
import { EndingBanner, LockedScreen, PLAN_BAR_COOKIE } from "@/app/components/plan-notice";
import { cookies } from "next/headers";
import { OrgHeader, ThemeStyle } from "@/lib/theme";
import { adminSignOut } from "../actions";
import { exitViewAsAction } from "../../platform/actions";
import Link from "next/link";
import { getPlatformOwner } from "@/lib/auth";
import { AdminNav } from "./nav";
import { Suspense } from "react";
import { ReadOnlyNotice } from "@/app/components/read-only-notice";
import { Live } from "@/app/components/live";
import { loadOpenLeagueSessions } from "@/lib/admin-shell";
import { SessionBand, TvButton } from "./session-band";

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
  const locked = admin.access.state === "locked";
  const canSeePlan = can(admin.role, "viewPlan");
  // Open sessions drive the session band, the "This session" menu and "Open TV display".
  const leagueSessions = locked ? [] : await loadOpenLeagueSessions(admin.org.id);
  return (
    <>
      <ThemeStyle theme={theme} />
      <OrgHeader name={admin.org.name} subtitle={L.admin.console} theme={theme} compact>
        <form action={adminSignOut} className="no-print header-actions">
          <TvButton leagueSessions={leagueSessions} />
          {isOwner && !admin.viewAs && <Link className="btn link" href="/platform">{L.admin.platformLink}</Link>}
          <span className="sub">{L.admin.signedInAs} {admin.member.email}</span>
          <button className="btn secondary small">{L.admin.signOut}</button>
        </form>
      </OrgHeader>
      {leagueSessions.length > 0 && (
        <>
          <SessionBand leagueSessions={leagueSessions} serverNow={Date.now()} />
          {/* Keeps the band's counts and round status current on every Admin page. */}
          <Live orgId={admin.org.id} seconds={30} />
        </>
      )}
      {admin.viewAs && (
        // Platform Owner support view: exactly what this club's Admins see, read-only.
        <form action={exitViewAsAction} className="row no-print" role="status"
          style={{ alignItems: "center", padding: "10px 28px", background: "#1F2933", color: "#fff", fontWeight: 700 }}>
          <span style={{ flex: 1 }}>{L.platform.viewingAs(admin.org.name)}</span>
          <button className="btn secondary small">{L.platform.exitViewAs}</button>
        </form>
      )}
      {admin.viewAs && <Suspense><ReadOnlyNotice text={L.platform.readOnlyBlocked} /></Suspense>}
      {/* A Team member tried something only Admins can do (lib/auth.ts requireCan / requirePage). */}
      <Suspense><ReadOnlyNotice text={L.admin.notAllowed} param="notallowed" /></Suspense>
      {locked ? (
        // Locked: no viewing (CLAUDE.md "Plans and access"). Only the notice and Sign out.
        // Team members don't see plan details (CLAUDE.md Roles).
        canSeePlan ? <LockedScreen access={admin.access} />
          : <div className="card" role="alert" style={{ maxWidth: 640, margin: "40px auto" }}>{L.plan.teamLocked}</div>
      ) : (
        <>
          {canSeePlan && <EndingBanner access={admin.access} hidden={(await cookies()).has(PLAN_BAR_COOKIE)} />}
          <div className="console">
            <Suspense><AdminNav leagueSessions={leagueSessions} role={admin.role} /></Suspense>
            <div className="content">{children}</div>
          </div>
        </>
      )}
    </>
  );
}
