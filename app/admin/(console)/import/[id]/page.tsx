import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { getRosterImport, listMembers } from "@/lib/db";
import { L } from "@/lib/labels";
import { requirePage } from "@/lib/auth";
import { guessColumns, readStored, type PlanItem } from "@/lib/roster-import";
import { applyImport, cancelImport } from "../../../actions";
import { MatchColumns } from "./match-columns";
import { listLevels } from "@/lib/db-levels";
import { matchLevel, unknownLevels } from "@/lib/levels";

const P = L.importPreview;
const PREVIEW_ROWS = 5;

/** CSV import: match columns (step 2), then check the add / update / skip list (step 3). */
export default async function ImportPreview({ params, searchParams }: {
  params: Promise<{ id: string }>; searchParams: Promise<{ step?: string; error?: string }>;
}) {
  const admin = await requirePage("importCsv");
  const { id } = await params;
  const sp = await searchParams;
  const rec = await getRosterImport(admin.org.id, id);
  if (!rec) notFound();
  if (rec.status !== "preview") redirect("/admin/roster");
  const stored = readStored(rec.plan);
  const canMatch = stored.header.length > 0;

  if (canMatch && (!stored.items || sp.step === "match")) {
    return (
      <>
        <div>
          <h1>{P.matchTitle}</h1>
          <p className="muted" style={{ margin: "4px 0 0" }}>{rec.file_name} · {stored.rows.length} rows. {P.matchHelp}</p>
        </div>
        {sp.error && <div className="error" role="alert">{sp.error}</div>}
        <MatchColumns id={rec.id} header={stored.header} sample={stored.rows.slice(0, PREVIEW_ROWS)} total={stored.rows.length}
          initial={stored.map ?? guessColumns(stored.header)} />
      </>
    );
  }

  const plan = stored.items ?? [];
  const names = new Map((await listMembers(admin.org.id)).map((m) => [m.id, `${m.first_name} ${m.last_name}`]));
  const hasLevel = plan.some((p) => p.row.level);
  // Checked against the levels as they are now, so adding a missing level and coming back fixes it.
  const levels = hasLevel ? await listLevels(admin.org.id) : [];
  const unknown = unknownLevels(plan.filter((p) => p.action !== "skip").map((p) => p.row), levels);
  const hasRole = plan.some((p) => p.row.role);

  const groups: { key: PlanItem["action"]; title: string }[] = [
    { key: "add", title: P.add },
    { key: "update", title: P.update },
    { key: "skip", title: P.skip },
  ];

  return (
    <>
      <div>
        <h1>{P.title}</h1>
        <p className="muted" style={{ margin: "4px 0 0" }}>
          {rec.file_name} · {rec.rows_total} rows: <b>{rec.rows_added} new</b>, <b>{rec.rows_matched} already on roster</b>, {rec.rows_skipped} skipped. Nothing is saved until you press Import.
        </p>
      </div>

      <div className="row">
        <form action={applyImport}><input type="hidden" name="id" value={rec.id} /><button className="btn">{P.confirm}</button></form>
        {canMatch && <Link className="btn secondary" href={`/admin/import/${rec.id}?step=match`}>{P.changeColumns}</Link>}
        <form action={cancelImport}><input type="hidden" name="id" value={rec.id} /><button className="btn secondary">{P.cancel}</button></form>
      </div>

      {unknown.length > 0 && (
        <div className="error stack" role="alert" style={{ gap: 6 }}>
          <strong>{P.unknownLevels}</strong>
          <ul style={{ margin: 0 }}>
            {unknown.map((u) => <li key={u.name}>“{u.name}” ({P.unknownRows(u.lines)})</li>)}
          </ul>
          <span>{P.unknownFix}</span>
          <div><Link className="btn small secondary" href="/admin/settings#levels">{P.editLevels}</Link></div>
        </div>
      )}

      {groups.map(({ key, title }) => {
        const items = plan.filter((p) => p.action === key);
        if (!items.length) return null;
        return (
          <section key={key} className="stack" style={{ gap: 10 }}>
            <h2>{title} ({items.length})</h2>
            <table className="list">
              <thead><tr>
                <th>Line</th><th>Name</th><th>Phone</th><th>Email</th>
                {hasLevel && <th>{P.fields.level}</th>}{hasRole && <th>{L.roster.role}</th>}
                <th>{key === "skip" ? "Why" : key === "update" ? "Matches" : ""}</th>
              </tr></thead>
              <tbody>
                {items.map((p) => (
                  <tr key={p.row.line}>
                    <td className="sub">{p.row.line}</td>
                    <td className="name">{p.row.firstName} {p.row.lastName}</td>
                    <td>{p.row.phone}</td>
                    <td>{p.row.email}</td>
                    {hasLevel && <td>{p.row.level && p.action !== "skip" && !matchLevel(p.row.level, levels)
                      ? <span className="pill warn">{p.row.level}?</span> : p.row.level}</td>}
                    {hasRole && <td>{p.row.role ? L.roles[p.row.role] : ""}</td>}
                    <td className="sub">{p.action === "skip" ? p.reason : p.action === "update" ? names.get(p.memberId) : ""}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        );
      })}
    </>
  );
}
