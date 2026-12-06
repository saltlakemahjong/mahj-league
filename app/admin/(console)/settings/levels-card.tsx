// Club settings > Player levels. Admins only.
// Rename, reorder, add, remove and edit each level's definition.
// Removing a level that players have asks which level to move them to first.
import { L } from "@/lib/labels";
import type { PlayerLevel } from "@/lib/levels";
import { addLevelAction, moveLevelDownAction, moveLevelUpAction, removeLevelAction, saveLevelAction } from "../../settings-actions";

const T = L.settings.levels;
const ERRORS: Record<string, string> = { level_name: T.nameRequired, level_taken: T.nameTaken };

export function LevelsCard({ levels, counts, sp }: {
  levels: PlayerLevel[]; counts: Map<string, number>; sp: Record<string, string | undefined>;
}) {
  const removing = levels.find((l) => l.id === sp.remove_level);
  const msg = sp.levels === "saved" || sp.levels === "moved" ? T.saved
    : sp.levels === "removed" ? T.removed
    : sp.levels?.startsWith("added:") ? T.addedMsg(sp.levels.slice(6)) : null;
  const err = sp.levels_error ? ERRORS[sp.levels_error] ?? sp.levels_error : null;

  return (
    <section id="levels" className="card stack" style={{ maxWidth: 720 }}>
      <h2>{T.title}</h2>
      <p className="muted" style={{ margin: 0, fontSize: 14 }}>{T.help}</p>
      {msg && <div className="notice" role="status">{msg}</div>}
      {err && <div className="error" role="alert">{err}</div>}

      {removing && (
        <form action={removeLevelAction} className="notice stack" role="alertdialog" aria-label={T.removeTitle(removing.name)}>
          <input type="hidden" name="id" value={removing.id} />
          <strong>{T.removeTitle(removing.name)}</strong>
          <span>{T.removeAsk(removing.name, counts.get(removing.id) ?? 0)}</span>
          <label style={{ maxWidth: 320 }}>{T.moveTo}
            <select name="move_to" defaultValue={levels.find((l) => l.id !== removing.id)?.id ?? ""}>
              {levels.filter((l) => l.id !== removing.id).map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
              <option value="">{L.roster.noLevel}</option>
            </select>
          </label>
          <div className="row" style={{ gap: 8 }}>
            <button className="btn">{T.removeConfirm}</button>
            <a className="btn secondary" href="/admin/settings#levels">{T.removeCancel}</a>
          </div>
        </form>
      )}

      {levels.length === 0 && <p className="muted" style={{ margin: 0 }}>{T.empty}</p>}
      {levels.map((l, i) => (
        <form key={l.id} action={saveLevelAction} className="stack" style={{ borderTop: i ? "1px solid var(--c-line)" : undefined, paddingTop: i ? 14 : 0, gap: 8 }}>
          <input type="hidden" name="id" value={l.id} />
          <div className="row" style={{ alignItems: "end", gap: 8 }}>
            <span className="pill grey" style={{ alignSelf: "center" }}>{i + 1}</span>
            <label style={{ flex: "1 1 200px" }}>{T.name}<input name="name" defaultValue={l.name} required /></label>
            <span className="sub" style={{ alignSelf: "center" }}>{T.players(counts.get(l.id) ?? 0)}</span>
          </div>
          <label>{T.definition}<textarea name="definition" defaultValue={l.definition} rows={2} /></label>
          <div className="row" style={{ gap: 8 }}>
            <button className="btn small">{T.save}</button>
            <button className="btn small secondary" formAction={moveLevelUpAction} disabled={i === 0} formNoValidate>↑ {T.up}</button>
            <button className="btn small secondary" formAction={moveLevelDownAction} disabled={i === levels.length - 1} formNoValidate>↓ {T.down}</button>
            <button className="btn small secondary" formAction={removeLevelAction} formNoValidate style={{ marginLeft: "auto" }}
              aria-label={`${T.remove} ${l.name}`}>{T.remove}</button>
          </div>
        </form>
      ))}

      <form action={addLevelAction} className="stack" style={{ borderTop: "1px solid var(--c-line)", paddingTop: 16, gap: 8 }}>
        <h3>{T.add}</h3>
        <label>{T.name}<input name="name" required /></label>
        <label>{T.definition}<textarea name="definition" rows={2} /></label>
        <div><button className="btn">{T.addButton}</button></div>
      </form>
    </section>
  );
}
