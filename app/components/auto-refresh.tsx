"use client";

import { useEffect } from "react";
import { useRefreshWhenIdle } from "./typing";

/** Re-reads the page every few seconds so phones and the Admin stay in step.
 *  Waits while a text box or dropdown has focus (see useRefreshWhenIdle). */
export function AutoRefresh({ seconds = 10 }: { seconds?: number }) {
  const refresh = useRefreshWhenIdle();
  useEffect(() => {
    const id = setInterval(refresh, seconds * 1000);
    return () => clearInterval(id);
  }, [refresh, seconds]);
  return null;
}
