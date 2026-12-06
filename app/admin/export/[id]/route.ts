// Standings CSV for one session: /admin/export/<session id>. Admins and Team members (View as club can download too).
import { leagueSessionCsv } from "@/lib/export";
import { getAdmin } from "@/lib/auth";
import { can } from "@/lib/permissions";

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const admin = await getAdmin();
  if (!admin) return new Response("Please sign in.", { status: 401 });
  if (admin.access.state === "locked") return new Response("This club is locked.", { status: 403 });
  if (!can(admin.role, "exportCsv")) return new Response("Not allowed.", { status: 403 });
  const out = await leagueSessionCsv(admin.org.id, (await params).id);
  if (!out) return new Response("Not found.", { status: 404 });
  // The BOM makes Excel read names with accents correctly.
  return new Response("﻿" + out.csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${out.filename}"`,
      "Cache-Control": "no-store",
    },
  });
}
