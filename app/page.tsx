import Link from "next/link";
import { redirect } from "next/navigation";
import { hasAnyOrganization } from "@/lib/db";
import { L } from "@/lib/labels";
import { ThemeStyle } from "@/lib/theme";

// Always check the live database (never a copy saved at build time), so the
// first-run redirect to /setup stops as soon as a club exists.
export const dynamic = "force-dynamic";

export default async function Home() {
  if (!(await hasAnyOrganization())) redirect("/setup");
  return (
    <main style={{ minHeight: "80vh", display: "grid", placeItems: "center", padding: 24 }}>
      <ThemeStyle theme={null} />
      <div className="card stack" style={{ maxWidth: 380, width: "100%", textAlign: "center" }}>
        <h1>{L.product}</h1>
        <Link className="btn" href="/admin/login">{L.admin.signInTitle}</Link>
        <p className="muted" style={{ margin: 0 }}>Players: scan the QR code at your event.</p>
      </div>
    </main>
  );
}
