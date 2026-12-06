"use server";

// Private TV link: make a new one (the old one stops working).
import { redirect } from "next/navigation";
import { resetTvToken } from "@/lib/db-tv";
import { L } from "@/lib/labels";
import { requireCan } from "@/lib/auth";

export async function resetTvLinkAction() {
  const { org } = await requireCan("resetTvLink");
  const ok = await resetTvToken(org.id);
  redirect(`/admin/qr?${ok ? `tv_done=${encodeURIComponent(L.tvLink.resetDone)}` : "tv_error=1"}#tv`);
}
