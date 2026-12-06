// Data layer for Player levels (Club settings > Player levels).
// Same rules as lib/db.ts: secret key on the server, so EVERY query filters by
// organization_id explicitly. Table: player_levels (supabase/migrations/0015_player_levels.sql).
// A level is shown to Admins and Team members only, never on phones or the TV.

import "server-only";
import { serviceDb } from "./supabase";
import { sortLevels, type PlayerLevel } from "./levels";

const db = () => serviceDb();
const now = () => new Date().toISOString();

function must<T>(res: { data: T; error: { message: string } | null }): T {
  if (res.error) {
    if (/player_levels|level_id/.test(res.error.message)) {
      throw new Error("Player levels aren't set up in the database yet. Run supabase/migrations/0015_player_levels.sql in Supabase.");
    }
    throw new Error(`Database error: ${res.error.message}`);
  }
  return res.data;
}

/** The club's levels, in list order. */
export async function listLevels(orgId: string): Promise<PlayerLevel[]> {
  const rows = must(await db().from("player_levels").select("id,name,definition,position").eq("organization_id", orgId)) as PlayerLevel[];
  return sortLevels(rows);
}

/** How many people have each level: level id -> count. */
export async function levelCounts(orgId: string): Promise<Map<string, number>> {
  const rows = must(await db().from("members").select("level_id").eq("organization_id", orgId).not("level_id", "is", null)) as { level_id: string }[];
  const out = new Map<string, number>();
  for (const r of rows) out.set(r.level_id, (out.get(r.level_id) ?? 0) + 1);
  return out;
}

const duplicate = (e: { message: string } | null) => !!e && /duplicate|unique/i.test(e.message);

/** Adds a level at the end of the list. false = that name is already used. */
export async function addLevel(orgId: string, name: string, definition: string): Promise<boolean> {
  const last = (await listLevels(orgId)).at(-1)?.position ?? 0;
  const { error } = await db().from("player_levels").insert({ organization_id: orgId, name, definition, position: last + 1 });
  if (duplicate(error)) return false;
  must({ data: null, error });
  return true;
}

/** Renames a level or edits its definition. false = that name is already used. */
export async function updateLevel(orgId: string, id: string, name: string, definition: string): Promise<boolean> {
  const { error } = await db().from("player_levels").update({ name, definition, updated_at: now() })
    .eq("organization_id", orgId).eq("id", id);
  if (duplicate(error)) return false;
  must({ data: null, error });
  return true;
}

/** Moves a level one place up or down the list. */
export async function moveLevel(orgId: string, id: string, dir: "up" | "down") {
  const list = await listLevels(orgId);
  const i = list.findIndex((l) => l.id === id);
  const j = dir === "up" ? i - 1 : i + 1;
  if (i < 0 || j < 0 || j >= list.length) return;
  [list[i], list[j]] = [list[j], list[i]];
  // Renumber the whole list 1, 2, 3... so the order is always clean.
  for (const [k, l] of list.entries()) {
    must(await db().from("player_levels").update({ position: k + 1, updated_at: now() }).eq("organization_id", orgId).eq("id", l.id));
  }
}

/** Removes a level. Its players move to `moveTo` (another level) or to No level (null). */
export async function removeLevel(orgId: string, id: string, moveTo: string | null) {
  if (moveTo === id) moveTo = null;
  must(await db().from("members").update({ level_id: moveTo, updated_at: now() })
    .eq("organization_id", orgId).eq("level_id", id));
  must(await db().from("player_levels").delete().eq("organization_id", orgId).eq("id", id));
}

/** Sets one level on many people at once (CSV import, test scripts). */
export async function setMembersLevel(orgId: string, memberIds: string[], levelId: string | null) {
  if (!memberIds.length) return;
  must(await db().from("members").update({ level_id: levelId, updated_at: now() })
    .eq("organization_id", orgId).in("id", memberIds));
}
