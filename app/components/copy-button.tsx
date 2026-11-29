"use client";

import { useState } from "react";
import { L } from "@/lib/labels";

/** A drafted message with a Copy button. Nothing is sent by the app. */
export function CopyMessage({ label, text }: { label: string; text: string }) {
  const [done, setDone] = useState(false);
  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      // Older browsers: select the text so Cmd/Ctrl+C works.
      const el = document.getElementById(`msg-${label}`) as HTMLTextAreaElement | null;
      el?.select();
      document.execCommand?.("copy");
    }
    setDone(true);
    setTimeout(() => setDone(false), 2000);
  }
  return (
    <div className="stack" style={{ gap: 6 }}>
      <div className="row" style={{ alignItems: "center" }}>
        <strong style={{ flex: 1 }}>{label}</strong>
        <button type="button" className="btn small" onClick={copy} aria-live="polite">{done ? `✓ ${L.subs.copied}` : L.subs.copy}</button>
      </div>
      <textarea id={`msg-${label}`} readOnly value={text} rows={4}
        style={{ width: "100%", borderRadius: 10, padding: 10, font: "15px/1.4 var(--f-body)", border: "1px solid var(--c-line)", resize: "vertical" }} />
    </div>
  );
}
