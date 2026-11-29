import type { ReactNode } from "react";
import { notFound, redirect } from "next/navigation";
import { L } from "@/lib/labels";
import { authClient } from "@/lib/supabase";
import { getPlatformOwner } from "@/lib/session";
import { ThemeStyle } from "@/lib/theme";
import { adminSignOut } from "../admin/actions";

export const metadata = { title: `${L.product} · ${L.platform.title}` };

/** Platform Owner console. Uses the product's own neutral look, never a club's branding. */
export default async function PlatformLayout({ children }: { children: ReactNode }) {
  const owner = await getPlatformOwner();
  if (!owner) {
    const { data } = await (await authClient()).auth.getUser();
    if (!data.user) redirect("/admin/login");
    notFound(); // signed in, but not a Platform Owner: don't reveal this page exists
  }
  return (
    <>
      <ThemeStyle theme={null} />
      <header className="org-header">
        <div className="org-header-inner" style={{ padding: "12px 28px" }}>
          <div>
            <div className="org-name">{L.product}</div>
            <div className="org-sub">{L.platform.title}</div>
          </div>
          <form action={adminSignOut} className="header-actions">
            <span className="sub">{L.admin.signedInAs} {owner.email}</span>
            <button className="btn secondary small">{L.admin.signOut}</button>
          </form>
        </div>
      </header>
      <main className="stack" style={{ padding: "24px 28px", maxWidth: 1200, margin: "0 auto" }}>{children}</main>
    </>
  );
}
