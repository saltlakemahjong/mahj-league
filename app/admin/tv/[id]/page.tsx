// Full-screen TV screen (opened from the Admin laptop). The screen itself is
// app/components/tv-screen.tsx, shared with the private no-login TV link (/tv/[token]).
import { redirect } from "next/navigation";
import { TvScreen } from "@/app/components/tv-screen";
import { getAdmin } from "@/lib/auth";

export default async function AdminTv({ params, searchParams }: {
  params: Promise<{ id: string }>; searchParams: Promise<{ view?: string }>;
}) {
  const admin = await getAdmin();
  if (!admin) redirect("/admin/login");
  if (admin.access.state === "locked") redirect("/admin"); // locked club: no viewing
  return <TvScreen org={admin.org} leagueSessionId={(await params).id} checkinOnly={(await searchParams).view === "checkin"} />;
}
