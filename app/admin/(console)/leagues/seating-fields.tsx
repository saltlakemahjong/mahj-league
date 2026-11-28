import { L } from "@/lib/labels";

export function SeatingFields({ method, avoidRepeats }: { method: "rotation" | "ranked"; avoidRepeats: boolean }) {
  return (
    <fieldset style={{ border: 0, padding: 0, margin: 0 }} className="stack">
      <legend style={{ fontWeight: 700, fontSize: 14, marginBottom: 6 }}>{L.league.seatingMethod}</legend>
      <label style={{ flexDirection: "row", alignItems: "center" }}>
        <input type="radio" name="seating_method" value="rotation" defaultChecked={method === "rotation"} /> {L.league.rotation}
      </label>
      <label style={{ flexDirection: "row", alignItems: "center" }}>
        <input type="radio" name="seating_method" value="ranked" defaultChecked={method === "ranked"} /> {L.league.ranked}
      </label>
      <label style={{ flexDirection: "row", alignItems: "center", fontWeight: 600 }}>
        <input type="checkbox" name="avoid_repeats" defaultChecked={avoidRepeats} /> {L.league.avoidRepeats}
      </label>
    </fieldset>
  );
}
