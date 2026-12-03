import { notFound, redirect } from "next/navigation";
import { getMember, getOrgBySlug } from "@/lib/db";
import { L } from "@/lib/labels";
import { getPlayer, seasonExpiry } from "@/lib/session";
import { playerSignOut } from "../actions";
import { changePinAction, saveProfileAction } from "./actions";

const P = L.profile;
const pinField = { inputMode: "numeric", pattern: "\\d{4}", maxLength: 4, required: true, autoComplete: "off", className: "pin-input", type: "password" } as const;

/** Profile tab: edit my info, change my PIN, sign out of this phone. */
export default async function ProfileTab({ params, searchParams }: {
  params: Promise<{ org: string }>; searchParams: Promise<{ saved?: string; error?: string; pinSaved?: string; pinError?: string }>;
}) {
  const org = await getOrgBySlug((await params).org);
  if (!org) notFound();
  const player = await getPlayer(org);
  if (!player) redirect(`/l/${org.slug}`);
  const me = (await getMember(org.id, player.id))!;
  const sp = await searchParams;
  const pinError = sp.pinError ? (P.errors[sp.pinError] ?? L.player.errors[sp.pinError as keyof typeof L.player.errors] ?? P.errors.wrongPin) : null;
  const until = seasonExpiry(org).toLocaleDateString(undefined, { month: "long", day: "numeric", year: "numeric" });
  const hidden = <input type="hidden" name="org" value={org.slug} />;

  return (
    <main>
      <div className="card" style={{ display: "flex", alignItems: "center", gap: 14 }}>
        <div className="avatar lg">{`${me.first_name[0] ?? ""}${me.last_name[0] ?? ""}`.toUpperCase()}</div>
        <div style={{ flex: 1 }}>
          <div className="org-sub" style={{ color: "var(--c-muted)" }}>{L.player.signedInAs}</div>
          <div style={{ fontWeight: 800, fontSize: 22 }}>{me.first_name} {me.last_name}</div>
        </div>
      </div>

      <form action={saveProfileAction} className="card stack">
        {hidden}
        <div>
          <h2>{P.info}</h2>
          <p className="sub" style={{ margin: "4px 0 0" }}>{P.infoHelp}</p>
        </div>
        {sp.saved && <div className="notice" role="status">✓ {P.saved}</div>}
        {sp.error && <div className="error" role="alert">{P.errors[sp.error] ?? P.errors.name}</div>}
        <label>{P.firstName}<input name="first_name" defaultValue={me.first_name} required maxLength={60} autoComplete="given-name" /></label>
        <label>{P.lastName}<input name="last_name" defaultValue={me.last_name} maxLength={60} autoComplete="family-name" /></label>
        <label>{P.email}<input name="email" type="email" defaultValue={me.email ?? ""} autoComplete="email" /></label>
        <label>{P.phone}<input name="phone" type="tel" defaultValue={me.phone ?? ""} autoComplete="tel" /></label>
        <button className="btn big">{P.save}</button>
      </form>

      <form id="pin" action={changePinAction} className="card stack">
        {hidden}
        <h2>{P.changePin}</h2>
        {sp.pinSaved && <div className="notice" role="status">✓ {P.pinSaved}</div>}
        {pinError && <div className="error" role="alert">{pinError}</div>}
        <label>{P.currentPin}<input name="current" {...pinField} /></label>
        <label>{P.newPin}<input name="pin" {...pinField} /></label>
        <label>{P.newPin2}<input name="pin2" {...pinField} /></label>
        <button className="btn secondary big">{P.savePin}</button>
      </form>

      <form action={playerSignOut} className="stack" style={{ gap: 8 }}>
        {hidden}
        <p className="sub" style={{ margin: 0 }}>{P.signedInUntil(until)}</p>
        <button className="btn secondary big">{L.player.notYou} {L.player.signOut}</button>
      </form>
    </main>
  );
}
