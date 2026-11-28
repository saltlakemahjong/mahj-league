// Tells every open screen of a club (phones, Admin, TV) "something changed, re-read".
// Uses Supabase Realtime broadcast. The message carries no data at all: each screen
// re-reads from the server, which checks who is allowed to see what.
// If this ever fails, screens still catch up on their own every few seconds.
import "server-only";
import { supabaseUrl } from "./supabase";

export const liveTopic = (orgId: string) => `live-${orgId}`;

export async function pingLive(orgId: string): Promise<void> {
  const key = process.env.SUPABASE_SECRET_KEY;
  if (!key) return;
  try {
    await fetch(`${supabaseUrl()}/realtime/v1/api/broadcast`, {
      method: "POST",
      headers: { apikey: key, "Content-Type": "application/json" },
      body: JSON.stringify({ messages: [{ topic: liveTopic(orgId), event: "changed", payload: {} }] }),
      signal: AbortSignal.timeout(1500),
    });
  } catch {
    // Never let a missed ping break a save.
  }
}
