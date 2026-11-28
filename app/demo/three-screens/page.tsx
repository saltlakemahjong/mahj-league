// Demo: the phone, the Admin laptop and the TV side by side, to watch them update together.
// Open /demo/three-screens?session=<session id> while signed in as Admin.
// The phone frame shows whoever is signed in as a player in this browser.
import { redirect } from "next/navigation";
import { openSessions } from "@/lib/db-league";
import { getAdmin } from "@/lib/session";

export default async function ThreeScreens({ searchParams }: { searchParams: Promise<{ session?: string }> }) {
  const admin = await getAdmin();
  if (!admin) redirect("/admin/login");
  if (admin.access.state === "locked") redirect("/admin"); // locked club: no viewing
  const id = (await searchParams).session ?? (await openSessions(admin.org.id)).at(-1)?.id;
  if (!id) return <p style={{ padding: 24 }}>Open a session first.</p>;
  const frame = (src: string, w: number, h: number, scale: number, label: string) => (
    <figure style={{ margin: 0, display: "flex", flexDirection: "column", gap: 8 }}>
      <figcaption style={{ font: "800 14px var(--f-body)", textTransform: "uppercase", letterSpacing: ".08em" }}>{label}</figcaption>
      <div style={{ width: w * scale, height: h * scale, overflow: "hidden", borderRadius: 18, border: "6px solid #1F2933", background: "#fff" }}>
        <iframe src={src} title={label} style={{ width: w, height: h, border: 0, transform: `scale(${scale})`, transformOrigin: "0 0" }} />
      </div>
    </figure>
  );
  return (
    <main style={{ display: "flex", gap: 20, alignItems: "flex-start", padding: 24, flexWrap: "wrap" }}>
      {frame(`/l/${admin.org.slug}`, 375, 812, 0.5, "Phone")}
      {frame(`/admin/sessions/${id}/live`, 1280, 900, 0.36, "Admin laptop")}
      {frame(`/admin/tv/${id}`, 1920, 1080, 0.3, "TV")}
    </main>
  );
}
