"use client";

// Seating method dropdown plus the Build / Regenerate button.
// When "By skill level" is chosen and checked-in players have no level, it warns first
// (with a link to the Roster filtered to No level) and the button becomes "Build anyway".
// The server checks the same thing (buildRoundAction), so this also works without JavaScript.

import Link from "next/link";
import { useState } from "react";
import { L } from "@/lib/labels";
import type { Method } from "@/lib/seating";

export function MethodPicker({ methods, initial, buildLabel, secondary, noLevel, warnNow }: {
  methods: Method[]; initial: Method; buildLabel: string; secondary: boolean;
  /** Names of checked-in players with no level. */
  noLevel: string[];
  /** The server sent the Admin back here to confirm. */
  warnNow?: boolean;
}) {
  const [method, setMethod] = useState<Method>(initial);
  const warn = method === "skill" && noLevel.length > 0;
  return (
    <>
      <label style={{ flex: "0 1 260px" }}>{L.seating.method}
        <select name="method" value={method} onChange={(e) => setMethod(e.target.value as Method)}
          style={{ minHeight: 48, borderRadius: 10, font: "600 16px var(--f-body)" }}>
          {methods.map((m) => <option key={m} value={m}>{L.seating.methods[m]}</option>)}
        </select>
      </label>
      {!warn && <button className={`btn ${secondary ? "secondary" : ""}`}>{buildLabel}</button>}
      {warn && (
        <div className={`${warnNow ? "error" : "notice"} stack`} role="alert" style={{ flex: "1 1 100%", gap: 8 }}>
          <span style={{ fontWeight: 600 }}>{L.seating.noLevelWarn(noLevel.length, noLevel.join(", "))}</span>
          <div className="row" style={{ gap: 8 }}>
            <Link className="btn small" href="/admin/roster?level=none">{L.seating.noLevelRoster}</Link>
            <button className="btn small secondary" name="anyway" value="1">{L.seating.buildAnyway}</button>
          </div>
        </div>
      )}
    </>
  );
}
