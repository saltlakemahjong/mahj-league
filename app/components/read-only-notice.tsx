"use client";

import { useSearchParams } from "next/navigation";

/**
 * Shown after a change was refused: View as club is read-only (?readonly=1), or a Team member
 * tried something only Admins can do (?notallowed=1).
 */
export function ReadOnlyNotice({ text, param = "readonly" }: { text: string; param?: string }) {
  if (useSearchParams().get(param) !== "1") return null;
  return (
    <p role="alert" className="no-print"
      style={{ margin: 0, padding: "10px 28px", background: "var(--c-alert)", color: "#fff", fontWeight: 700 }}>
      {text}
    </p>
  );
}
