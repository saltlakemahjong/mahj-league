"use client";

import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { useEffect } from "react";
import { useRefreshWhenIdle } from "./typing";

let shared: SupabaseClient | null = null; // one connection per browser tab


/**
 * Keeps this screen in step with every other screen in the club.
 * Re-reads the page the moment anything changes (Supabase Realtime), and also
 * every `seconds` as a safety net in case the connection drops.
 * Waits while a text box or dropdown has focus, and catches up right after,
 * so a refresh never wipes what someone is typing.
 */
export function LiveSync({ url, publicKey, topic, seconds = 20 }: { url: string; publicKey: string; topic: string; seconds?: number }) {
  const reread = useRefreshWhenIdle();
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | null = null;
    const refresh = () => {
      if (timer) return; // several changes at once = one re-read
      timer = setTimeout(() => { timer = null; reread(); }, 300);
    };
    shared ??= createClient(url, publicKey, { auth: { persistSession: false, autoRefreshToken: false } });
    const client = shared;
    const channel = client.channel(topic).on("broadcast", { event: "changed" }, refresh).subscribe();
    const poll = setInterval(reread, seconds * 1000);
    const wake = () => { if (document.visibilityState === "visible") reread(); }; // phone unlocked
    document.addEventListener("visibilitychange", wake);
    return () => {
      clearInterval(poll);
      if (timer) clearTimeout(timer);
      document.removeEventListener("visibilitychange", wake);
      client.removeChannel(channel);
    };
  }, [reread, url, publicKey, topic, seconds]);
  return null;
}
