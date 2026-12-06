"use client";

import { useRouter } from "next/navigation";
import { useEffect, useMemo } from "react";
import { RETRY_MS } from "@/lib/refresh-guard";
import { refreshMustWaitNow } from "./action-guard";

/** True while someone is typing in a box or has a dropdown open (same rule as the prototype). */
export function isTyping(): boolean {
  const a = typeof document === "undefined" ? null : document.activeElement;
  return a instanceof HTMLElement && (a.matches("input, textarea, select") || a.isContentEditable);
}

/**
 * Returns a "re-read this page" function that never interrupts anyone. It waits while:
 * an action is still running, they clicked or tapped in the last 5 seconds, or a text box
 * or dropdown has focus (rules in lib/refresh-guard.ts). It re-reads as soon as it's safe.
 * Used by AutoRefresh and LiveSync.
 */
export function useRefreshWhenIdle(): () => void {
  const router = useRouter();
  const ctl = useMemo(() => {
    let waiting: ReturnType<typeof setInterval> | null = null;
    const refresh = () => {
      if (!refreshMustWaitNow()) { router.refresh(); return; }
      waiting ??= setInterval(() => {
        if (refreshMustWaitNow()) return;
        clearInterval(waiting!); waiting = null;
        router.refresh();
      }, RETRY_MS);
    };
    return { refresh, stop: () => { if (waiting) clearInterval(waiting); waiting = null; } };
  }, [router]);
  useEffect(() => ctl.stop, [ctl]);
  return ctl.refresh;
}
