import { notFound, redirect } from "next/navigation";
import { Live } from "@/app/components/live";
import { getOrgBySlug, listMembers } from "@/lib/db";
import { subsReady } from "@/lib/db-subs";
import { L } from "@/lib/labels";
import { getPlayer } from "@/lib/session";
import { SubsCard } from "../subs-card";

/** Sub tab: players ask for a sub; subs mark the nights they can play. */
export default async function SubTab({ params, searchParams }: {
  params: Promise<{ org: string }>; searchParams: Promise<{ subSent?: string; subCancelled?: string; subError?: string }>;
}) {
  const org = await getOrgBySlug((await params).org);
  if (!org) notFound();
  const player = await getPlayer(org);
  if (!player) redirect(`/l/${org.slug}`);
  const sp = await searchParams;
  const members = await listMembers(org.id);
  const me = members.find((m) => m.id === player.id);
  return (
    <main>
      <Live orgId={org.id} seconds={15} />
      <h1>{L.player.tabs.sub}</h1>
      {!(await subsReady(org.id)) ? <div className="notice">{L.player.subsNotReady}</div>
        : me && <SubsCard org={org} me={me} members={members} flash={{ sent: !!sp.subSent, cancelled: !!sp.subCancelled, error: sp.subError }} />}
    </main>
  );
}
