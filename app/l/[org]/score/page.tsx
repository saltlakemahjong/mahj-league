import { notFound, redirect } from "next/navigation";
import { Live } from "@/app/components/live";
import { getMember, getOrgBySlug } from "@/lib/db";
import { L } from "@/lib/labels";
import { getPlayer } from "@/lib/auth";
import { CurrentSessionCard } from "../current-session-card";

/** Score tab: the games at my table, Confirm / Flag, and East's "Enter score". */
export default async function ScoreTab({ params, searchParams }: {
  params: Promise<{ org: string }>; searchParams: Promise<{ scored?: string; locked?: string }>;
}) {
  const org = await getOrgBySlug((await params).org);
  if (!org) notFound();
  const me = await getPlayer(org);
  if (!me) redirect(`/l/${org.slug}`);
  const { scored, locked } = await searchParams;
  return (
    <main>
      <Live orgId={org.id} seconds={15} />
      <h1>{L.player.tabs.score}</h1>
      {scored && <div className="notice" role="status">✓ {L.score.submitted}</div>}
      {locked && <div className="error" role="alert">{L.timer.locked}</div>}
      <CurrentSessionCard org={org} memberId={me.id} view="score" isSub={!!(await getMember(org.id, me.id))?.roles.includes("sub")} />
    </main>
  );
}
