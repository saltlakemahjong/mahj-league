// Checks the database rules (RLS) for the Team member role, against the real database.
// It signs in as the test Team member (scripts/add-test-team-member.ts) with the PUBLIC key,
// the way someone would if they skipped the app, and tries things a Team member CANNOT do.
// Each one must be refused.
//
// Note: this project doesn't give signed-in users direct table access at all (only the app's
// secret key has it), so today every direct attempt is refused before RLS is even consulted.
// The RLS rules in 0014 are the next lock if direct access is ever opened. The "CAN" lines
// below report which of the two you have: "allowed by RLS" or "no direct table access".
//
// Run:  node scripts/check-team-rls.ts
// Safe: every allowed write puts back the same value it read, and refused writes change nothing.

import { readFileSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";

process.loadEnvFile(".env.local");
const login = readFileSync(".data/test-team-login.txt", "utf8");
const email = login.match(/Email: (.+)/)![1].trim();
const password = login.match(/Password: (.+)/)![1].trim();

const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!, {
  auth: { persistSession: false, autoRefreshToken: false },
});
// Only used to look up ids to aim at. Every attempt below goes through `db` as the Team member.
const lookup = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SECRET_KEY!, {
  auth: { persistSession: false, autoRefreshToken: false },
});

let failed = 0;
const ok = (what: string, pass: boolean, detail = "") => {
  console.log(`${pass ? "PASS" : "FAIL"}  ${what}${detail ? `  (${detail})` : ""}`);
  if (!pass) failed++;
};
/** A refused write either errors or changes 0 rows. */
const refused = (what: string, r: { data: unknown[] | null; error: { message: string } | null }) =>
  ok(`refused: ${what}`, !!r.error || (r.data?.length ?? 0) === 0, r.error?.message ?? `${r.data?.length ?? 0} rows changed`);

async function main() {
  const { data: auth, error } = await db.auth.signInWithPassword({ email, password });
  if (error || !auth.user) throw new Error(`Sign in failed: ${error?.message}`);

  const me = (await lookup.from("members").select("id,organization_id").eq("auth_user_id", auth.user.id).single()).data as
    { id: string; organization_id: string };
  const org = me.organization_id;
  const roster = (await lookup.from("members").select("id,auth_user_id,first_name").eq("organization_id", org)).data ?? [];
  const player = roster.find((m) => !m.auth_user_id)!;
  const adminLogin = roster.find((m) => m.auth_user_id && m.id !== me.id)!;
  const season = (await lookup.from("seasons").select("id,name").eq("organization_id", org).limit(1).single()).data!;
  const att = (await lookup.from("attendance").select("id,status").eq("organization_id", org).limit(1).single()).data;

  // ---- CAN (information only: the app does these with its own key, so they work in the app either way) ----
  const info = (what: string, r: { data: unknown[] | null; error: { message: string } | null }) =>
    console.log(`INFO  ${what}: ${r.error ? (/permission denied/.test(r.error.message) ? "no direct table access" : r.error.message) : "allowed by RLS"}`);
  info("read the roster", await db.from("members").select("id").eq("organization_id", org));
  if (att) info("change check-in", await db.from("attendance").update({ status: att.status }).eq("id", att.id).select("id"));
  info("edit a player", await db.from("members").update({ first_name: player.first_name }).eq("id", player.id).select("id"));

  // ---- CANNOT ----
  refused("change club settings", await db.from("organizations").update({ name: "Hacked" }).eq("id", org).select("id"));
  refused("change branding", await db.from("org_themes").update({ primary: "#000000" }).eq("organization_id", org).select("organization_id"));
  refused("change the plan", await db.from("organizations").update({ plan: "unlimited" }).eq("id", org).select("id"));
  refused("delete a player", await db.from("members").delete().eq("id", player.id).select("id"));
  refused("make themself an Admin", await db.from("member_roles").insert({ organization_id: org, member_id: me.id, role: "admin" }).select("id"));
  refused("add a Team member", await db.from("member_roles").insert({ organization_id: org, member_id: player.id, role: "team" }).select("id"));
  refused("remove an Admin", await db.from("member_roles").delete().eq("member_id", adminLogin.id).select("id"));
  refused("take over an Admin's login record", await db.from("members").update({ auth_user_id: auth.user.id }).eq("id", adminLogin.id).select("id"));
  refused("import a CSV", await db.from("roster_imports").insert({
    organization_id: org, file_name: "x.csv", status: "preview", rows_total: 0, rows_added: 0, rows_matched: 0, rows_skipped: 0, plan: {},
  }).select("id"));
  refused("create a league", await db.from("events").insert({ organization_id: org, name: "Hacked league" }).select("id"));
  refused("edit a season", await db.from("seasons").update({ name: "Hacked" }).eq("id", season.id).select("id"));
  refused("add a session", await db.from("sessions").insert({ organization_id: org, event_id: (await lookup.from("events").select("id").eq("organization_id", org).limit(1).single()).data!.id, number: 99, date: "2027-12-31" }).select("id"));
  refused("change the audit log", await db.from("audit_log").delete().eq("organization_id", org).select("id"));
  refused("write the audit log as someone else", await db.from("audit_log").insert({
    organization_id: org, actor_member_id: adminLogin.id, actor_role: "admin", entity: "game", entity_id: org, action: "x", reason: "x",
  }).select("id"));

  await db.auth.signOut();
  console.log(failed ? `\n${failed} check(s) FAILED` : "\nAll checks passed.");
  process.exit(failed ? 1 : 0);
}

main().catch((e) => { console.error(e.message); process.exit(1); });
