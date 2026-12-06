// Level dropdown for adding or editing a player. "No level" is allowed.
// Admins and Team members only: a level is never shown on phones or the TV.
import { L } from "@/lib/labels";
import type { PlayerLevel } from "@/lib/levels";

export function LevelSelect({ levels, value }: { levels: PlayerLevel[]; value?: string | null }) {
  const current = value && levels.some((l) => l.id === value) ? value : "";
  return (
    <label style={{ maxWidth: 320 }}>{L.roster.level}
      <select name="level" defaultValue={current}>
        <option value="">{L.roster.noLevel}</option>
        {levels.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
      </select>
      <span className="sub">{L.roster.levelHelp}</span>
    </label>
  );
}
