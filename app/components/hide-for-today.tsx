"use client";

import { useRouter } from "next/navigation";

/** Sets a cookie that expires at this device's midnight, then re-reads the page so the bar is gone. */
export function HideForToday({ cookie, label }: { cookie: string; label: string }) {
  const router = useRouter();
  const hide = () => {
    const midnight = new Date();
    midnight.setHours(24, 0, 0, 0);
    document.cookie = `${cookie}=1; expires=${midnight.toUTCString()}; path=/; SameSite=Lax`;
    router.refresh();
  };
  return <button type="button" className="plan-bar-hide" onClick={hide} aria-label={label}>{label} ✕</button>;
}
