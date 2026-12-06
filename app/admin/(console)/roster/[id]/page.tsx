import Link from "next/link";
import { notFound } from "next/navigation";
import { getMember, isLocked } from "@/lib/db";
import { L } from "@/lib/labels";
import { requirePage } from "@/lib/auth";
import { can } from "@/lib/permissions";
import { removePlayer, resetPin, savePlayer } from "../../../actions";
import { listLevels } from "@/lib/db-levels";
import { LevelSelect } from "../level-select";

export default async function EditPlayer({ params, searchParams }: {
  params: Promise<{ id: string }>; searchParams: Promise<{ error?: string; pinReset?: string }>;
}) {
  const admin = await requirePage("editPlayers");
  const { id } = await params;
  const sp = await searchParams;
  const [m, levels] = await Promise.all([getMember(admin.org.id, id), listLevels(admin.org.id)]);
  if (!m) notFound();
  const isAdminLogin = !!m.auth_user_id;
  // A Team member can't change someone who signs in to the Admin console.
  const canEdit = !(admin.role === "team" && isAdminLogin);

  return (
    <>
      <Link href="/admin/roster">← {L.roster.back}</Link>
      <h1>{m.first_name} {m.last_name}</h1>
      {sp.pinReset && <div className="notice" role="status">PIN reset. They&apos;ll choose a new one next time they scan the QR code.</div>}

      {!canEdit && <div className="notice">{L.roster.loginOnlyAdmins}</div>}
      {canEdit && <form action={savePlayer} className="card stack" style={{ maxWidth: 640 }}>
        <input type="hidden" name="id" value={m.id} />
        <div className="row">
          <label>{L.roster.firstName}<input name="first_name" defaultValue={m.first_name} required /></label>
          <label>{L.roster.lastName}<input name="last_name" defaultValue={m.last_name} /></label>
        </div>
        <div className="row">
          <label>{L.roster.phone}<input type="tel" name="phone" defaultValue={m.phone ?? ""} /></label>
          <label>{L.roster.email}<input type="email" name="email" defaultValue={m.email ?? ""} /></label>
        </div>
        <fieldset style={{ border: 0, padding: 0, margin: 0, display: "flex", gap: 20 }}>
          <legend style={{ fontWeight: 700, fontSize: 14, marginBottom: 6 }}>{L.roster.role}</legend>
          {(["player", "sub"] as const).map((r) => (
            <label key={r} style={{ flexDirection: "row", alignItems: "center" }}>
              <input type="checkbox" name={`role_${r}`} defaultChecked={m.roles.includes(r)} /> {L.roles[r]}
            </label>
          ))}
          {m.roles.filter((r) => r === "admin" || r === "owner" || r === "team").map((r) => <span key={r} className="pill">{L.roles[r]}</span>)}
        </fieldset>
        <LevelSelect levels={levels} value={m.level_id} />
        <div><button className="btn">{L.roster.save}</button></div>
      </form>}

      <div className="card stack" style={{ maxWidth: 640 }}>
        <h2>{L.roster.pin}</h2>
        <p style={{ margin: 0 }}>
          {isLocked(m) ? L.roster.pinLocked : m.pin_hash ? `${L.roster.pinSet} on ${new Date(m.pin_set_at!).toLocaleDateString()}.` : L.roster.pinNotSet + "."}
        </p>
        <form action={resetPin}>
          <input type="hidden" name="id" value={m.id} />
          <input type="hidden" name="back" value={`/admin/roster/${m.id}`} />
          <button className="btn secondary">{L.roster.resetPin} and sign out their phone</button>
        </form>
      </div>

      {!isAdminLogin && can(admin.role, "deletePlayers") && (
        <form action={removePlayer} className="card stack" style={{ maxWidth: 640 }}>
          <input type="hidden" name="id" value={m.id} />
          <h2>{L.roster.delete}</h2>
          {sp.error === "confirm" && <div className="error" role="alert">Tick the box to confirm.</div>}
          {sp.error === "history" && <div className="error" role="alert">This player has scores or score history on record, so they can&apos;t be deleted. Their games would lose a seat.</div>}
          <label style={{ flexDirection: "row", alignItems: "center" }}>
            <input type="checkbox" name="confirm" value="yes" /> {L.roster.deleteConfirm}
          </label>
          <div><button className="btn danger">{L.roster.delete}</button></div>
        </form>
      )}
    </>
  );
}
