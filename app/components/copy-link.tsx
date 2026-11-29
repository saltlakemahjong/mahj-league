"use client";

import { useState } from "react";

/** A link with a Copy button. */
export function CopyLink({ url, label, copiedLabel }: { url: string; label: string; copiedLabel: string }) {
  const [done, setDone] = useState(false);
  async function copy() {
    try {
      await navigator.clipboard.writeText(url);
    } catch {
      // Older browsers: select the text so Cmd/Ctrl+C works.
      (document.getElementById("copy-link") as HTMLInputElement | null)?.select();
    }
    setDone(true);
    setTimeout(() => setDone(false), 2000);
  }
  return (
    <div className="row" style={{ alignItems: "center", gap: 8 }}>
      <input id="copy-link" readOnly value={url} onFocus={(e) => e.target.select()} aria-label="Link"
        style={{ flex: 1, minWidth: 0, padding: "10px 12px", borderRadius: 10, border: "1px solid var(--c-line)", font: "15px var(--f-body)" }} />
      <button type="button" className="btn small" onClick={copy} aria-live="polite">{done ? `✓ ${copiedLabel}` : label}</button>
    </div>
  );
}
