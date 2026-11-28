// Score entry + Admin correction, with made-up names and no database.
// Development only: hidden in production.
import { notFound } from "next/navigation";
import { CorrectionEditor } from "@/app/admin/(console)/sessions/[id]/scores/correction-editor";
import { ScoreEntry } from "@/app/components/score-entry";
import { NMJL_DEFAULT } from "@/lib/games";
import { ThemeStyle } from "@/lib/theme";

const people = [
  ["ann", "Ann Lee"], ["bea", "Bea Kim"], ["cara", "Cara Lund"], ["dot", "Dot Rowe"],
  ["eve", "Eve Moreno"], ["fran", "Fran Hale"], ["gail", "Gail Ruiz"], ["sal", "Sub Sal"],
].map(([id, name]) => ({ id, name }));

export default function ScoringDemo() {
  if (process.env.NODE_ENV === "production") notFound();
  return (
    <div style={{ padding: "24px 32px 60px", display: "flex", gap: 32, flexWrap: "wrap", alignItems: "start", maxWidth: 1300, margin: "0 auto" }}>
      <ThemeStyle theme={null} />
      <section className="stack" style={{ width: 400 }}>
        <h2 className="muted">Phone · East enters Game 2</h2>
        <div className="card" style={{ padding: 18 }}>
          <ScoreEntry
            seats={[
              { wind: "E", name: "Ann Lee", isMe: true }, { wind: "S", name: "Bea Kim" },
              { wind: "W", name: "Cara Lund" }, { wind: "N", name: "Dot Rowe" },
            ]}
            rules={NMJL_DEFAULT} table={3} gameNumber={2} hidden={{}}
          />
        </div>
      </section>
      <section className="stack" style={{ flex: "1 1 600px" }}>
        <h2 className="muted">Admin · wrong-table fix (entered at Table 3, played at Table 4)</h2>
        <div className="card">
          <CorrectionEditor
            gameId="demo" currentTable={3} status="disputed" rules={NMJL_DEFAULT} people={people}
            answers={{ outcome: "mahjong", winner: "S", hand_value: 30, self_pick: false, jokerless: "no", thrower: "W", high_exposures: true }}
            was={[{ wind: "E", played_by: "ann", points: 0 }, { wind: "S", played_by: "bea", points: 30 }, { wind: "W", played_by: "cara", points: -20 }, { wind: "N", played_by: "dot", points: 0 }]}
            tables={[
              { table: 3, seats: [{ wind: "E", played_by: "ann" }, { wind: "S", played_by: "bea" }, { wind: "W", played_by: "cara" }, { wind: "N", played_by: "dot" }] },
              { table: 4, seats: [{ wind: "E", played_by: "eve" }, { wind: "S", played_by: "fran" }, { wind: "W", played_by: "gail" }, { wind: "N", played_by: "sal" }] },
            ]}
          />
        </div>
      </section>
    </div>
  );
}
