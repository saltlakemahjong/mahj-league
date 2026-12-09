import { redirect } from "next/navigation";
import { hasAnyOrganization } from "@/lib/db";
import { FIRST_ORG } from "@/lib/first-org";
import { L } from "@/lib/labels";
import { ThemeStyle } from "@/lib/theme";
import { runSetup } from "./actions";

const ERRORS: Record<string, string> = {
  missing: "First name and email are required.",
  short: "Password must be at least 10 characters.",
  mismatch: "Those passwords don't match.",
};

// One-time page: creates the first club and its Owner login. Turns itself off
// as soon as one organization exists. Always check the live database, never a
// copy saved at build time.
export const dynamic = "force-dynamic";

export default async function Setup({ searchParams }: { searchParams: Promise<{ error?: string; msg?: string }> }) {
  if (await hasAnyOrganization()) redirect("/admin/login");
  const { error, msg } = await searchParams;
  return (
    <main style={{ minHeight: "90vh", display: "grid", placeItems: "center", padding: 24 }}>
      <ThemeStyle theme={null} />
      <form action={runSetup} className="card stack" style={{ width: "100%", maxWidth: 460 }}>
        <div>
          <div className="org-sub">{L.product} · first-time setup</div>
          <h1>Create your Admin login</h1>
          <p className="muted" style={{ margin: "6px 0 0" }}>
            This sets up <b>{FIRST_ORG.org.name}</b> and makes you its Owner. This page turns off once it&apos;s done.
          </p>
        </div>
        {error && <div className="error" role="alert">{ERRORS[error] ?? msg ?? "Something went wrong."}</div>}
        <div className="row">
          <label>First name<input name="first_name" required autoComplete="given-name" /></label>
          <label>Last name<input name="last_name" autoComplete="family-name" /></label>
        </div>
        <label>{L.admin.email}<input type="email" name="email" required autoComplete="username" /></label>
        <label>{L.admin.password} (10+ characters)<input type="password" name="password" required minLength={10} autoComplete="new-password" /></label>
        <label>Type it again<input type="password" name="password2" required minLength={10} autoComplete="new-password" /></label>
        <button className="btn">Create login</button>
      </form>
    </main>
  );
}
