import type { ReactNode } from "react";
import { redirect } from "next/navigation";
import { getTheme } from "@/lib/db";
import { L } from "@/lib/labels";
import { getAdmin } from "@/lib/session";
import { OrgHeader, ThemeStyle } from "@/lib/theme";
import { adminSignOut } from "../actions";
import { AdminNav } from "./nav";

export default async function ConsoleLayout({ children }: { children: ReactNode }) {
  const admin = await getAdmin();
  if (!admin) redirect("/admin/login");
  const theme = await getTheme(admin.org.id);
  return (
    <>
      <ThemeStyle theme={theme} />
      <OrgHeader name={admin.org.name} subtitle={L.admin.console} theme={theme} compact>
        <form action={adminSignOut} className="no-print header-actions">
          <span className="sub">{admin.member.email}</span>
          <button className="btn secondary small">{L.admin.signOut}</button>
        </form>
      </OrgHeader>
      <div className="console">
        <AdminNav />
        <div className="content">{children}</div>
      </div>
    </>
  );
}
