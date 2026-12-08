import Link from "next/link";
import { checkMigrations } from "@/lib/db-platform";
import type { CSSProperties } from "react";
import { L } from "@/lib/labels";

// Platform Owner only: app/platform/layout.tsx checks the login before this runs.
// Always check the live database, never a cached copy.
export const dynamic = "force-dynamic";

const P = L.platform;
const M = P.migrations;
const PILL: Record<string, CSSProperties | undefined> = {
  applied: { background: "var(--c-primary)", color: "#fff" },
  not_applied: { background: "var(--c-alert)", color: "#fff" },
  partly: { background: "var(--c-alert)", color: "#fff" },
  unknown: undefined,
};

export default async function MigrationsPage() {
  const list = await checkMigrations();
  const applied = list.filter((m) => m.state === "applied").length;
  const next = list.find((m) => m.state !== "applied");

  return (
    <>
      <Link href="/platform" className="sub">{P.backToClubs}</Link>
      <h1>{M.title}</h1>
      <p className="sub" style={{ maxWidth: 720 }}>{M.intro}</p>
      <div className="notice" role="status">
        <strong>{M.summary(applied, list.length)}</strong>{" "}
        {next ? M.nextStep(next.file) : M.allDone}
      </div>
      <table className="list card" style={{ padding: 0 }}>
        <thead>
          <tr>{[M.file, M.status, M.checked].map((h) => <th key={h} style={{ textAlign: "left" }} className="sub">{h}</th>)}</tr>
        </thead>
        <tbody>
          {list.map((m) => (
            <tr key={m.file}>
              <td className="name">{m.file}</td>
              <td>
                <span className="pill" style={PILL[m.state]}>{M.states[m.state]}</span>
                {m.state === "partly" && <div className="sub">{M.partlyHelp}</div>}
                {m.state === "unknown" && <div className="sub">{M.unknownHelp}</div>}
              </td>
              <td className="sub">
                {m.results.map((r) => (
                  <div key={r.check}>{r.ok ? "✓" : "✗"} {r.check}{r.error ? ` (${r.error})` : ""}</div>
                ))}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </>
  );
}
