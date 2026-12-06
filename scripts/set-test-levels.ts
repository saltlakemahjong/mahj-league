// Gives the Test Club roster player levels, for trying "By skill level" seating.
//
// Run:  node scripts/set-test-levels.ts
// Needs migration 0015 run first. Safe to run again: it sets the same levels each time.
//
// Players (in name order) are split roughly 40% Beginner, 35% Intermediate, 25% Advanced.
// Subs get a level too, except the last one, who is left with No level.
// In real use, an Admin sets levels on the Roster or with a CSV Level column.

import { createClient } from "@supabase/supabase-js";

process.loadEnvFile(".env.local");
const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SECRET_KEY!, {
  auth: { persistSession: false, autoRefreshToken: false },
});

function must<T>(res: { data: T; error: { message: string } | null }, what: string): T {
  if (res.error) throw new Error(`${what}: ${res.error.message}`);
  return res.data;
}

const SLUG = "test-club";

async function main() {
  const org = must(await db.from("organizations").select("id").eq("slug", SLUG).maybeSingle(), "club") as { id: string } | null;
  if (!org) throw new Error(`No club with the address "${SLUG}". Run scripts/seed-test-club.ts first.`);
  const levels = must(await db.from("player_levels").select("id,name,position").eq("organization_id", org.id).order("position"), "levels") as
    { id: string; name: string }[];
  const byName = (n: string) => levels.find((l) => l.name.toLowerCase() === n.toLowerCase())?.id;
  const [beg, int, adv] = [byName("Beginner"), byName("Intermediate"), byName("Advanced")];
  if (!beg || !int || !adv) throw new Error("Test Club needs Beginner, Intermediate and Advanced levels (Club settings > Player levels).");

  const people = must(await db.from("members").select("id,first_name,last_name, member_roles(role)")
    .eq("organization_id", org.id).is("auth_user_id", null).order("first_name").order("last_name"), "roster") as
    { id: string; first_name: string; member_roles: { role: string }[] }[];
  const players = people.filter((p) => p.member_roles.some((r) => r.role === "player"));
  const subs = people.filter((p) => !p.member_roles.some((r) => r.role === "player") && p.member_roles.some((r) => r.role === "sub"));

  const plan = new Map<string, string | null>();
  players.forEach((p, i) => {
    const share = i / players.length;
    plan.set(p.id, share < 0.4 ? beg : share < 0.75 ? int : adv);
  });
  subs.forEach((s, i) => plan.set(s.id, i === subs.length - 1 ? null : [beg, int, adv][i % 3]));

  for (const level of [beg, int, adv, null]) {
    const ids = [...plan].filter(([, l]) => l === level).map(([id]) => id);
    if (ids.length) must(await db.from("members").update({ level_id: level }).eq("organization_id", org.id).in("id", ids), "save");
    const name = level ? levels.find((l) => l.id === level)!.name : "No level";
    console.log(`${name}: ${ids.length}`);
  }
  console.log("Done.");
}

main().catch((e) => { console.error(e.message); process.exit(1); });
