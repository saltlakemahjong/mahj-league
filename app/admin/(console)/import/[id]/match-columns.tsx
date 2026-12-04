"use client";

import { useState } from "react";
import { L } from "@/lib/labels";
import { IMPORT_FIELDS, rowsFromTable, type ColumnMap, type ImportField } from "@/lib/roster-import";
import { cancelImport, matchImportColumns } from "../../../actions";

const P = L.importPreview;

/** Step 2 of the CSV import: one dropdown per field, with a live preview of the first rows. */
export function MatchColumns({ id, header, sample, total, initial }: {
  id: string; header: string[]; sample: string[][]; total: number; initial: ColumnMap;
}) {
  const [map, setMap] = useState<ColumnMap>(initial);
  const pick = (f: ImportField, v: string) => setMap((m) => {
    const next = { ...m };
    if (v === "") delete next[f]; else next[f] = Number(v);
    return next;
  });
  const { rows, error } = rowsFromTable(sample, map);
  const colName = (h: string, i: number) => h || `Column ${i + 1}`;

  return (
    <>
      <form action={matchImportColumns} className="card stack">
        <input type="hidden" name="id" value={id} />
        <div className="match-grid">
          {IMPORT_FIELDS.map((f) => (
            <label key={f}>{P.fields[f]}
              <select name={`col_${f}`} value={map[f] === undefined ? "" : String(map[f])} onChange={(e) => pick(f, e.target.value)}>
                <option value="">{P.notInFile}</option>
                {header.map((h, i) => <option key={i} value={i}>{colName(h, i)}</option>)}
              </select>
              {P.fieldHelp[f] && <span className="sub" style={{ fontWeight: 500 }}>{P.fieldHelp[f]}</span>}
            </label>
          ))}
        </div>
        <div className="row">
          <button className="btn" disabled={!!error}>{P.useColumns}</button>
          <button className="btn secondary" formAction={cancelImport}>{P.cancel}</button>
          {error && <span className="sub" role="status">{error}</span>}
        </div>
      </form>

      <section className="stack" style={{ gap: 10 }}>
        <h2>{P.previewTitle(sample.length, total)}</h2>
        <div style={{ overflowX: "auto" }}>
          <table className="list">
            <thead><tr>{IMPORT_FIELDS.map((f) => <th key={f}>{P.fields[f]}</th>)}</tr></thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.line}>
                  <td className="name">{r.firstName}</td><td>{r.lastName}</td><td>{r.email}</td><td>{r.phone}</td>
                  <td>{r.level}</td><td>{r.role ? L.roles[r.role] : ""}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <details>
          <summary className="sub" style={{ cursor: "pointer", fontWeight: 700 }}>{P.rawFile}</summary>
          <div style={{ overflowX: "auto", marginTop: 8 }}>
            <table className="list">
              <thead><tr>{header.map((h, i) => <th key={i}>{colName(h, i)}</th>)}</tr></thead>
              <tbody>{sample.map((r, i) => <tr key={i}>{header.map((_, j) => <td key={j}>{r[j] ?? ""}</td>)}</tr>)}</tbody>
            </table>
          </div>
        </details>
      </section>
    </>
  );
}
