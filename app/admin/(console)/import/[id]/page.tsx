import { notFound, redirect } from "next/navigation";
import { getRosterImport, listMembers } from "@/lib/db";
import { L } from "@/lib/labels";
import { getAdmin } from "@/lib/session";
import type { PlanItem } from "@/lib/roster-import";
import { applyImport, cancelImport } from "../../../actions";

export default async function ImportPreview({ params }: { params: Promise<{ id: string }> }) {
  const admin = (await getAdmin())!;
  const { id } = await params;
  const rec = await getRosterImport(admin.org.id, id);
  if (!rec) notFound();
  if (rec.status !== "preview") redirect("/admin/roster");
  const plan = rec.plan as PlanItem[];
  const names = new Map((await listMembers(admin.org.id)).map((m) => [m.id, `${m.first_name} ${m.last_name}`]));

  const groups: { key: PlanItem["action"]; title: string }[] = [
    { key: "add", title: L.importPreview.add },
    { key: "update", title: L.importPreview.update },
    { key: "skip", title: L.importPreview.skip },
  ];

  return (
    <>
      <div>
        <h1>{L.importPreview.title}</h1>
        <p className="muted" style={{ margin: "4px 0 0" }}>
          {rec.file_name} · {rec.rows_total} rows: <b>{rec.rows_added} new</b>, <b>{rec.rows_matched} already on roster</b>, {rec.rows_skipped} skipped. Nothing is saved until you press Import.
        </p>
      </div>

      <div className="row">
        <form action={applyImport}><input type="hidden" name="id" value={rec.id} /><button className="btn">{L.importPreview.confirm}</button></form>
        <form action={cancelImport}><input type="hidden" name="id" value={rec.id} /><button className="btn secondary">{L.importPreview.cancel}</button></form>
      </div>

      {groups.map(({ key, title }) => {
        const items = plan.filter((p) => p.action === key);
        if (!items.length) return null;
        return (
          <section key={key} className="stack" style={{ gap: 10 }}>
            <h2>{title} ({items.length})</h2>
            <table className="list">
              <thead><tr><th>Line</th><th>Name</th><th>Phone</th><th>Email</th><th>{key === "skip" ? "Why" : key === "update" ? "Matches" : ""}</th></tr></thead>
              <tbody>
                {items.map((p) => (
                  <tr key={p.row.line}>
                    <td className="sub">{p.row.line}</td>
                    <td className="name">{p.row.firstName} {p.row.lastName}</td>
                    <td>{p.row.phone}</td>
                    <td>{p.row.email}</td>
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
