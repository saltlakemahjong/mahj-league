"use client";

import { useRouter } from "next/navigation";
import { useEffect, useMemo } from "react";

/** True while someone is typing in a box or has a dropdown open (same rule as the prototype). */
export function isTyping(): boolean {
  const a = typeof document === "undefined" ? null : document.activeElement;
  return a instanceof HTMLElement && (a.matches("input, textarea, select") || a.isContentEditable);
}

/**
 * Returns a "re-read this page" function that never runs under someone's typing:
 * while a text box or dropdown has focus it waits, checking once a second, and
 * re-reads as soon as they leave it. Used by AutoRefresh and LiveSync.
 */
export function useRefreshWhenIdle(): () => void {
  const router = useRouter();
  const ctl = useMemo(() => {
    let waiting: ReturnType<typeof setInterval> | null = null;
    const refresh = () => {
      if (!isTyping()) { router.refresh(); return; }
      waiting ??= setInterval(() => {
        if (isTyping()) return;
        clearInterval(waiting!); waiting = null;
        router.refresh();
      }, 1000);
    };
    return { refresh, stop: () => { if (waiting) clearInterval(waiting); waiting = null; } };
  }, [router]);
  useEffect(() => ctl.stop, [ctl]);
  return ctl.refresh;
}
