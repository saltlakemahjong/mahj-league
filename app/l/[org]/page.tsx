import { notFound } from "next/navigation";
import { Live } from "@/app/components/live";
import { getMember, getOrgBySlug, listMembers } from "@/lib/db";
import { L } from "@/lib/labels";
import { getPlayer } from "@/lib/auth";
import { NamePicker } from "./name-picker";
import { CurrentSessionCard } from "./current-session-card";

const initials = (f: string, l: string) => `${f[0] ?? ""}${l[0] ?? ""}`.toUpperCase();

/** Signed out: the name picker. Signed in: the My Table tab. */
export default async function LeagueLink({ params, searchParams }: {
  params: Promise<{ org: string }>; searchParams: Promise<{ welcome?: string; locked?: string }>;
}) {
  const org = await getOrgBySlug((await params).org);
  if (!org) notFound();
  const { welcome, locked } = await searchParams;
  const me = await getPlayer(org);

  if (me) {
    return (
      <main>
        <Live orgId={org.id} seconds={15} />
        {welcome && <div className="notice" role="status">You&apos;re all set! Your PIN is saved.</div>}
        {locked && <div className="error" role="alert">{L.timer.locked}</div>}
        <CurrentSessionCard org={org} memberId={me.id} view="table" isSub={!!(await getMember(org.id, me.id))?.roles.includes("sub")} />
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
