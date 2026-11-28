// The 37-player seating test, shown as a room. Uses made-up names and no database.
// Development only: hidden in production.
import { notFound } from "next/navigation";
import { TablesGrid, type TableView } from "@/app/admin/(console)/sessions/[id]/seating/tables-grid";
import { L } from "@/lib/labels";
import { WINDS, buildSeating, seededRng, type Layout, type Wind } from "@/lib/seating";
import { ThemeStyle } from "@/lib/theme";

const FIRST = ["Ann", "Bea", "Cara", "Dot", "Edie", "Fran", "Gail", "Hope", "Ida", "Jan", "Kay", "Lou", "Mae", "Nan", "Opal", "Pat", "Queenie", "Rose", "Sue", "Tess", "Una", "Val", "Wren", "Xena", "Yola", "Zoe", "Amy", "Barb", "Cleo", "Deb", "Eve", "Faye", "Gwen", "Hazel", "Iris", "June", "Kit"];
const players = FIRST.map((f, i) => `${f} ${String.fromCharCode(65 + (i * 7) % 26)}.`);
const subs = ["Sub Sal", "Sub Mo", "Sub Liz"];

function view(l: Layout, prev?: Layout, isSub?: (id: string) => boolean): TableView[] {
  const where = new Map<string, string>();
  prev?.forEach((t) => WINDS.forEach((w) => t.seats[w] && where.set(t.seats[w]!, `${t.table}${w}`)));
  return l.map((t) => ({
    table: t.table, size: t.size,
    seats: WINDS.filter((w) => t.seats[w]).map((w: Wind) => ({
      wind: w, name: t.seats[w]!, sub: isSub?.(t.seats[w]!),
      note: prev ? `was T${where.get(t.seats[w]!)}` : undefined,
    })),
  }));
}

export default function SeatingDemo() {
  if (process.env.NODE_ENV === "production") notFound();
  const r1 = buildSeating({ method: "random", players, subs: [], rng: seededRng(37) });
  if (!r1.ok) return <p>{r1.error}</p>;
  const r2 = buildSeating({ method: "rotation", players, subs: [], previous: r1.layout });
  const withSubs = buildSeating({ method: "random", players, subs, rng: seededRng(37) });
  const ranked = buildSeating({ method: "ranked", players, subs: [], ranking: players });
  const five = buildSeating({ method: "random", players: players.slice(0, 5), subs: [] });
  const isSub = (id: string) => subs.includes(id);

  return (
    <div style={{ padding: "24px 32px 60px", display: "flex", flexDirection: "column", gap: 22, maxWidth: 1200, margin: "0 auto" }}>
      <ThemeStyle theme={null} />
      <h1>37-player seating test</h1>

      <Section title="A. 37 players, no subs · Round 1 (random)" note={r1.notes.join(" ")}>
        <TablesGrid tables={view(r1.layout)} />
      </Section>

      {r2.ok && (
        <Section title="B. Same 37 · Round 2 (rotation)" note="North → East · South stays · West down one table · East up one table to North">
          <TablesGrid tables={view(r2.layout, r1.layout)} />
        </Section>
      )}

      {withSubs.ok && (
        <Section title="C. 37 players + 3 subs here" note={`Subs first: ${withSubs.subsSeated.length} subs seated → ${withSubs.layout.length} full tables, no 3-player tables.`}>
          <TablesGrid tables={view(withSubs.layout, undefined, isSub)} />
        </Section>
      )}

      {ranked.ok && (
        <Section title="D. 37 players · Ranked (rank 1 = Ann A.)" note="Ranks 1–4 at Table 1, down to 35–37 at Table 10.">
          <TablesGrid tables={view(ranked.layout)} />
        </Section>
      )}

      <Section title="E. Only 5 players" note="">
        <div className="error">{five.ok ? "Seated (unexpected)" : five.error}</div>
      </Section>
      <p className="muted">{L.product} · this page is only available on your own computer.</p>
    </div>
  );
}

function Section({ title, note, children }: { title: string; note: string; children: React.ReactNode }) {
  return (
    <section className="stack" style={{ gap: 10 }}>
      <div><h2>{title}</h2>{note && <p className="muted" style={{ margin: "2px 0 0" }}>{note}</p>}</div>
      {children}
    </section>
  );
}
