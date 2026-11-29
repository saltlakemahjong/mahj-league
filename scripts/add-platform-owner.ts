// Makes an existing login a Platform Owner (above every club).
// This is the ONLY way to grant it: no screen in the app can, so no club can grant it to itself.
//
//   node scripts/add-platform-owner.ts <login email>
//
// The person must already have a login (e.g. as a club Admin).

import { createClient } from "@supabase/supabase-js";

process.loadEnvFile(".env.local");
const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SECRET_KEY!, {
  auth: { persistSession: false, autoRefreshToken: false },
});

const email = (process.argv[2] ?? "").toLowerCase();
if (!email) { console.error("Usage: node scripts/add-platform-owner.ts <login email>"); process.exit(1); }

// Find the login by email (paged list; fine for the small number of Admin logins).
let userId: string | null = null;
for (let page = 1; !userId; page++) {
  const { data, error } = await db.auth.admin.listUsers({ page, perPage: 200 });
  if (error) { console.error(error.message); process.exit(1); }
  userId = data.users.find((u) => u.email?.toLowerCase() === email)?.id ?? null;
  if (data.users.length < 200) break;
}
if (!userId) { console.error(`No login with the email ${email}.`); process.exit(1); }

const { error } = await db.from("platform_owners").upsert({ auth_user_id: userId }, { onConflict: "auth_user_id", ignoreDuplicates: true });
if (error) { console.error(error.message); process.exit(1); }
console.log(`${email} is now a Platform Owner.`);
