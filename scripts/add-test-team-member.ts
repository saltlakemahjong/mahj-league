// Adds a test Team member ("Test Teammate") to Test Club, for trying the Team member role.
//
// Run:  node scripts/add-test-team-member.ts
// Needs migrations 0013 and 0014 run first. Refuses to run twice (the email must be free).
// The login is written to .data/test-team-login.txt (never uploaded to GitHub).
//
// In real use, an Admin adds Team members on Club settings → Admins & Team members.

import { randomBytes } from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";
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
const email = "test-team@example.test";

async function main() {
  const org = must(await db.from("organizations").select("id").eq("slug", SLUG).maybeSingle(), "club") as { id: string } | null;
  if (!org) throw new Error(`No club with the address "${SLUG}". Run scripts/seed-test-club.ts first.`);
  const taken = must(await db.from("members").select("id").eq("organization_id", org.id).ilike("email", email).maybeSingle(), "check");
  if (taken) throw new Error(`${email} is already in Test Club. Nothing was changed.`);

  const password = randomBytes(9).toString("base64url");
  const { data: created, error } = await db.auth.admin.createUser({ email, password, email_confirm: true });
  if (error || !created.user) throw new Error(`Login: ${error?.message}`);
  let memberId: string | null = null;
  try {
    const m = must(await db.from("members").insert({
      organization_id: org.id, first_name: "Test", last_name: "Teammate", email, auth_user_id: created.user.id,
    }).select("id").single(), "member") as { id: string };
    memberId = m.id;
    must(await db.from("member_roles").insert({ organization_id: org.id, member_id: m.id, role: "team" }),
      "role (have migrations 0013 and 0014 been run?)");
  } catch (e) {
    // Undo everything: no half-made person, no login with no club.
    if (memberId) await db.from("members").delete().eq("id", memberId);
    await db.auth.admin.deleteUser(created.user.id);
    throw e;
  }

  mkdirSync(".data", { recursive: true });
  writeFileSync(".data/test-team-login.txt",
    `Test Club Team member login (test data only)\nEmail: ${email}\nPassword: ${password}\n`);
  console.log(`Added Test Teammate to Test Club. Login saved in .data/test-team-login.txt`);
}

main().catch((e) => { console.error(e.message); process.exit(1); });
