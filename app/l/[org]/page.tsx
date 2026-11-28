import { notFound } from "next/navigation";
import { Live } from "@/app/components/live";
import { getMember, getOrgBySlug, listMembers } from "@/lib/db";
import { L } from "@/lib/labels";
import { getPlayer } from "@/lib/session";
import { playerSignOut } from "./actions";
import { NamePicker } from "./name-picker";
import { TonightCard } from "./tonight-card";

const initials = (f: string, l: string) => `${f[0] ?? ""}${l[0] ?? ""}`.toUpperCase();

export default async function LeagueLink({ params, searchParams }: {
  params: Promise<{ org: string }>; searchParams: Promise<{ welcome?: string; scored?: string; locked?: string }>;
}) {
  const org = await getOrgBySlug((await params).org);
  if (!org) notFound();
  const { welcome, scored, locked } = await searchParams;
  const me = await getPlayer(org);

  if (me) {
    return (
      <main>
        {welcome && <div className="notice" role="status">You&apos;re all set! Your PIN is saved.</div>}
        {scored && <div className="notice" role="status">✓ {L.score.submitted}</div>}
        {locked && <div className="error" role="alert">{L.timer.locked}</div>}
        <div className="card" style={{ display: "flex", alignItems: "center", gap: 14 }}>
          <div className="avatar lg">{initials(me.first_name, me.last_name)}</div>
          <div style={{ flex: 1 }}>
            <div className="org-sub" style={{ color: "var(--c-muted)" }}>{L.player.signedInAs}</div>
            <div style={{ fontWeight: 800, fontSize: 22 }}>{me.first_name} {me.last_name}</div>
          </div>
        </div>
        <p className="muted" style={{ margin: 0 }}>
          {L.player.signedInNote} (until {new Date(`${org.season_ends_on}T12:00:00`).toLocaleDateString(undefined, { month: "long", day: "numeric", year: "numeric" })})
        </p>
        <Live orgId={org.id} seconds={15} />
        <TonightCard org={org} memberId={me.id} isSub={!!(await getMember(org.id, me.id))?.roles.includes("sub")} />
        <form action={playerSignOut} style={{ marginTop: 24 }}>
          <input type="hidden" name="org" value={org.slug} />
          <button className="btn secondary big">{L.player.notYou} {L.player.signOut}</button>
        </form>
      </main>
    );
  }

  const people = (await listMembers(org.id))
    .filter((m) => m.is_active && (m.roles.includes("player") || m.roles.includes("sub")))
    .map((m) => ({ id: m.id, name: `${m.first_name} ${m.last_name}`.trim(), initials: initials(m.first_name, m.last_name) }));

  return (
    <main>
      <h1>{L.player.pickName}</h1>
      <NamePicker org={org.slug} people={people} />
    </main>
  );
}
