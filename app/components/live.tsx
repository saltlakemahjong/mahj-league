import { liveTopic } from "@/lib/live-ping";
import { publishableKey, supabaseUrl } from "@/lib/supabase";
import { LiveSync } from "./live-sync";

/** Drop on any screen that should update the moment something changes in this club. */
export function Live({ orgId, seconds }: { orgId: string; seconds?: number }) {
  return <LiveSync url={supabaseUrl()} publicKey={publishableKey()} topic={liveTopic(orgId)} seconds={seconds} />;
}
