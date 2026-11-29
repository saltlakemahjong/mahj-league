import { redirect } from "next/navigation";
import { L } from "@/lib/labels";
import { getAdmin, getPlatformOwner } from "@/lib/session";
import { ThemeStyle } from "@/lib/theme";
import { adminSignIn } from "../actions";

export default async function AdminLogin({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  if (await getAdmin()) redirect("/admin/roster");
  if (await getPlatformOwner()) redirect("/platform");
  const { error } = await searchParams;
  return (
    <main style={{ minHeight: "80vh", display: "grid", placeItems: "center", padding: 24 }}>
      <ThemeStyle theme={null} />
      <form action={adminSignIn} className="card stack" style={{ width: "100%", maxWidth: 400 }}>
        <div>
          <div className="org-sub">{L.product}</div>
          <h1>{L.admin.signInTitle}</h1>
        </div>
        {error && <div className="error" role="alert">{error === "notadmin" ? L.admin.notAdmin : L.admin.badLogin}</div>}
        <label>{L.admin.email}<input type="email" name="email" autoComplete="username" required autoFocus /></label>
        <label>{L.admin.password}<input type="password" name="password" autoComplete="current-password" required /></label>
        <button className="btn">{L.admin.signIn}</button>
      </form>
    </main>
  );
}
