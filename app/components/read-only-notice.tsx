"use client";

import { useSearchParams } from "next/navigation";

/** Shown after a change was refused because a Platform Owner is using View as club (read-only). */
export function ReadOnlyNotice({ text }: { text: string }) {
  if (useSearchParams().get("readonly") !== "1") return null;
  return (
    <p role="alert" className="no-print"
      style={{ margin: 0, padding: "10px 28px", background: "var(--c-alert)", color: "#fff", fontWeight: 700 }}>
      {text}
    </p>
  );
}
