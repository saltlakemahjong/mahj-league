import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { getMember, getOrgBySlug, isLocked } from "@/lib/db";
import { L } from "@/lib/labels";
import { getPlayer } from "@/lib/session";
import { enterPin, setPin } from "../../actions";

type ErrKey = keyof typeof L.player.errors;

export default async function PinPage({ params, searchParams }: {
  params: Promise<{ org: string; member: string }>; searchParams: Promise<{ error?: string }>;
}) {
  const p = await params;
  const org = await getOrgBySlug(p.org);
  if (!org) notFound();
  if (await getPlayer(org)) redirect(`/l/${org.slug}`);
  const m = await getMember(org.id, p.member);
  if (!m || !m.is_active) notFound();
  const { error } = await searchParams;
  const errMsg = error && error in L.player.errors ? L.player.errors[error as ErrKey] : isLocked(m) ? L.player.errors.locked : null;
  const firstTime = !m.pin_hash;
  const pinField = (name: string, label: string, autoFocus = false) => (
    <label>{label}
      <input className="pin-input" type="password" name={name} inputMode="numeric" pattern="[0-9]{4}" maxLength={4} minLength={4}
        autoComplete="off" required autoFocus={autoFocus} />
    </label>
  );

  return (
    <main>
      <div className="card" style={{ display: "flex", alignItems: "center", gap: 14 }}>
        <div className="avatar lg">{`${m.first_name[0] ?? ""}${m.last_name[0] ?? ""}`.toUpperCase()}</div>
        <div style={{ flex: 1, fontWeight: 800, fontSize: 22 }}>{m.first_name} {m.last_name}</div>
        <Link href={`/l/${org.slug}`} style={{ fontWeight: 700 }}>{L.player.notYou}</Link>
      </div>

      <form action={firstTime ? setPin : enterPin} className="stack">
        <input type="hidden" name="org" value={org.slug} />
        <input type="hidden" name="member" value={m.id} />
        <h1>{firstTime ? L.player.setPinTitle : L.player.enterPinTitle}</h1>
        {firstTime && <p className="muted" style={{ margin: 0 }}>{L.player.setPinHelp}</p>}
        {errMsg && <div className="error" role="alert">{errMsg}</div>}
        {pinField("pin", L.player.pin, true)}
        {firstTime && pinField("pin2", L.player.confirmPin)}
        <button className="btn big">{firstTime ? L.player.savePin : L.player.signIn}</button>
        {!firstTime && <p className="muted" style={{ margin: 0, textAlign: "center" }}>{L.player.forgot}</p>}
      </form>
    </main>
  );
}
